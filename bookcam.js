// «📷 صوّر صفحات كتاب» (v308): a quick camera for paper books. Hold the phone over a page: when it stays still the page
// is taken by itself; turn the page and hold again. «تم» shows the pages, then one PDF file to save or share
// (sent to Claude, who returns the highlighted text ready for «📥 عدة فوائد مرة واحدة»). Nothing is kept after closing.
let bcState = null;
const BC_TICK = 220, BC_MOVE = 14, BC_STILL = 4.5, BC_HOLD = 900, BC_SAME = 7, BC_W = 1600;

function bcDlg() {
  let d = $('bcDlg');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'bcDlg';
    d.className = 'bc-dlg';
    d.addEventListener('cancel', (e) => { e.preventDefault(); bcClose(); });
    d.addEventListener('close', () => { if (bcState) bcStop(bcState); });
    document.body.append(d);
  }
  return d;
}
async function bcOpen() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('الكاميرا غير متاحة هنا. في تطبيق أندرويد نزّل أحدث نسخة منه.'); return; }
  if (bcState) { bcStop(bcState); for (const p of bcState.pages) URL.revokeObjectURL(p.url); }
  bcState = { pages: [], auto: true, stream: null, timer: 0, prev: null, last: null, moved: true, still: 0, view: 'cam', sure: 0 };
  const d = bcDlg();
  d.innerHTML = bcCamHTML();
  if (!d.open) d.showModal();
  await bcStart();
}
function bcCamHTML() {
  const st = bcState;
  return `<div class="bc-cam">
    <video id="bcVid" playsinline muted autoplay></video>
    <div class="bc-frame"></div>
    <div class="bc-flash" id="bcFlash"></div>
    <div class="bc-top">
      <button type="button" class="bc-x" data-action="bc-close" aria-label="إغلاق">✕</button>
      <span class="bc-count" id="bcCount">${st.pages.length ? `${plural(st.pages.length, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة')}` : ''}</span>
      <button type="button" class="bc-auto${st.auto ? ' on' : ''}" data-action="bc-auto">${st.auto ? 'تلقائي ✓' : 'تلقائي'}</button>
    </div>
    <p class="bc-hint" id="bcHint">${st.auto ? 'ضع الصفحة كاملة في الإطار وثبّت الجوال' : 'اضغط الزر لتصوير الصفحة'}</p>
    <div class="bc-bar">
      <button type="button" class="bc-thumb" data-action="bc-done" id="bcThumb">${st.pages.length ? `<img src="${st.pages[st.pages.length - 1].url}" alt="">` : ''}</button>
      <button type="button" class="bc-shot" data-action="bc-shot" aria-label="صوّر"><span id="bcRing"></span></button>
      <button type="button" class="bc-done" data-action="bc-done">تم</button>
    </div>
  </div>`;
}
async function bcStart() {
  const st = bcState, tok = st.tok = (st.tok || 0) + 1, t0 = Date.now();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1920 } } });
  } catch (e) {
    const h = $('bcHint');
    if (bcState !== st || st.tok !== tok) return;
    const old = window.WaiBridge && Date.now() - t0 < 700;
    if (h) h.textContent = e && e.name === 'NotAllowedError' && !old ? 'لم يُسمح للتطبيق بالكاميرا. اسمح له بها من إعدادات الجوال ثم افتحها من جديد.' : 'تعذّر فتح الكاميرا. في تطبيق أندرويد نزّل أحدث نسخة منه من «الإعدادات».';
    return;
  }
  // a start that was overtaken (closed, «تم», app hidden, or another start) lets its camera go
  if (bcState !== st || st.tok !== tok || st.view !== 'cam' || document.hidden || st.stream) { for (const t of stream.getTracks()) t.stop(); return; }
  st.stream = stream;
  const v = $('bcVid');
  v.srcObject = st.stream;
  try { await v.play(); } catch (e) { /* autoplay keeps it */ }
  st.prev = null; st.still = 0;
  clearInterval(st.timer);
  st.timer = setInterval(bcTick, BC_TICK);
}
function bcStop(st) {
  st = st || bcState;
  if (!st) return;
  clearInterval(st.timer);
  st.timer = 0;
  st.tok = (st.tok || 0) + 1;
  if (st.stream) for (const t of st.stream.getTracks()) t.stop();
  st.stream = null;
}
// a small grey picture of the frame, to tell when the phone is still
function bcSample(v) {
  const c = bcSample.c || (bcSample.c = document.createElement('canvas'));
  c.width = 48; c.height = 64;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(v, 0, 0, 48, 64);
  const d = x.getImageData(0, 0, 48, 64).data, g = new Uint8Array(48 * 64);
  for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return g;
}
function bcDiff(a, b) {
  if (!a || !b) return 255;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}
function bcTick() {
  const st = bcState, v = $('bcVid');
  if (!st || !v || !v.videoWidth || st.busy) return;
  const g = bcSample(v), d = bcDiff(g, st.prev);
  st.prev = g;
  const ring = $('bcRing');
  if (!st.auto) { if (ring) ring.style.setProperty('--p', 0); return; }
  if (d > BC_MOVE) { st.moved = true; st.still = 0; }
  else if (d < BC_STILL) st.still += BC_TICK;
  else st.still = 0;
  const ready = st.moved && bcDiff(g, st.last) > BC_SAME;
  if (ring) ring.style.setProperty('--p', ready ? Math.min(1, st.still / BC_HOLD) : 0);
  const h = $('bcHint');
  if (h) h.textContent = !ready ? (st.pages.length ? 'اقلب الصفحة ثم ثبّت الجوال' : 'ضع الصفحة كاملة في الإطار وثبّت الجوال') : st.still ? 'ثبّت…' : 'ثبّت الجوال';
  if (ready && st.still >= BC_HOLD) bcShot(g);
}
async function bcShot(g) {
  const st = bcState, v = $('bcVid');
  if (!st || !v || !v.videoWidth || st.busy) return;
  st.busy = true;
  try {
    const k = Math.min(1, BC_W / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob || bcState !== st) return;
    st.pages.push({ blob, w: c.width, h: c.height, url: URL.createObjectURL(blob) });
    st.last = g || bcSample(v);
    st.moved = false; st.still = 0;
    if (typeof haptic === 'function') haptic();
    const f = $('bcFlash');
    if (f) f.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 260 });
    const n = $('bcCount');
    if (n) n.textContent = plural(st.pages.length, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة');
    const t = $('bcThumb');
    if (t) t.innerHTML = `<img src="${st.pages[st.pages.length - 1].url}" alt="">`;
  } finally { st.busy = false; }
}
function bcPagesHTML() {
  const st = bcState, n = st.pages.length;
  return `<div class="bc-pages">
    <div class="bc-phead"><button type="button" class="ghost" data-action="bc-more">→ صوّر صفحات أخرى</button><b>${n ? plural(n, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة') : 'لا صفحات'}</b></div>
    ${n ? `<div class="bc-grid">${st.pages.map((p, i) => `<figure><img src="${p.url}" alt=""><figcaption>${i + 1}</figcaption><button type="button" class="bc-del${st.sure === i + 1 ? ' sure' : ''}" data-action="bc-del" data-i="${i}">${st.sure === i + 1 ? 'متأكد؟' : '✕'}</button></figure>`).join('')}</div>` : '<p class="note-text">لم تصوّر أي صفحة بعد.</p>'}
    ${n ? `<div class="bc-acts">
      <button type="button" class="primary" data-action="bc-pdf" data-share="1">شارك ملف PDF</button>
      <button type="button" class="ghost" data-action="bc-pdf">احفظ ملف PDF</button>
      <button type="button" class="ghost small" data-action="bc-imgs">احفظ الصفحات صوراً</button>
    </div>
    <p class="note-text">أرسل الملف إلى Claude مع اسم الكتاب، فيعيد لك المحدد جاهزاً للصق في «📥 عدة فوائد مرة واحدة».</p>` : ''}
    <button type="button" class="ghost bc-close2${st.sure === -1 ? ' sure' : ''}" data-action="bc-close">${st.sure === -1 ? 'متأكد؟ ستُحذف الصفحات' : 'إغلاق'}</button>
  </div>`;
}
function bcShowPages() {
  const st = bcState;
  bcStop(st);
  st.view = 'pages'; st.sure = 0;
  bcDlg().innerHTML = bcPagesHTML();
}
// one page per picture, the page as big as the picture at A4's width
function bcPdf(pages) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); for (const b of [].concat(body)) put(b); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const N = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${N} >>`);
  pages.forEach((p, i) => {
    const n = 3 + i * 3, W = 595, H = Math.round(595 * p.h / p.w), draw = `q ${W} 0 0 ${H} 0 0 cm /Im Do Q`;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, [`<< /Length ${draw.length} >>\nstream\n`, draw, '\nendstream']);
    obj(n + 2, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`, p.bytes, '\nendstream']);
  });
  const xref = len, total = 3 + N * 3;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += `${String(offs[i]).padStart(10, '0')} 00000 n \n`;
  put(`${x}trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
async function bcOut(share) {
  const st = bcState;
  if (!st || !st.pages.length) return;
  const pages = [];
  for (const p of st.pages) pages.push({ w: p.w, h: p.h, bytes: new Uint8Array(await p.blob.arrayBuffer()) });
  const blob = bcPdf(pages), name = `mahami-pages-${today()}.pdf`;
  if (share) {
    const file = new File([blob], name, { type: 'application/pdf' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    downloadBlob(blob, name);
    toast('حُفظ ملف PDF في التنزيلات، فأرسله من هناك');
    return;
  }
  downloadBlob(blob, name);
  toast('حُفظ ملف PDF في التنزيلات');
}
function bcClose() {
  const st = bcState;
  if (st && st.pages.length && st.view === 'pages' && st.sure !== -1) { st.sure = -1; bcDlg().innerHTML = bcPagesHTML(); clearTimeout(st.sureT); st.sureT = setTimeout(() => { if (bcState === st && st.sure === -1) { st.sure = 0; bcDlg().innerHTML = bcPagesHTML(); } }, 4000); return; }
  if (st && st.pages.length && st.view === 'cam') { bcShowPages(); return; }
  bcStop(st);
  if (st) for (const p of st.pages) URL.revokeObjectURL(p.url);
  bcState = null;
  const d = $('bcDlg');
  if (d && d.open) d.close();
  if (d) d.innerHTML = '';
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action^="bc-"]');
  if (!b) return;
  const a = b.dataset.action, st = bcState;
  if (a === 'bc-open') { bcOpen(); return; }
  if (!st) return;
  if (a === 'bc-close') bcClose();
  else if (a === 'bc-shot') bcShot();
  else if (a === 'bc-auto') { st.auto = !st.auto; st.still = 0; b.classList.toggle('on', st.auto); b.textContent = st.auto ? 'تلقائي ✓' : 'تلقائي'; const h = $('bcHint'); if (h) h.textContent = st.auto ? 'ضع الصفحة كاملة في الإطار وثبّت الجوال' : 'اضغط الزر لتصوير الصفحة'; }
  else if (a === 'bc-done') bcShowPages();
  else if (a === 'bc-more') { st.view = 'cam'; st.sure = 0; st.moved = true; bcDlg().innerHTML = bcCamHTML(); bcStart(); }
  else if (a === 'bc-del') {
    const i = +b.dataset.i;
    if (st.sure !== i + 1) { st.sure = i + 1; bcDlg().innerHTML = bcPagesHTML(); return; }
    URL.revokeObjectURL(st.pages[i].url);
    st.pages.splice(i, 1);
    st.sure = 0;
    bcDlg().innerHTML = bcPagesHTML();
  } else if (a === 'bc-pdf') bcOut(!!b.dataset.share).catch(() => toast('تعذّر صنع الملف.'));
  else if (a === 'bc-imgs') { st.pages.forEach((p, i) => setTimeout(() => downloadBlob(p.blob, `mahami-page-${today()}-${i + 1}.jpg`), i * 300)); toast('حُفظت الصفحات في التنزيلات'); }
});
document.addEventListener('visibilitychange', () => {
  // the camera is let go while the app is away, and taken again on return
  const st = bcState;
  if (!st || st.view !== 'cam') return;
  if (document.hidden) bcStop(st); else if (!st.stream) bcStart();
});
