'use strict';
// «القارئ» (v219): a book's PDF read inside the app, from its page in «الكتب».
// His words: «أكثر ما يهمني التحديد ونسخ النص… وكتابة الفائدة في هامش الصفحات عند نصها فتجتمع من نفسها»، then
// «لا أريده أن يقرأ pdf كاملاً وإنما يكفي أن أحدد بالأصبع تحديداً مستقيماً أما الفقرة فيقرأها الذكاء لأنقلها كنص فائدة»
// (on a tablet and a Fold), and his choice «ب: ١ و٢ معاً»:
//  1) the file, page after page, where he stopped, straight highlights by finger, an eraser;
//  2) «انقله فائدة» and «انسخ نصه»: Claude reads only what he highlighted (a picture of those lines), and a 💡 by it.
// The file stays on this device (IndexedDB «mahami-reader», like «مؤلفاتي»: a book can be tens of MB), never in S,
// the backup or the sync. Its highlights, the page he stopped at and the page numbering are the book's own (S.books),
// so they are synced and backed up, and show again on any device that has the same file.

const RdFiles = (() => {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('mahami-reader', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((ok, no) => {
      const t = d.transaction('files', mode);
      const req = fn(t.objectStore('files'));
      t.oncomplete = () => ok(req && req.result);
      t.onerror = () => no(t.error);
      t.onabort = () => no(t.error);
    });
  };
  return {
    get: (id) => tx('readonly', (s) => s.get(id)),
    put: (f) => tx('readwrite', (s) => s.put(f)),
    del: (id) => tx('readwrite', (s) => s.delete(id)),
    // every file's book and size (v221, «المكتبة»); the files themselves are not read
    list: () => tx('readonly', (s) => s.getAll()).then((a) => (a || []).map((f) => ({ id: f.id, name: f.name, size: f.size, at: f.at, cov: f.cov || '', cw: f.cw || 0, n: f.n || 0 }))),
    // (v290) the picture of its first page and its number of pages, kept with the file (one PDF read per file per device)
    patch: async (id, o) => { const f = await tx('readonly', (s) => s.get(id)); if (f) await tx('readwrite', (s) => s.put({ ...f, ...o })); },
    forget: () => { if (dbp) dbp.then((d) => d.close()).catch(() => {}); dbp = null; },
  };
})();

// a highlight: the lines he drew one after another, on one page of the file; each line a rectangle in fractions of the page;
const rdNum = (v, d = 4) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : 0; };
function normalizeHl(h) {
  const r = (Array.isArray(h.r) ? h.r : []).filter((x) => Array.isArray(x) && x.length === 4).map((x) => x.map((n) => Math.min(1, Math.max(0, rdNum(n))))).filter((x) => x[2] > 0 && x[3] > 0);
  return { id: String(h.id), p: Math.max(1, Math.round(Number(h.p) || 1)), c: RD_COLORS.some(([k]) => k === h.c) ? h.c : 'y', r, t: String(h.t || ''), ben: String(h.ben || ''), at: Number(h.at) || Date.now(), x: rdExKeep(h.x), q: (Array.isArray(h.q) ? h.q : []).filter((m) => m && m.q && m.a).slice(-30).map((m) => ({ q: String(m.q), a: String(m.a), at: Number(m.at) || 0 })), ...(h.tt ? { tt: String(h.tt) } : {}), ...rdTgKeep(h.tg) };
}
// (v263, his choice «د: دفتر الموضوع») the topics a highlight is gathered under, across all books
function rdTgKeep(tg) { const a = [...new Set((Array.isArray(tg) ? tg : []).map((t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean))].slice(0, 12); return a.length ? { tg: a } : {}; }
// (v231) the pen's writing on a tablet, kept as he wrote it (no reading into text): one stroke on one page, its points
// flat [x, y, x, y…] in ten-thousandths of the page's width (so a stroke keeps its shape and thickness at any zoom)
const RD_INK = [['r', '#b91c1c', 'أحمر'], ['b', '#1d4ed8', 'أزرق'], ['k', '#111111', 'أسود'], ['g', '#15803d', 'أخضر'], ['y', '#facc15', 'أصفر']];
const RD_INKW = [18, 32, 56];
// (v232, his words «بودي أن تضيف أكثر من نوع قلم»): the kinds of pen; «p» the pen of v231
const RD_PENS = [['p', '🖊️', 'قلم'], ['f', '✒️', 'ريشة'], ['c', '✏️', 'رصاص'], ['h', '🖍️', 'تظليل']];
function normalizeInk(s) {
  // (v264) a point goes whole, its x and y together (and its pressure): dropping one number alone shifted every point
  // after it, x read as y, and his writing came out as boxes and long slanted lines across the page
  const raw = (Array.isArray(s.pts) ? s.pts : []).map((n) => Math.round(Number(n) || 0)), P = [], keep = [];
  const ok = (n) => n >= -100 && n <= 30000;
  for (let i = 0; i + 1 < raw.length; i += 2) if (ok(raw[i]) && ok(raw[i + 1])) { P.push(raw[i], raw[i + 1]); keep.push(i / 2); }
  const o = { id: String(s.id), p: Math.max(1, Math.round(Number(s.p) || 1)), c: RD_INK.some(([k]) => k === s.c) ? s.c : 'r', w: Math.min(120, Math.max(6, Math.round(Number(s.w) || 32))), pts: P, at: Number(s.at) || Date.now() };
  if (RD_PENS.some(([k]) => k === s.t) && s.t !== 'p') o.t = s.t;
  // the pressure at each point (0–100), for «ريشة» whose line grows with it
  if (o.t === 'f' && Array.isArray(s.pr) && s.pr.length === raw.length >> 1) o.pr = keep.map((i) => s.pr[i]).map((n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0))));
  return o;
}
// (v259, his choice «هـ٢»): bookmarks he names, on a page of the file; kept with the book so every device has them
// (v260) «✎ نص»: a text box he writes on the page, in a font, colour and size he picks, with a thin frame. x, y, w are
// fractions of the page; s is the size in thousandths of the page's width, so it grows and shrinks with the page
const normalizeRdTx = (x) => ({ id: String(x.id), p: Math.max(1, Math.round(Number(x.p) || 1)), x: Math.min(.98, Math.max(0, Number(x.x) || 0)), y: Math.min(.99, Math.max(0, Number(x.y) || 0)), w: Math.min(1, Math.max(.06, Number(x.w) || .5)), t: String(x.t || '').slice(0, 4000), f: String(x.f || ''), c: String(x.c || 'r'), s: Math.min(120, Math.max(10, Number(x.s) || 28)), at: Number(x.at) || Date.now() });
// (v357) a bookmark holds many pages, his words «أريد أن أضيف عليها صفحات أخرى»: ps the pages (sorted), p the first one
// (kept so a device on an older version still opens it at its first page)
const normalizeBm = (x) => {
  const pg = (v) => Math.max(1, Math.round(Number(v) || 1));
  const ps = [...new Set([...(Array.isArray(x.ps) ? x.ps : []), x.p].filter((v) => Number(v) > 0).map(pg))].sort((a, b) => a - b).slice(0, 500);
  if (!ps.length) ps.push(1);
  return { id: String(x.id), p: ps[0], ps, n: String(x.n || '').trim().slice(0, 80), at: Number(x.at) || Date.now() };
};
// «اشرح لي» (v222): the explanations Claude gave of a highlight, one for each way, kept so they are not paid for twice
const RD_EX = [['s', 'ببساطة'], ['e', 'بمثال'], ['w', 'معاني الكلمات']];
function rdExKeep(x) { const o = {}; if (x && typeof x === 'object') for (const [k] of RD_EX) if (typeof x[k] === 'string' && x[k].trim()) o[k] = x[k]; return o; }
// «مختصر» (v223): the text of the yellow highlights in pages he picks, in order of the pages, kept with the book
// (v224, his words «لا تجعل عند كل نص رقم صفحته وإنما يكفي أن يكتب فوق من صفحة كذا إلى كذا»): the text is its paragraphs alone;
// the «ص N» lines of v223 go. «ed» when he last edited it, «wr» the chapter of a book of «مؤلفاتي» it was added to
const rdSumText = (t) => String(t || '').split('\n').filter((l) => !/^ص [0-9٠-٩]+$/.test(l.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim();
function normalizeSum(x) {
  const wr = x.wr && x.wr.b && x.wr.ch ? { b: String(x.wr.b), ch: String(x.wr.ch), name: String(x.wr.name || ''), at: Number(x.wr.at) || 0 } : null;
  return { id: String(x.id), from: Math.max(1, Math.round(Number(x.from) || 1)), to: Math.max(1, Math.round(Number(x.to) || 1)), n: Math.max(0, Math.round(Number(x.n) || 0)), text: rdSumText(x.text), at: Number(x.at) || Date.now(), ed: Number(x.ed) || 0, ...(wr ? { wr } : {}) };
}
const rdSumRange = (x) => `من صفحة ${x.from} إلى صفحة ${x.to}`;
const RD_COLORS = [['y', '#fde047', 'أصفر'], ['g', '#86efac', 'أخضر'], ['p', '#f9a8d4', 'وردي'], ['b', '#93c5fd', 'أزرق'], ['s', '#b9c1cc', 'رمادي']]; // (v251) grey: what «📝 مختصر» takes, and only it
// (v251, his words «ضع امسح وظلل واسأل وركز بشكل ظاهر في الشريط العلوي وفي التركيز ضع أيقونة واحدة…»): the same buttons in the head and in
// the focus panel; «ظلّل» carries the colours
function rdToolBtns(cls, wide) {
  const c = cls ? ` class="${cls}"` : '';
  return `<button type="button"${cls || wide ? ` class="${[cls, wide ? 'rd-fwide' : ''].filter(Boolean).join(' ')}"` : ''} data-rd="mode" data-v="hl" aria-pressed="false"><i>🖍</i> ظلّل<span class="rd-dots">${RD_COLORS.map(([k, col, n]) => `<u data-rd="color" data-v="${k}" style="background:${col}" aria-label="${esc(n)}"></u>`).join('')}</span></button><button type="button"${c} data-rd="mode" data-v="erase" aria-pressed="false"><i>🧽</i><span class="rd-lb"> امسح</span></button><button type="button"${c} data-rd="ask" aria-pressed="false"><i>✨</i><span class="rd-lb"> اسأل</span></button><button type="button"${c} data-rd="mode" data-v="tx" aria-pressed="false"><i>✎</i><span class="rd-lb"> نص</span></button>`;
}
const rdColor = (k) => (RD_COLORS.find(([x]) => x === k) || RD_COLORS[0])[1];

let rdState = null;
let rdLibP = null;
function rdLib() {
  return rdLibP || (rdLibP = import('./vendor/pdfjs/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs'; return m; }).catch((e) => { rdLibP = null; throw e; }));
}
const rdBook = () => (rdState ? getBook(rdState.id) : null);
// the printed page number of a page of the file (he sets it once: «رقم هذه الصفحة في الكتاب»)
const rdBookPage = (b, p) => { const n = p - ((b && b.rdOff) || 0); return n > 0 ? n : ''; };
const rdKeep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
// (v307) each book as he left it, on this device (mahami-rdview: {book id: {z, x, y, p}}): the size, the page's place
// left and right (x: scrollLeft in page widths) and his place within the page (y: in page heights), on page p
const rdViewOf = (id) => { let m = {}; try { m = JSON.parse(rdKeep('mahami-rdview') || '{}') || {}; } catch {} return id === undefined ? m : m[id] || null; };
function rdViewKeep() {
  const st = rdState, pg = st && st.n && rdPg(st.cur);
  if (!pg || st.pinch || !st.W) return;
  const sc = $('rdScroll'), m = rdViewOf(), z = st.z || 1;
  const v = { z: Math.round(z * 1000) / 1000, x: Math.round(sc.scrollLeft / st.W * 1e4) / 1e4, y: Math.round((sc.scrollTop - pg.offsetTop) / Math.max(1, pg.offsetHeight) * 1e4) / 1e4, p: st.cur };
  const o = m[st.id];
  if (o && o.z === v.z && o.x === v.x && o.y === v.y && o.p === v.p) return;
  m[st.id] = v; rdKeep('mahami-rdview', JSON.stringify(m));
}

// ---------- in the book's page («الكتب»): add the file, read it ----------
async function rdFillRow(id) {
  const box = $('rdRow');
  if (!box) return;
  const b = getBook(id);
  if (!b) return;
  let f = null;
  try { f = await RdFiles.get(id); } catch {}
  if (!$('rdRow') || !ldraft || ldraft.id !== id) return;
  const n = b.hl.length;
  box.innerHTML = f
    ? `<div class="btn-row"><button type="button" class="primary" data-rd="open" data-v="${id}">📖 اقرأه في التطبيق${b.rdAt ? ` (توقفت عند ${rdPageLabel(b, b.rdAt)})` : ''}</button><button type="button" class="ghost" data-rd="unfile" data-v="${id}">أزل الملف</button></div>
       <p class="note-text">الملف: ${esc(f.name || 'كتاب.pdf')} | ${rdSize(f.size)} | في هذا الجهاز وحده</p>`
    : `<label class="ghost rd-add"><input type="file" id="rdFileIn" accept="application/pdf,.pdf" hidden>📄 أضف ملف الكتاب (PDF) لتقرأه هنا</label>
       ${n ? `<p class="note-text">تظليلاتك فيه محفوظة (${n}): أضف الملف نفسه لتظهر.</p>` : ''}
       <p class="note-text explain">يبقى الملف في هذا الجهاز وحده، ولا يدخل في النسخة الاحتياطية ولا المزامنة؛ أما تظليلاتك وفوائدك منه فتدخل.</p>`;
}
const rdSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} م.ب` : `${Math.max(1, Math.round(n / 1024))} ك.ب`);
const rdPageLabel = (b, p) => { const bp = rdBookPage(b, p); return bp ? `ص ${bp}` : `صفحة الملف ${p}`; };

document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'rdFileIn') return;
  const file = e.target.files && e.target.files[0];
  const id = ldraft && ldraft.kind === 'book' ? ldraft.id : '';
  if (!file || !id) return;
  const box = $('rdRow');
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') { if (box) box.insertAdjacentHTML('beforeend', '<p class="note-text rd-err">هذا الملف ليس PDF. اختر ملف الكتاب بصيغة PDF.</p>'); return; }
  try {
    await RdFiles.put({ id, blob: file, name: file.name, size: file.size, at: Date.now() });
    rdShelf = null;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch {
    if (box) box.insertAdjacentHTML('beforeend', '<p class="note-text rd-err">تعذّر حفظ الملف في الجهاز. قد تكون مساحته ممتلئة.</p>');
    return;
  }
  rdFillRow(id);
});

let rdUnArmed = 0;
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-rd]');
  if (!el) return;
  const a = el.dataset.rd, v = el.dataset.v;
  if (a === 'bmcopy' || a === 'bmsend') { const b = rdState ? rdBook() : getBook(el.dataset.b), x = b && b.bm.find((y) => y.id === v); if (x) (a === 'bmcopy' ? rdBmCopy : rdBmSend)(b, x, el); return; }
  if (a === 'bmopen') { const [id, p] = String(v).split(':'); rdOpen(id, Number(p)); return; }
  if (a === 'open') {
    if (ldraft && ldraft.kind === 'book' && !saveLib()) return; // what was changed in the book is kept first
    closeLib(); render();
    rdOpen(v);
    return;
  }
  if (a === 'unfile') {
    if (Date.now() - rdUnArmed > 3000) { rdUnArmed = Date.now(); el.textContent = 'متأكد؟ يُزال من الجهاز'; el.classList.add('armed'); setTimeout(() => { if (el.isConnected) { el.textContent = 'أزل الملف'; el.classList.remove('armed'); } }, 3000); return; }
    rdUnArmed = 0;
    rdShelf = null;
    RdFiles.del(v).catch(() => {}).then(() => rdFillRow(v));
    return;
  }
  if (rdState) { if (a !== 'menu' && el.closest('#rdTools')) rdMenu(false); if (a !== 'color' && el.closest('#rdFPanel')) rdFPanel(false); rdAction(a, el, e); }
});

// ---------- «المكتبة» (v221): every book in «الكتب» that has its PDF on this device ----------
// His words: «كل الكتب التي لها نسخة pdf في كتب تظهر في صفحة مكتبة ضمن صفحاتي»
let rdShelf = null; // [{id, name, size, at}] read from the device, null until read
const libShelf = { tab: 'books', open: '', edit: '', add: '', tag: '', tgRen: '', tgAdd: '' }; // «الكتب | مختصرات», and the summary opened from the reader
function viewLibrary() {
  if (!rdShelf) RdFiles.list().then((a) => { rdShelf = a; if (ui.tab === 'library') render(); lbCovers(); }).catch(() => { rdShelf = []; if (ui.tab === 'library') render(); });
  const files = (rdShelf || []).filter((f) => getBook(f.id));
  const books = files.map((f) => ({ b: getBook(f.id), f })).sort((x, y) => x.b.title.localeCompare(y.b.title, 'ar'));
  const card = ({ b, f }) => {
    const left = lbLeft(b, f), sh = lbShelfOf(b);
    return `<div class="lb-cw"><button type="button" class="lb-card" data-rd="open" data-v="${b.id}">
      ${lbCover(b, f)}
      <span class="lb-txt"><b>${esc(b.title)}</b>${b.author ? `<small>${esc(b.author)}</small>` : ''}
        <span class="book-line">${[BOOK_STATUS[b.status], b.rdAt ? `توقفت عند ${rdPageLabel(b, b.rdAt)}` : 'لم تبدأه هنا', left ? left.text : '', b.hl.length ? `تظليلات: ${b.hl.length}` : '', sh ? `📁 ${sh.name}` : '', rdSize(f.size)].filter(Boolean).join(' | ')}</span>
        ${left && left.pct != null ? `<span class="lb-bar" aria-hidden="true"><i style="width:${left.pct}%"></i></span>` : ''}</span>
    </button><button type="button" class="lb-dots" data-action="lbf-mv" data-v="${b.id}" aria-label="انقله إلى ملف" aria-expanded="${lbFd.mv === b.id}">⋯</button>
    ${lbFd.mv === b.id ? lbMoveHTML(b) : ''}</div>`;
  };
  const sums = S.books.flatMap((b) => b.sums.map((x) => ({ b, x }))).sort((p, q) => q.x.at - p.x.at);
  const tags = lbTags(), bmN = S.books.reduce((n, b) => n + b.bm.length, 0);
  const tabs = `<div class="seg lb-tabs"><button type="button" data-action="lb-tab" data-v="books" aria-pressed="${libShelf.tab !== 'sums' && libShelf.tab !== 'tags'}">الكتب</button><button type="button" data-action="lb-tab" data-v="sums" aria-pressed="${libShelf.tab === 'sums'}">مختصرات${sums.length ? ` (${sums.length})` : ''}</button><button type="button" data-action="lb-tab" data-v="tags" aria-pressed="${libShelf.tab === 'tags'}">المواضيع${benCats().length ? ` (${benCats().length})` : ''}</button><button type="button" data-action="lb-tab" data-v="bms" aria-pressed="${libShelf.tab === 'bms'}">الإشارات${bmN ? ` (${bmN})` : ''}</button></div>`;
  if (libShelf.tab === 'bms') return `${moreCrumb()}
  <section class="section">
    <div class="section-head"><h2>المكتبة</h2></div>
    ${tabs}
    ${lbBmsHTML()}
  </section>`;
  if (libShelf.tab === 'tags') return `${moreCrumb()}
  <section class="section">
    <div class="section-head"><h2>المكتبة</h2></div>
    ${tabs}
    ${lbTagsHTML(tags)}
  </section>`;
  if (libShelf.tab === 'sums') return `${moreCrumb()}
  <section class="section">
    <div class="section-head"><h2>المكتبة</h2></div>
    ${tabs}
    ${sums.length ? `<div class="lb-sums">${sums.map(({ b, x }) => `<details class="lb-sum" data-sum="${x.id}"${libShelf.open === x.id ? ' open' : ''}>
      <summary><b>📝 ${esc(b.title)}</b><span class="book-line">${[rdSumRange(x), x.wr ? `في كتابك: «${x.wr.name}»` : '', plural(x.n, 'تظليل واحد', 'تظليلان', 'تظليلات', 'تظليلاً'), fmtDate(iso(new Date(x.at)), { day: 'numeric', month: 'long' })].filter(Boolean).join(' | ')}</span></summary>
      ${lbSumBody(b, x)}
    </details>`).join('')}</div>`
      : '<p class="empty">لا مختصرات بعد. افتح كتاباً في القارئ، واضغط «📝 مختصر» في أعلاه، واختر الصفحات.</p>'}
  </section>`;
  return `${moreCrumb()}
  <section class="section">
    <div class="section-head"><h2>المكتبة</h2>${books.length ? `<span class="num">${plural(books.length, 'كتاب واحد', 'كتابان', 'كتب', 'كتاباً')}</span>` : ''}</div>
    ${tabs}
    ${rdShelf ? lbAddHTML(files) : ''}
    ${!rdShelf ? '<p class="note-text"><span class="spin"></span> تُقرأ ملفات هذا الجهاز…</p>'
      : books.length ? `${lbRecentHTML(books)}${lbShelvesHTML(books)}${lbShown(books).length ? `<div class="lb-list">${lbShown(books).map(card).join('')}</div>` : '<p class="empty">لا كتاب في هذا الملف بعد. اضغط «⋯» في بطاقة كتاب، واختر هذا الملف.</p>'}`
      : '<p class="empty">لا كتاب له ملف PDF في هذا الجهاز بعد. اضغط «＋ أضف كتاباً إلى المكتبة»، أو أضف ملف الكتاب من صفحته في «الكتب».</p>'}
    <p class="note-text explain">الملفات في هذا الجهاز وحده. يُضاف ملف الكتاب من هنا أو من صفحته في «الكتب»، ويُزال من صفحته في «الكتب».</p>
  </section>`;
}
Object.assign(LibraryViews, { library: viewLibrary });
// (v357) «الإشارات» in «المكتبة»: every book's bookmarks, each with its pages, «انسخ الصفحات» and «أرسلها مع صفحاتها»
function lbBmsHTML() {
  const books = S.books.filter((b) => b.bm.length).sort((x, y) => x.title.localeCompare(y.title, 'ar'));
  if (!books.length) return '<p class="empty">لا إشارات بعد. افتح كتاباً في القارئ، واضغط «🔖 إشارات» في أعلاه.</p>';
  const has = new Set((rdShelf || []).map((f) => f.id));
  return `<div class="lb-bms">${books.map((b) => `<div class="lb-bmbook"><p class="lb-lbl">📖 ${esc(b.title)}</p>${b.bm.slice().sort((x, y) => x.p - y.p || x.at - y.at).map((x) => `<div class="rd-bmrow lb-bm">
    <div class="rd-bmtop"><span class="rd-bmgo"><b>${esc(x.n || 'بلا اسم')}</b><small>${rdBmCount(x)}</small></span></div>
    <div class="rd-bmpgs">${x.ps.map((p) => has.has(b.id) ? `<button type="button" class="rd-bmpg" data-rd="bmopen" data-v="${b.id}:${p}">${esc(rdPageLabel(b, p))}</button>` : `<span class="rd-bmpg">${esc(rdPageLabel(b, p))}</span>`).join('')}</div>
    <div class="rd-bmacts"><button type="button" class="ghost" data-rd="bmcopy" data-b="${b.id}" data-v="${x.id}">📋 انسخ الصفحات</button>${has.has(b.id) ? `<button type="button" class="ghost" data-rd="bmsend" data-b="${b.id}" data-v="${x.id}">📤 أرسلها مع صفحاتها</button>` : ''}</div>
  </div>`).join('')}</div>`).join('')}</div>`;
}
// ---------- (v290) «المكتبة»: «آخر ما فتحت», the folders («ملفات»), each book's first page and what is left of it ----------
// His words: «إمكانية تصنيف الكتب داخل ملفات مع أعلاه سطر بثلاث كتب آخر ما فتحت / وأيضًا ضع لي في بطاقة أي كتاب صفحة
// الكتاب الأولى + كم بقي منه لإتمامه», his choice «أ: نعم، نفذه وانشره» after the picture.
// The folders are S.settings.lbShelves [{id, name}] (synced), a book's folder b.shelf; one folder for a book.
const lbFd = { f: '', mv: '', add: false, ren: '', del: 0 }; // the folder shown ('' all, '-' none), the book whose «⋯» is open
const lbShelves = () => (Array.isArray(S.settings.lbShelves) ? S.settings.lbShelves : []).filter((x) => x && x.id && x.name);
const lbShelfOf = (b) => (b.shelf ? lbShelves().find((x) => x.id === b.shelf) : null) || null;
const lbShown = (books) => (lbFd.f === '-' ? books.filter(({ b }) => !lbShelfOf(b)) : lbFd.f ? books.filter(({ b }) => b.shelf === lbFd.f) : books);
// what is left: the book's pages in «الكتب», or else the pages of its file
function lbLeft(b, f) {
  if (b.status === 'read') return { text: 'أتممته', pct: 100 };
  const all = b.pages || f.n || 0;
  if (!all) return null;
  const at = b.pages ? Math.max(b.page || 0, b.rdAt ? Number(rdBookPage(b, b.rdAt)) || 0 : 0) : b.rdAt || 0;
  const left = Math.max(0, all - at);
  return { text: left ? `بقي ${plural(left, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة')}` : 'بلغت آخره', pct: Math.min(100, Math.round((at / all) * 100)) };
}
const lbCover = (b, f, big = true) => (f.cov ? `<img class="lb-cov${big ? '' : ' sm'}" src="${f.cov}" alt="" aria-hidden="true">` : `<span class="lb-spine${big ? '' : ' sm'}" aria-hidden="true">📖</span>`);
function lbRecentHTML(books) {
  const r = books.filter(({ b }) => b.rdSeen).sort((x, y) => y.b.rdSeen - x.b.rdSeen).slice(0, 3);
  if (!r.length) return '';
  return `<p class="lb-lbl">آخر ما فتحت</p><div class="lb-recent">${r.map(({ b, f }) => `<button type="button" class="lb-rc" data-rd="open" data-v="${b.id}">${lbCover(b, f, false)}<span class="lb-txt"><b>${esc(b.title)}</b></span></button>`).join('')}</div>`;
}
function lbShelvesHTML(books) {
  const sh = lbShelves();
  if (lbFd.f && lbFd.f !== '-' && !sh.some((x) => x.id === lbFd.f)) lbFd.f = '';
  const n = (id) => books.filter(({ b }) => (id === '-' ? !lbShelfOf(b) : b.shelf === id)).length;
  const chip = (v, t) => `<button type="button" class="lb-fd" data-action="lbf-f" data-v="${v}" aria-pressed="${lbFd.f === v}">${t}</button>`;
  const cur = sh.find((x) => x.id === lbFd.f);
  return `<div class="lb-fds">${chip('', `الكل (${books.length})`)}${sh.map((x) => chip(x.id, `📁 ${esc(x.name)} (${n(x.id)})`)).join('')}${sh.length ? chip('-', `بلا ملف (${n('-')})`) : ''}<button type="button" class="lb-fd lb-fd-add" data-action="lbf-add">＋ ملف جديد</button></div>
    ${lbFd.add ? `<div class="lb-fdform"><input id="lbFdName" type="text" maxlength="40" placeholder="اسم الملف، مثل: المنطق"><button type="button" class="primary" data-action="lbf-addgo">أضفه</button><button type="button" class="ghost" data-action="lbf-cancel">إلغاء</button></div>` : ''}
    ${cur ? (lbFd.ren === cur.id ? `<div class="lb-fdform"><input id="lbFdName" type="text" maxlength="40" value="${esc(cur.name)}"><button type="button" class="primary" data-action="lbf-rengo">احفظ</button><button type="button" class="ghost" data-action="lbf-cancel">إلغاء</button></div>`
      : `<div class="btn-row lb-fdtools"><button type="button" class="ghost" data-action="lbf-ren">✎ غيّر اسمه</button><button type="button" class="ghost danger" data-action="lbf-del">حذف الملف</button></div>`) : ''}`;
}
function lbMoveHTML(b) {
  const sh = lbShelves();
  return `<div class="lb-mv"><b>انقله إلى ملف:</b><div class="lb-fds">${sh.map((x) => `<button type="button" class="lb-fd" data-action="lbf-to" data-v="${b.id}:${x.id}" aria-pressed="${b.shelf === x.id}">📁 ${esc(x.name)}</button>`).join('')}<button type="button" class="lb-fd" data-action="lbf-to" data-v="${b.id}:" aria-pressed="${!lbShelfOf(b)}">بلا ملف</button></div>
    <div class="lb-fdform"><input id="lbMvName" type="text" maxlength="40" placeholder="أو ملف جديد: اسمه"><button type="button" class="primary" data-action="lbf-tonew" data-v="${b.id}">أضفه إليه</button></div></div>`;
}
function lbShelfNew(name) {
  name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) { toast('اكتب اسم الملف.'); return null; }
  const sh = lbShelves(), had = sh.find((x) => x.name === name);
  if (had) return had;
  const x = { id: uid(), name };
  S.settings.lbShelves = [...sh, x];
  return x;
}
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-action^="lbf-"]');
  if (!el) return;
  const a = el.dataset.action, v = el.dataset.v || '';
  if (a === 'lbf-f') { lbFd.f = v; lbFd.ren = ''; lbFd.del = 0; lbFd.mv = ''; render(); return; }
  if (a === 'lbf-add') { lbFd.add = !lbFd.add; lbFd.ren = ''; render(); if (lbFd.add) setTimeout(() => $('lbFdName') && $('lbFdName').focus(), 0); return; }
  if (a === 'lbf-cancel') { lbFd.add = false; lbFd.ren = ''; render(); return; }
  if (a === 'lbf-addgo') { const x = lbShelfNew($('lbFdName') && $('lbFdName').value); if (!x) return; lbFd.add = false; lbFd.f = x.id; save(); render(); toast(`أُضيف الملف «${x.name}». انقل إليه كتبه من «⋯» في بطاقة كل كتاب.`); return; }
  if (a === 'lbf-ren') { lbFd.ren = lbFd.f; lbFd.add = false; render(); return; }
  if (a === 'lbf-rengo') {
    const name = String($('lbFdName') ? $('lbFdName').value : '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) { toast('اكتب اسم الملف.'); return; }
    S.settings.lbShelves = lbShelves().map((x) => (x.id === lbFd.ren ? { ...x, name } : x));
    lbFd.ren = ''; save(); render(); return;
  }
  if (a === 'lbf-del') {
    if (Date.now() - lbFd.del > 3000) { lbFd.del = Date.now(); el.textContent = 'متأكد؟ تبقى كتبه بلا ملف'; el.classList.add('armed'); setTimeout(() => { if (el.isConnected) { el.textContent = 'حذف الملف'; el.classList.remove('armed'); } }, 3000); return; }
    const id = lbFd.f;
    S.settings.lbShelves = lbShelves().filter((x) => x.id !== id);
    for (const b of S.books) if (b.shelf === id) b.shelf = '';
    lbFd.f = ''; lbFd.del = 0; save(); render(); return;
  }
  if (a === 'lbf-mv') { lbFd.mv = lbFd.mv === v ? '' : v; render(); return; }
  if (a === 'lbf-to' || a === 'lbf-tonew') {
    const [bid, sid] = v.split(':'), b = getBook(bid);
    if (!b) return;
    const x = a === 'lbf-tonew' ? lbShelfNew($('lbMvName') && $('lbMvName').value) : sid ? lbShelves().find((s) => s.id === sid) : null;
    if (a === 'lbf-tonew' && !x) return;
    b.shelf = x ? x.id : '';
    lbFd.mv = ''; save(); render();
    toast(x ? `نُقل «${b.title}» إلى «${x.name}»` : `«${b.title}» بلا ملف الآن`);
  }
});
// the first page of each file, drawn once on this device (in the background, one file at a time) with its number of pages
let lbCovBusy = false;
const LB_COV_W = 360; // (v296) his ask «أن تظهر صور الكتب في المكتبة بشكل أكبر»: wide enough for the bigger cover on a phone
async function lbCovers() {
  if (lbCovBusy || !rdShelf) return;
  const f = rdShelf.find((x) => getBook(x.id) && (!x.cov || x.cw < LB_COV_W) && !x.covFail); // (v296) covers drawn at 160 are drawn again, sharper
  if (!f) return;
  lbCovBusy = true;
  try {
    const rec = await RdFiles.get(f.id);
    const lib = await rdLib();
    const doc = await lib.getDocument({ data: new Uint8Array(await rec.blob.arrayBuffer()), cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: './vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
    const pg = await doc.getPage(1), vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: LB_COV_W / vp0.width });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: cx, viewport: vp }).promise;
    f.cov = cv.toDataURL('image/jpeg', 0.7); f.cw = LB_COV_W; f.n = doc.numPages;
    doc.destroy();
    await RdFiles.patch(f.id, { cov: f.cov, cw: f.cw, n: f.n });
  } catch { f.covFail = true; }
  lbCovBusy = false;
  if (ui.tab === 'library' && !document.querySelector('#lbFdName, #lbMvName')) render();
  setTimeout(lbCovers, 50);
}

// (v285) adding a book from «المكتبة» itself (his words: «اجعلي لي القدرة بإضافة الكتب مباشرة من المكتبة», his choice
// «أ: نعم، نفذه وانشره» after the picture): a PDF is chosen, then a new book (title, author, status) or a book of «الكتب»
// with no file on this device yet; the file is kept as the book page's «أضف ملف الكتاب» keeps it
let lbAdd = null; // {file, name, size, mode: 'new'|'old', title, author, status, book}
const lbAddTitle = (n) => String(n || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
function lbAddHTML(files) {
  if (!lbAdd) return `<div class="btn-row lb-add"><label class="primary lb-addbtn"><input type="file" id="lbFileIn" accept="application/pdf,.pdf" hidden>＋ أضف كتاباً إلى المكتبة</label></div>`;
  const has = new Set(files.map((f) => f.id));
  const free = S.books.filter((b) => !has.has(b.id)).sort((x, y) => x.title.localeCompare(y.title, 'ar'));
  const old = lbAdd.mode === 'old' && free.length;
  return `<div class="lb-addbox">
    <h3>أضف كتاباً إلى المكتبة</h3>
    <p class="note-text">الملف: <bdi>${esc(lbAdd.name)}</bdi> | ${rdSize(lbAdd.size)} ✓</p>
    ${free.length ? `<div class="seg"><button type="button" data-action="lb-add-mode" data-v="new" aria-pressed="${!old}">كتاب جديد</button><button type="button" data-action="lb-add-mode" data-v="old" aria-pressed="${!!old}">كتاب في «الكتب»</button></div>` : ''}
    ${old ? `<label class="field"><span>أيّ كتاب؟ (الكتب التي ليس لها ملف في هذا الجهاز)</span><select id="lbaBook">${free.map((b) => `<option value="${b.id}"${b.id === lbAdd.book ? ' selected' : ''}>${esc(b.title)}${b.author ? ` | ${esc(b.author)}` : ''}</option>`).join('')}</select></label>`
      : `<label class="field"><span>عنوان الكتاب</span><input id="lbaTitle" value="${esc(lbAdd.title)}"></label>
    <label class="field"><span>المؤلف (اختياري)</span><input id="lbaAuthor" value="${esc(lbAdd.author)}"></label>
    <div class="field"><span>حاله</span><div class="chips wrap">${['reading', 'want', 'read'].map((k) => `<button type="button" class="chip" data-action="lb-add-st" data-v="${k}" aria-pressed="${lbAdd.status === k}">${BOOK_STATUS[k]}</button>`).join('')}</div></div>`}
    <div class="btn-row"><button type="button" class="primary" data-action="lb-add-go">أضفه</button><button type="button" class="ghost" data-action="lb-add-cancel">إلغاء</button></div>
  </div>`;
}
// what he typed is kept before the panel is drawn again
function lbAddKeep() {
  if (!lbAdd) return;
  if ($('lbaTitle')) lbAdd.title = $('lbaTitle').value;
  if ($('lbaAuthor')) lbAdd.author = $('lbaAuthor').value;
  if ($('lbaBook')) lbAdd.book = $('lbaBook').value;
}
document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'lbFileIn') return;
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') { toast('هذا الملف ليس PDF. اختر ملف الكتاب بصيغة PDF.'); return; }
  lbAdd = { file, name: file.name, size: file.size, mode: 'new', title: lbAddTitle(file.name), author: '', status: 'want', book: '' };
  render();
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest && e.target.closest('[data-action^="lb-add-"]');
  if (!el || !lbAdd) return;
  const a = el.dataset.action;
  lbAddKeep();
  if (a === 'lb-add-cancel') { lbAdd = null; render(); return; }
  if (a === 'lb-add-mode') { lbAdd.mode = el.dataset.v; render(); return; }
  if (a === 'lb-add-st') { lbAdd.status = el.dataset.v; render(); return; }
  if (a !== 'lb-add-go' || el.disabled) return;
  const old = lbAdd.mode === 'old' && $('lbaBook');
  let b = old ? getBook(lbAdd.book) : null;
  if (old && !b) { toast('اختر الكتاب.'); return; }
  const title = lbAdd.title.trim();
  if (!old && !title) { toast('اكتب عنوان الكتاب.'); return; }
  el.disabled = true;
  if (!b) b = normalizeBook({ title, author: lbAdd.author.trim(), status: lbAdd.status, start: lbAdd.status === 'reading' ? today() : '' });
  try {
    await RdFiles.put({ id: b.id, blob: lbAdd.file, name: lbAdd.name, size: lbAdd.size, at: Date.now() });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch { el.disabled = false; toast('تعذّر حفظ الملف في الجهاز. قد تكون مساحته ممتلئة.'); return; }
  if (!getBook(b.id)) { S.books.push(b); save(); }
  lbAdd = null; rdShelf = null;
  toast(`أُضيف «${b.title}» إلى المكتبة`);
  render();
  // a book now read and not in «خطِّط» yet: its steps open, as saving it in «الكتب» does (v140)
  if (!old && b.status === 'reading' && bookNeedLink(b) && !bookGoal(b)) setTimeout(() => khWizard({ step: 0, book: b.id, yText: `قراءة «${b.title}»` }), 0);
});
// one summary opened in «مختصرات»: its text, or editing it, or adding it to a book of «مؤلفاتي»
function lbSumBody(b, x) {
  const v = `${b.id}:${x.id}`;
  if (libShelf.edit === x.id) return `<label class="field"><span>المختصر</span><textarea id="lbSumEd" rows="12">${esc(x.text)}</textarea></label>
      <div class="btn-row"><button type="button" class="primary" data-action="lb-sum-save" data-v="${v}">احفظ</button><button type="button" class="ghost" data-action="lb-sum-cancel" data-v="${v}">إلغاء</button></div>`;
  if (libShelf.add === x.id) {
    const books = (wrUi.list || []).filter((w) => w.kind === 'book');
    return `<p class="note-text">يُضاف المختصر فصلاً جديداً في آخر الكتاب الذي تختاره، عنوانه «مختصر «${esc(b.title)}»: ${rdSumRange(x)}».</p>
      ${wrUi.list ? `<label class="field"><span>إلى أي كتاب من «مؤلفاتي»؟</span><select id="lbSumTo"><option value="new">كتاب جديد: «مختصر ${esc(b.title)}»</option>${books.map((w) => `<option value="${w.id}">${esc(w.title || 'كتاب بلا عنوان')}</option>`).join('')}</select></label>` : '<p class="note-text"><span class="spin"></span> تُقرأ كتبك…</p>'}
      <div class="btn-row"><button type="button" class="primary" data-action="lb-sum-addgo" data-v="${v}"${wrUi.list ? '' : ' disabled'}>أضفه</button><button type="button" class="ghost" data-action="lb-sum-cancel" data-v="${v}">إلغاء</button></div>`;
  }
  const changed = x.wr && x.ed > x.wr.at;
  return `<div class="lb-sum-text"><h4>${rdSumRange(x)}</h4>${x.text.split(/\n+/).filter((l) => l.trim()).map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      ${x.wr ? `<p class="note-text lb-sum-wr">📚 في كتابك «${esc(x.wr.name)}»${changed ? ' | عدّلت المختصر بعد إضافته' : ''}</p>` : ''}
      <div class="btn-row"><button type="button" class="ghost" data-action="lb-sum-edit" data-v="${v}">✎ عدّله</button>${x.wr ? `<button type="button" class="ghost" data-action="lb-sum-open" data-v="${v}">افتحه في كتابك</button>${changed ? `<button type="button" class="ghost" data-action="lb-sum-push" data-v="${v}">انقل التعديل إلى فصله</button>` : ''}` : `<button type="button" class="primary" data-action="lb-sum-add" data-v="${v}">📚 أضفه إلى كتاب من «مؤلفاتي»</button>`}<button type="button" class="ghost" data-action="lb-sum-copy" data-v="${v}">انسخه</button><button type="button" class="ghost danger" data-action="lb-sum-del" data-v="${v}">حذف</button></div>`;
}
const lbSumHTML = (x) => x.text.split(/\n+/).filter((l) => l.trim()).map((l) => `<p>${esc(l.trim())}</p>`).join('');
async function lbSumBooks() { if (!wrUi.list) { try { wrUi.list = (await WBooks.all()).sort((a, c) => c.updated - a.updated); } catch { wrUi.list = []; } } return wrUi.list; }
let lbDelArmed = '', lbPushArmed = '';
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-action^="lb-"]');
  if (!el) return;
  const a = el.dataset.action, [bid, sid] = String(el.dataset.v || '').split(':');
  if (a === 'lb-tab') { libShelf.tab = el.dataset.v; libShelf.open = ''; libShelf.edit = ''; libShelf.add = ''; render(); return; }
  const b = getBook(bid), x = b && b.sums.find((s) => s.id === sid);
  if (!x) return;
  libShelf.open = x.id;
  if (a === 'lb-sum-edit') { libShelf.edit = x.id; libShelf.add = ''; render(); return; }
  if (a === 'lb-sum-cancel') { libShelf.edit = ''; libShelf.add = ''; render(); return; }
  if (a === 'lb-sum-save') {
    const t = rdSumText($('lbSumEd') ? $('lbSumEd').value : '');
    if (!t) { toast('المختصر فارغ. اكتب نصه أو احذفه.'); return; }
    if (t !== x.text) { x.text = t; x.ed = Date.now(); save(); }
    libShelf.edit = ''; render(); return;
  }
  if (a === 'lb-sum-add') { libShelf.add = x.id; libShelf.edit = ''; render(); lbSumBooks().then(() => { if (ui.tab === 'library') render(); }); return; }
  if (a === 'lb-sum-addgo') {
    const to = $('lbSumTo') ? $('lbSumTo').value : '';
    if (!to) return;
    lbSumBooks().then(async (list) => {
      let w = to === 'new' ? null : list.find((k) => k.id === to);
      if (to !== 'new' && !w) { toast('لم أجد هذا الكتاب في «مؤلفاتي».'); return; }
      const ch = normalizeWChapter({ title: digitsOut(`مختصر «${b.title}»: ${rdSumRange(x)}`), html: lbSumHTML(x) });
      if (!w) { w = normalizeWBook({ kind: 'book', title: `مختصر ${b.title}`, chapters: [ch] }); list.unshift(w); }
      else w.chapters.push(ch);
      await wrSave(w);
      x.wr = { b: w.id, ch: ch.id, name: w.title || 'كتاب بلا عنوان', at: Date.now() };
      save();
      libShelf.add = ''; render(); toast(`أُضيف إلى «${x.wr.name}»`);
    });
    return;
  }
  if (a === 'lb-sum-open' || a === 'lb-sum-push') {
    lbSumBooks().then(async (list) => {
      const w = list.find((k) => k.id === x.wr.b), c = w && w.chapters.find((k) => k.id === x.wr.ch);
      if (!c) { toast('لم أجد فصله: لعلك حذفته من كتابك.'); delete x.wr; save(); render(); return; }
      if (a === 'lb-sum-open') { ui.tab = 'writing'; wrUi.tab = 'book'; wrUi.book = w.id; render(); wrEdit(w, c.id); return; }
      if (lbPushArmed !== x.id) { lbPushArmed = x.id; const fn = new Set([...String(c.html || '').matchAll(/data-fn="([^"]+)"/g)].map((m) => m[1]).filter((id) => (c.notes || {})[id] !== undefined)).size; el.textContent = `متأكد؟ يحلّ محلّ نص فصله${fn ? `، ويمحو منه ${plural(fn, 'حاشية واحدة', 'حاشيتين', 'حواشٍ', 'حاشية')}` : ''}`; el.classList.add('armed'); setTimeout(() => { if (lbPushArmed === x.id) lbPushArmed = ''; if (el.isConnected) { el.textContent = 'انقل التعديل إلى فصله'; el.classList.remove('armed'); } }, 4000); return; }
      lbPushArmed = '';
      c.html = lbSumHTML(x); c.notes = {}; c.nhtml = {}; c.updated = Date.now();
      await wrSave(w);
      x.wr.at = Date.now(); save(); render(); toast('نُقل التعديل إلى فصله');
    });
    return;
  }
  if (a === 'lb-sum-copy') { navigator.clipboard.writeText(`${b.title}\n${rdSumRange(x)}\n\n${x.text}`).then(() => toast('نُسخ المختصر'), () => toast('تعذّر النسخ')); return; }
  if (a === 'lb-sum-del') {
    if (lbDelArmed !== sid) { lbDelArmed = sid; el.textContent = 'متأكد؟'; el.classList.add('armed'); setTimeout(() => { if (lbDelArmed === sid) lbDelArmed = ''; if (el.isConnected) { el.textContent = 'حذف'; el.classList.remove('armed'); } }, 4000); return; }
    lbDelArmed = '';
    b.sums = b.sums.filter((s) => s.id !== sid);
    save(); render();
  }
});

// ---------- the reader ----------
function rdDialog() {
  let d = $('rdView');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'rdView';
  d.className = 'fullscreen rd-view';
  d.setAttribute('aria-label', 'القارئ');
  d.innerHTML = `<div class="rd-wrap">
    <div class="rd-head">
      <button type="button" class="icon-btn" data-rd="close" aria-label="رجوع"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      <b class="rd-title" id="rdTitle"></b>
      <button type="button" class="rd-pgbtn" data-rd="sync" id="rdSyncBtn" aria-label="زامن">⟳<span class="rd-sumtx"> زامن</span></button>
      <button type="button" class="rd-pgbtn" data-rd="sumpop" aria-label="مختصر">📝<span class="rd-sumtx"> مختصر</span></button>
      <button type="button" class="rd-pgbtn" data-rd="gather" aria-pressed="false" aria-label="اجمع">📎<span class="rd-sumtx"> اجمع</span></button>
      <button type="button" class="rd-pgbtn" data-rd="bmpop" id="rdBmBtn" aria-label="الإشارات">🔖<span class="rd-sumtx"> إشارات</span></button>
      <button type="button" class="rd-pgbtn" data-rd="pgpop" id="rdPgBtn"></button>
      <button type="button" class="rd-benbtn" data-rd="panel" id="rdBenBtn" aria-label="فوائد هذه الصفحة"></button>
      <span class="rd-hd2">${rdToolBtns('rd-pgbtn')}<button type="button" class="rd-pgbtn" data-rd="focus"><i>🎯</i><span class="rd-lb"> تركيز</span></button><button type="button" class="rd-pgbtn" data-rd="menu" id="rdMenuBtn" aria-label="الأدوات" aria-expanded="false">☰</button></span>
    </div>
    <div class="rd-main">
      <div class="rd-col" id="rdCol">
      <div class="rd-scroll" id="rdScroll"><div class="rd-pages" id="rdPages"></div></div>
    <div class="rd-tools" id="rdTools" hidden>
      <button type="button" data-rd="themes"><i>🎨</i>الألوان</button>
      <button type="button" data-rd="rem"><i>🔔</i>تذكير</button>
      <button type="button" data-rd="idea"><i>✍️</i>فكرة كتابية</button>
      <button type="button" data-rd="xpop"><i>📄</i>صدّر التظليلات</button>
      <button type="button" data-rd="pimg"><i>🖼</i>الصفحة صورة</button>
    </div>
    <div class="rd-penbar" id="rdPenBar" hidden></div>
    <button type="button" class="rd-erfab" id="rdErFab" hidden aria-pressed="false" aria-label="امسح مرة بالقلم">🧽</button>
    <button type="button" class="rd-erfab rd-hlfab" id="rdHlFab" hidden data-rd="mode" data-v="erase" aria-pressed="false" aria-label="امسح التظليل"><span>🧽</span><small>تظليل</small></button>
    <div class="rd-bubble" id="rdBubble" hidden></div>
    <div class="rd-gbar" id="rdGBar" hidden></div>
    <div class="rd-during" id="rdDuring" hidden></div>
    <div class="rd-pgtag" id="rdPgTag" aria-live="polite"></div>
    <div class="rd-fbar" id="rdFBar"><button type="button" class="wr-tm rd-fonly" data-rd="rem">🔔 تذكير</button><button type="button" class="wr-tm rd-fonly" data-rd="idea">✍️ فكرة كتابية</button><button type="button" class="wr-tm" id="rdTmBtn" data-rd="tmpop" aria-label="مؤقت التركيز">⏱ مؤقت</button><button type="button" class="wr-tm rd-fonly" data-rd="focusx" aria-label="اخرج من التركيز">✕</button></div>
    <button type="button" class="rd-ffab" id="rdFFab" data-rd="fpanel" aria-expanded="false" aria-label="أدوات التركيز"><b>☰</b><small id="rdFTm" hidden></small></button>
    <div class="rd-fpanel" id="rdFPanel" hidden>${rdToolBtns('', true)}<button type="button" data-rd="gather" aria-pressed="false"><i>📎</i>اجمع</button><button type="button" data-rd="bmpop"><i>🔖</i>إشارات</button><button type="button" data-rd="tmpop"><i>⏱</i>مؤقت<small id="rdFTm2"></small></button><button type="button" data-rd="rem"><i>🔔</i>تذكير</button><button type="button" data-rd="idea"><i>✍️</i>فكرة كتابية</button><button type="button" data-rd="focusx"><i>✕</i>اخرج</button></div>
    <div class="wr-tmpop rd-tmpop" id="rdTmPop" hidden></div>
      </div>
      <aside class="rd-panel" id="rdPanel"></aside>
    </div>
    <section class="rd-ask" id="rdAsk" hidden aria-label="اسأل"></section>
    <div class="rd-pop" id="rdPop" hidden></div>
    <div class="rd-pim" id="rdPim" hidden></div>
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="rdGrain" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.35"/><feComposite in="SourceGraphic" operator="in"/></filter></svg>
    <div class="rd-msg" id="rdMsg" role="status" hidden></div>
  </div>`;
  document.body.append(d);
  const sc = d.querySelector('#rdScroll');
  sc.addEventListener('scroll', () => { rdBubbleHide(); if (rdState && !rdState.scT) rdState.scT = setTimeout(() => { if (rdState) { rdState.scT = 0; rdCurrent(); } }, 150); }, { passive: true });
  sc.addEventListener('pointerdown', rdDown);
  sc.addEventListener('pointermove', rdMove);
  sc.addEventListener('pointerup', rdUp);
  sc.addEventListener('pointercancel', rdCancel);
  // two fingers apart or together: the pages grow or shrink (one finger still scrolls as the browser does)
  sc.addEventListener('touchstart', rdPinchStart, { passive: true });
  sc.addEventListener('touchmove', rdPinchMove, { passive: true }); // (passive: one finger scrolls without waiting for the page)
  sc.addEventListener('touchend', rdPinchEnd);
  // once a held finger highlights, its moves no longer scroll the page; and a long press opens no menu of the phone's
  // (v311) and two fingers zooming do not scroll it either, until both leave: the browser scrolling under them took the gesture,
  // sent their moves late (the pages jumped), and the finger left last carried the page away after the zoom
  sc.addEventListener('touchmove', (e) => { if (rdState && (rdState.stroke || rdState.ink || rdInkRecent() || rdState.pinch || rdState.pinchTail) && e.cancelable) e.preventDefault(); }, { passive: false });
  const tailOff = (e) => { if (rdState && e.touches.length < (e.type === 'touchstart' ? 2 : 1)) rdState.pinchTail = false; }; // (a lost end: a new single touch frees it)
  sc.addEventListener('touchstart', tailOff, { passive: true }); sc.addEventListener('touchend', tailOff); sc.addEventListener('touchcancel', tailOff);
  // the pen touches: the page does not move under it (its touch is a stylus; the finger still scrolls)
  sc.addEventListener('touchstart', (e) => { if (rdState && rdPenOn() && [...e.changedTouches].some((t) => t.touchType === 'stylus') && e.cancelable) e.preventDefault(); }, { passive: false });
  sc.addEventListener('contextmenu', (e) => e.preventDefault());
  sc.addEventListener('touchcancel', rdPinchEnd);
  d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.id === 'rdBoxIn') { e.preventDefault(); rdBoxAdd(); } });
  d.addEventListener('input', (e) => { if (e.target && e.target.id === 'rdBoxIn') rdBoxFit(); });
  d.addEventListener('close', () => { if (rdState) rdClose(true); });
  d.addEventListener('cancel', (e) => { if (rdPopsClose()) e.preventDefault(); });
  return d;
}

async function rdOpen(id, at) {
  const b = getBook(id);
  if (!b) return;
  let f = null;
  try { f = await RdFiles.get(id); } catch {}
  if (!f) { toast('أضف ملف الكتاب من صفحته أولاً.'); return; }
  b.rdSeen = Date.now(); save(); // (v290) «آخر ما فتحت» in «المكتبة»
  const d = rdDialog();
  rdState = { id, doc: null, n: 0, ratio: 1.414, sizes: {}, mode: 'hl', color: rdKeep('mahami-rdcolor') || 'y', cur: Number(at) || b.rdAt || 1, done: new Map(), stroke: null, ptrs: new Map(), sel: '', W: 0, view: rdViewOf(id), z: 1, panel: innerWidth >= 700 && rdKeep('mahami-rdpanel') !== '0' };
  if (!RD_COLORS.some(([k]) => k === rdState.color)) rdState.color = 'y';
  { const v = rdState.view; if (v && v.z >= RD_ZMIN && v.z <= RD_ZMAX) rdState.z = v.z; if (v && Number(at) && Number(at) !== v.p) v.p = 0; } // opened at another page: the size and the left-right place only
  $('rdTitle').textContent = b.title;
  $('rdPages').innerHTML = '<p class="rd-wait"><span class="spin"></span> يُفتح الكتاب…</p>';
  $('rdPanel').innerHTML = '';
  rdModeShow();
  rdThemeSet(rdKeep('mahami-rdtheme') || 'w');
  rdWarmSet(rdKeep('mahami-rdwarm') || '0');
  rdDimSet(rdKeep('mahami-rddim') || '0');
  d.classList.remove('rd-focus', 'rd-ask-on');
  $('rdAsk').hidden = true; $('rdTmPop').hidden = true;
  rdMenu(false); rdFPanel(false); rdPenBar(false);
  for (const btn of document.querySelectorAll('#rdView [data-rd="ask"]')) btn.setAttribute('aria-pressed', 'false');
  if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  backBub(); // (v294) the other bubbles, inside the reader
  try {
    const lib = await rdLib();
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const doc = await lib.getDocument({ data, cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: './vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
    if (!rdState || rdState.id !== id) { doc.destroy(); return; }
    rdState.doc = doc;
    rdState.n = doc.numPages;
    const p1 = await doc.getPage(1);
    const vp = p1.getViewport({ scale: 1 });
    rdState.ratio = vp.height / vp.width;
    if (rdState.cur > rdState.n) rdState.cur = 1;
    rdBuild();
    if (typeof Sync !== 'undefined' && Sync.connected()) rdSync(true);
    // once on this device: how to highlight now that one finger scrolls (v228)
    if (!rdKeep('mahami-rdhold')) { rdKeep('mahami-rdhold', '1'); rdMsg('للتظليل: اضغط على الكلمة لحظة ثم اسحب. وللتمرير: اسحب كالمعتاد.', true); }
    { const s = rdSess(); if (s && s.wait) rdSess(null); if (s && s.id === id && s.end) setTimeout(() => { if (rdState && rdState.id === id) rdPostPop(); }, 400); } // (v236) a session ended while away
    rdDuringShow();
    wrTmShow();
    if (!rdPopReq()) dailyPop($('rdView'), 'read', (v) => rdTm(v)); // (v323) «جلسة اليوم»
  } catch (e) {
    if (!rdState || rdState.id !== id) return;
    $('rdPages').innerHTML = `<p class="rd-wait rd-err">تعذّر فتح الملف${e && e.name === 'PasswordException' ? ': الملف مقفل بكلمة سر' : ''}. ${e && /import|fetch|module/i.test(String(e.message || e)) ? 'افتح التطبيق مرة وأنت متصل بالإنترنت ليحفظ أداة القراءة.' : 'تأكد أنه ملف PDF سليم.'}</p>`;
  }
}

function rdClose(fromDialog) {
  if (!rdState) return;
  const st = rdState;
  rdTxDone();
  rdViewKeep(); rdSaveAt(true);
  rdProgress();
  rdMenu(false); rdPenBar(false); rdErFab(true);
  if ($('rdDuring')) $('rdDuring').hidden = true;
  if (st.focus) rdFocus(false);
  if (st.io) st.io.disconnect();
  if (st.ro) st.ro.disconnect();
  clearTimeout(st.atT);
  for (const [, x] of st.done) if (x.task) try { x.task.cancel(); } catch {}
  if (st.doc) st.doc.destroy().catch(() => {});
  rdState = null;
  dailyPopOff();
  bubSet({ k: 'rd', id: st.id }); // (v292) the bubble that opens it again
  $('rdPages').innerHTML = '';
  rdLoupeOff();
  rdBubbleHide();
  rdPopHide(true);
  rdPimClose();
  const d = $('rdView');
  if (!fromDialog && d && d.open) d.close();
  if (typeof applyTheme === 'function') applyTheme();
  rdStatusBar(false);
  render();
}
function rdPopsClose() {
  if ($('rdPim') && !$('rdPim').hidden) { rdPimClose(); return true; }
  if (rdState && rdState.txSel) { rdTxDone(); return true; }
  if ($('rdTools') && !$('rdTools').hidden) { rdMenu(false); return true; }
  if ($('rdFPanel') && !$('rdFPanel').hidden) { rdFPanel(false); return true; }
  if ($('rdPenBar') && !$('rdPenBar').hidden) { rdPenBar(false); return true; }
  if ($('rdTmPop') && !$('rdTmPop').hidden) { $('rdTmPop').hidden = true; return true; }
  if (rdPopReq()) { rdMsg('أكمل النافذة بأحد أزرارها أولاً.'); return true; }
  if ($('rdPop') && !$('rdPop').hidden) { rdPopHide(); rdBubbleHide(); return true; }
  if ($('rdBubble') && !$('rdBubble').hidden) { rdBubbleHide(); return true; }
  if (rdState && $('rdView').classList.contains('rd-panel-on') && innerWidth < 700) { rdPanelToggle(); return true; }
  if (rdState && rdState.focus) { rdFocus(false); return true; }
  if ($('rdAsk') && !$('rdAsk').hidden) { rdAskToggle(false); return true; }
  return false;
}

// the pages: one under another (as in Samsung Notes), each drawn when it comes near the screen
function rdBuild() {
  const st = rdState;
  const box = $('rdPages');
  box.innerHTML = Array.from({ length: st.n }, (_, i) => `<div class="rd-pg" data-p="${i + 1}"><canvas></canvas><div class="rd-hls"></div><svg class="rd-ink" aria-hidden="true"></svg><div class="rd-txs"></div><span class="rd-pn">${i + 1}</span><i class="rd-bmk" hidden aria-hidden="true">🔖</i></div>`).join('');
  rdSizes();
  st.io = new IntersectionObserver((list) => { for (const en of list) if (en.isIntersecting) rdDraw(Number(en.target.dataset.p)); }, { root: $('rdScroll'), rootMargin: '120% 0px' });
  for (const pg of box.children) st.io.observe(pg);
  st.ro = new ResizeObserver(() => { if (rdState && Math.abs($('rdScroll').clientWidth - rdState.SW) > 2) { const cur = rdState.cur; rdSizes(); rdRedrawAll(); rdGo(cur); } });
  st.ro.observe($('rdScroll'));
  for (let p = 1; p <= st.n; p++) { rdPaintHl(p); rdPaintInk(p); }
  rdBmPaint(); rdTxPaint();
  rdPanelShow();
  rdGo(st.cur);
  const v = st.view; st.view = null;
  if (v) { // (v307) as he left it: the page's place left and right, and his place within the page
    const sc = $('rdScroll'), pg = rdPg(st.cur);
    if (Number.isFinite(v.x)) sc.scrollLeft = v.x * st.W;
    if (pg && v.p === st.cur && Number.isFinite(v.y)) sc.scrollTop = pg.offsetTop + v.y * pg.offsetHeight;
  }
}
function rdSizes() {
  const st = rdState;
  st.SW = $('rdScroll').clientWidth;
  st.W = Math.round(Math.max(200, Math.min(st.SW - 16, 980)) * (st.z || 1));
  $('rdPages').style.setProperty('--pw', `${st.W}px`); // (v260) the text boxes' letters grow with the page
  for (const pg of $('rdPages').children) {
    const r = st.sizes[pg.dataset.p] || st.ratio;
    pg.style.width = `${st.W}px`; pg.style.height = `${Math.round(st.W * r)}px`;
  }
}
function rdRedrawAll() {
  const st = rdState;
  for (const [p, x] of st.done) { if (x.task) try { x.task.cancel(); } catch {} const c = rdPg(p) && rdPg(p).querySelector('canvas'); if (c) { c.width = 0; c.height = 0; } }
  st.done.clear();
  for (const pg of $('rdPages').children) { st.io.unobserve(pg); st.io.observe(pg); }
}
const rdPg = (p) => $('rdPages') && $('rdPages').children[p - 1];

// zoom with two fingers: while they move only a picture of the pages is scaled (light, so it follows the fingers);
// when they leave, the pages take the new size, the point under the fingers stays under them, and the pages near the screen are drawn again
const RD_ZMIN = 0.5, RD_ZMAX = 3;
const rdTouchMid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
const rdTouchGap = (t) => Math.max(1, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY));
function rdPinchStart(e) {
  const st = rdState;
  if (!st || !st.doc || e.touches.length !== 2 || st.pinch || st.ink || rdInkRecent()) return;
  if (st.stroke) { if (st.stroke.lives) rdLiveOff(st.stroke); st.stroke = null; }
  rdBubbleHide(true);
  const sc = $('rdScroll'), box = $('rdPages');
  const [mx, my] = rdTouchMid(e.touches);
  // the point under the fingers: on which page, and where on it
  let pg = null;
  for (const el of box.children) { const r = el.getBoundingClientRect(); if (r.bottom >= my) { pg = el; break; } }
  pg = pg || box.lastElementChild;
  const r = pg.getBoundingClientRect();
  const br = box.getBoundingClientRect();
  st.pinchTail = true;
  st.pinch = {
    d0: rdTouchGap(e.touches), z0: st.z || 1, k: 1,
    p: Number(pg.dataset.p), fx: (mx - r.left) / r.width, fy: (my - r.top) / r.height,
    ox: mx - br.left, oy: my - br.top, // the point within the pages, unscaled
    mx, my, bx: br.left, by: br.top, sl: sc.scrollLeft, stp: sc.scrollTop,
  };
  box.style.transformOrigin = `${st.pinch.ox}px ${st.pinch.oy}px`;
  box.style.willChange = 'transform';
}
function rdPinchMove(e) {
  const st = rdState, z = st && st.pinch;
  if (!z || e.touches.length < 2) return;
  const [mx, my] = rdTouchMid(e.touches);
  z.k = Math.max(RD_ZMIN / z.z0, Math.min(RD_ZMAX / z.z0, rdTouchGap(e.touches) / z.d0));
  z.mx = mx; z.my = my;
  if (!z.raf) z.raf = requestAnimationFrame(() => {
    z.raf = 0;
    if (rdState !== st || st.pinch !== z) return;
    const sc = $('rdScroll');
    // where the origin is now on the screen (the browser may scroll under two fingers), and the fingers' middle from it
    const tx = z.mx - (z.bx - (sc.scrollLeft - z.sl) + z.ox), ty = z.my - (z.by - (sc.scrollTop - z.stp) + z.oy);
    $('rdPages').style.transform = `translate(${tx}px, ${ty}px) scale(${z.k})`;
  });
}
function rdPinchEnd(e) {
  const st = rdState, z = st && st.pinch;
  if (!z || e.touches.length >= 2) return;
  st.pinch = null;
  if (z.raf) cancelAnimationFrame(z.raf);
  const sc = $('rdScroll'), box = $('rdPages');
  box.style.transform = ''; box.style.transformOrigin = ''; box.style.willChange = '';
  let nz = z.z0 * z.k;
  if (Math.abs(nz - 1) < 0.08) nz = 1; // close to the page's width: exactly it
  nz = Math.max(RD_ZMIN, Math.min(RD_ZMAX, nz));
  if (Math.abs(nz - z.z0) < 0.01) return;
  st.z = nz;
  rdSizes();
  const pg = rdPg(z.p);
  if (pg) {
    const br = box.getBoundingClientRect(), r = pg.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    const px = r.left - br.left + z.fx * r.width, py = r.top - br.top + z.fy * r.height; // the point within the pages now
    sc.scrollLeft = px - (z.mx - sr.left);
    sc.scrollTop = py - (z.my - sr.top);
  }
  rdReZoom();
  rdCurrent();
}
// after a zoom: the pages near the screen keep their old picture until the new one is drawn; the others let it go
function rdReZoom() {
  const st = rdState;
  for (const [p, x] of st.done) {
    if (x.task) try { x.task.cancel(); } catch {}
    if (Math.abs(p - st.cur) > 2) { const c = rdPg(p) && rdPg(p).querySelector('canvas'); if (c) { c.width = 0; c.height = 0; } }
  }
  st.done.clear();
  for (const pg of $('rdPages').children) { st.io.unobserve(pg); st.io.observe(pg); }
}
function rdGo(p) {
  const pg = rdPg(p);
  if (!pg) return;
  $('rdScroll').scrollTop = pg.offsetTop - 8;
  rdState.cur = p;
  rdHeadShow(); rdPanelShow();
}
async function rdDraw(p) {
  const st = rdState;
  if (!st || !st.doc || st.done.has(p)) return;
  const rec = { task: null, w: 0 };
  st.done.set(p, rec);
  // only the pages around the screen keep their picture (a book of hundreds of pages would fill the memory)
  // (measured from the page being drawn, which is near the screen: the current page lags behind a fast scroll)
  const keep = (st.z || 1) > 1.5 ? 5 : 9; // bigger pictures when zoomed in: fewer of them
  if (st.done.size > keep) for (const q of [...st.done.keys()].sort((a, c) => Math.abs(c - p) - Math.abs(a - p))) {
    if (st.done.size <= keep) break;
    if (Math.abs(q - p) <= 3) continue;
    const x = st.done.get(q); if (x.task) try { x.task.cancel(); } catch {}
    const el = rdPg(q), c = el && el.querySelector('canvas'); if (c) { c.width = 0; c.height = 0; }
    st.done.delete(q);
    if (el && st.io) { st.io.unobserve(el); st.io.observe(el); } // still near the screen: it is drawn again
  }
  try {
    const page = await st.doc.getPage(p);
    if (rdState !== st || !st.done.has(p)) return;
    const vp1 = page.getViewport({ scale: 1 });
    const r = vp1.height / vp1.width;
    const pg = rdPg(p);
    if (Math.abs(r - (st.sizes[p] || st.ratio)) > 0.002) { st.sizes[p] = r; pg.style.height = `${Math.round(st.W * r)}px`; rdPaintInk(p); }
    let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    dpr = Math.min(dpr, 4096 / st.W, Math.sqrt(8e6 / (st.W * st.W * r))); // a zoomed page stays within the phone's memory
    const vp = page.getViewport({ scale: (st.W * dpr) / vp1.width });
    const cv = pg.querySelector('canvas');
    const tmp = document.createElement('canvas');
    tmp.width = Math.floor(vp.width); tmp.height = Math.floor(vp.height);
    rec.task = page.render({ canvasContext: tmp.getContext('2d', { willReadFrequently: true }), viewport: vp });
    await rec.task.promise;
    rec.task = null;
    if (rdState !== st || !st.done.has(p)) return;
    cv.width = tmp.width; cv.height = tmp.height;
    cv.getContext('2d', { willReadFrequently: true }).drawImage(tmp, 0, 0);
    rec.w = cv.width;
  } catch (e) {
    if (st.done.get(p) === rec) st.done.delete(p);
  }
}
// the page on the screen: where he stopped (kept with the book), the page number above, its benefits beside
function rdCurrent() {
  const st = rdState;
  if (!st || !st.n) return;
  const sc = $('rdScroll'), mid = sc.scrollTop + sc.clientHeight * 0.35;
  let p = st.cur;
  for (const pg of $('rdPages').children) { if (pg.offsetTop <= mid) p = Number(pg.dataset.p); else break; }
  if (p !== st.cur) { st.cur = p; rdHeadShow(); rdPanelShow(); rdBoxPage(); }
  rdSaveAt();
  rdViewKeep();
}
function rdSaveAt(now) {
  const st = rdState;
  if (!st || !st.n) return;
  clearTimeout(st.atT);
  const go = () => { const b = getBook(st.id); if (b && b.rdAt !== st.cur) { b.rdAt = st.cur; save(); } };
  if (now) go(); else st.atT = setTimeout(go, 900);
}
function rdHeadShow() {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const bp = rdBookPage(b, st.cur);
  $('rdPgBtn').innerHTML = `${bp ? `ص ${bp}` : `صفحة ${st.cur}`}<small> من ${st.n}${b.rdOff ? ' في الملف' : ''}</small>`;
  // the app's own page count, in both modes (his words: «لا أريد أن أكتفي بأرقام الصفحات في نفس الملف»)
  $('rdPgTag').textContent = `${st.cur} من ${st.n}`;
  const n = rdPageBens(b, st.cur).length;
  $('rdBenBtn').textContent = `💡 ${n || 'صفر'}`;
  $('rdBmBtn').classList.toggle('on', b.bm.some((x) => x.ps.includes(st.cur)));
  rdAskNoteShow();
}

// ---------- the tools ----------
function rdModeShow() {
  const st = rdState;
  for (const btn of document.querySelectorAll('#rdView [data-rd="mode"]')) btn.setAttribute('aria-pressed', String(btn.dataset.v === st.mode));
  for (const u of document.querySelectorAll('#rdView u[data-rd="color"]')) u.classList.toggle('on', u.dataset.v === st.color);
  $('rdView').dataset.mode = st.mode;
}
function rdAction(a, el, e) {
  const st = rdState;
  if (rdPopReq() && a !== 'presave' && a !== 'postsave' && a !== 'prenot' && !(el && el.closest && el.closest('#rdPop'))) { rdMsg('أكمل النافذة بأحد أزرارها أولاً.'); return; }
  if (a === 'close') { rdClose(); return; }
  if (a === 'menu') { rdMenu(); return; }
  if (a === 'fpanel') { rdFPanel(); return; }
  if (a === 'sync') { rdTxDone(); rdSync(); return; }
  if (a === 'pen') { rdPenSet(el.dataset.k, el.dataset.v); return; }
  if (a === 'color') { e.stopPropagation(); st.color = el.dataset.v; rdKeep('mahami-rdcolor', st.color); st.mode = 'hl'; rdModeShow(); return; }
  if (a === 'mode') { const v = el.dataset.v; st.mode = (v === 'erase' || v === 'tx') && st.mode !== v ? v : 'hl'; rdBubbleHide(); rdTxDone(); rdModeShow(); if (st.mode === 'tx') rdMsg('اضغط في الصفحة حيث تريد النص.'); return; }
  if (a === 'txsel') { if (st.txEd !== el.dataset.v) rdTxSel(el.dataset.v); return; }
  if (a === 'txf') { rdTxSet('f', el.dataset.v); return; }
  if (a === 'txmore') { st.txMore = !st.txMore; rdTxPanel(); return; }
  if (a === 'txc') { rdTxSet('c', el.dataset.v); return; }
  if (a === 'txs') { const x = rdTxOf(st.txSel); if (x) rdTxSet('s', Math.round(Math.min(120, Math.max(10, x.s * (el.dataset.v === '+' ? 1.15 : 1 / 1.15))))); return; }
  if (a === 'txed') { rdTxEdit(st.txSel); return; }
  if (a === 'txok') { rdTxDone(); return; }
  if (a === 'txdel') { rdTxDel(el); return; } // rdBubbleHide takes the frame off the chosen highlight too
  if (a === 'panel') { rdPanelToggle(); return; }
  if (a === 'pgpop') { rdPgPop(); return; }
  if (a === 'sumpop') { rdBubbleHide(); rdSumPop(); return; }
  if (a === 'sumgo') { rdSumMake(el); return; }
  if (a === 'sumshow') { rdPopHide(); rdClose(); libShelf.tab = 'sums'; libShelf.open = el.dataset.v; ui.tab = 'library'; render(); return; }
  if (a === 'pgset') { rdPgSet(); return; }
  if (a === 'bmpop') { rdBubbleHide(); $('rdTmPop').hidden = true; st.bmEd = ''; rdBmPop(); return; }
  if (a === 'bmadd') { rdBmAdd(); return; }
  if (a === 'bmgo') { const x = rdBook().bm.find((y) => y.id === el.dataset.v); if (x) { rdPopHide(); rdGo(x.p); rdPanelShow(); rdSaveAt(); } return; }
  if (a === 'bmed') { st.bmEd = st.bmEd === el.dataset.v ? '' : el.dataset.v; rdBmPop(); setTimeout(() => { const i = $('rdBmIn'); if (i) { i.focus(); i.select(); } }, 30); return; }
  if (a === 'bmdel') { rdBmDel(el); return; }
  if (a === 'bmp') { rdPopHide(); rdGo(Number(el.dataset.v)); rdPanelShow(); rdSaveAt(); return; }
  if (a === 'bmpg') { rdBmPage(el.dataset.v); return; }
  if (a === 'pimg') { rdPimOpen(); return; }
  if (a === 'pimx') { rdPimClose(); return; }
  if (a === 'pimpart') { if (st.pim) { st.pim.part = el.dataset.v === '1'; rdPimShow(); } return; }
  if (a === 'pimt') { if (st.pim) { st.pim[el.dataset.v] = !st.pim[el.dataset.v]; rdPimShow(); rdPimCompose(); } return; }
  if (a === 'pimout') { rdPimOut(el.dataset.v === 'share'); return; }
  if (a === 'xpop') { rdBubbleHide(); st.xc = st.xc || ''; rdXPop(); return; }
  if (a === 'xc') { st.xc = el.dataset.v; rdXPop(); return; }
  if (a === 'xgo') { rdXGo(el); return; }
  if (a === 'pggo') { rdPgGo(); return; }
  if (a === 'popx') { rdPopHide(); rdBubbleHide(); return; }
  if (a === 'gather') { rdGather(!st.gather); return; }
  if (a === 'gcopy') { rdGatherCopy(el); return; }
  if (a === 'gben') { rdGatherBen(el); return; }
  if (a === 'ben') { st.undo = null; rdToBenefit(st.sel, el); return; }
  if (a === 'copy') { rdCopy(st.sel, el); return; }
  if (a === 'gtg') { rdGatherTg(); return; }
  if (a === 'tg') { const t = st.tg; if (t) { if (t.on.has(el.dataset.v)) t.on.delete(el.dataset.v); else t.on.add(el.dataset.v); rdTgPop(); } return; }
  if (a === 'tgadd') { rdTgAdd(); return; }
  if (a === 'tgsave') { rdTgSave(); return; }
  if (a === 'explain') { rdExplain(st.sel, 's', el); return; }
  if (a === 'chaton') { const h = rdHl(st.ex); if (h) { st.chat = true; $('rdChat').innerHTML = rdChatHTML(h); $('rdChatIn').focus(); } return; }
  if (a === 'chatgo') { rdChatSend(el); return; }
  if (a === 'exway') { rdExplain(st.ex, el.dataset.v, el); return; }
  if (a === 'excopy') { const h = rdHl(st.ex); const t = h && h.x[st.exWay]; if (t) navigator.clipboard.writeText(t).then(() => rdMsg('نُسخ الشرح'), () => rdMsg('تعذّر النسخ', true)); return; }
  if (a === 'exben') { st.undo = null; const h = rdHl(st.ex); if (h) { const t = h.x[st.exWay] || ''; rdPopHide(); rdToBenefit(h.id, null, t); } return; }
  if (a === 'del') { rdDelLast(st.sel); return; }
  if (a === 'recolor') { st.undo = null; const h = rdHl(st.sel); if (h) { h.c = el.dataset.v; rdPaintHl(h.p); save(); rdBubble(h.id); } return; }
  if (a === 'openben') { rdBubbleHide(); openLib('benefit', el.dataset.v); return; }
  if (a === 'msgx') { $('rdMsg').hidden = true; return; }
  if (a === 'ask') { rdAskToggle(); return; }
  if (a === 'askx') { rdAskToggle(false); return; }
  if (a === 'asktab') { st.ask.tab = el.dataset.v; rdAskShow(); return; }
  if (a === 'askgo') { rdAskSend(el); return; }
  if (a === 'askr') { rdAskRange(el.dataset.v, el); return; }
  if (a === 'askopen') { st.ask.open = el.dataset.v; rdAskShow(); return; }
  if (a === 'themes') { rdBubbleHide(); rdThemePop(); return; }
  if (a === 'rem') { rdBubbleHide(); $('rdTmPop').hidden = true; rdRemPop(); return; }
  if (a === 'boxadd') { rdBoxAdd(); return; }
  if (a === 'boxpt') { const i = Number(el.dataset.v); if (rdState.boxEd === i) delete rdState.boxEd; else rdState.boxEd = i; rdDuringShow(); setTimeout(() => { const x = $('rdBoxIn'); if (x) x.focus(); }, 30); return; }
  if (a === 'boxfold') { rdKeep('mahami-rdbox', rdKeep('mahami-rdbox') === '0' ? '1' : '0'); rdDuringShow(); return; }
  if (a === 'presave') { rdPreSave(); return; }
  if (a === 'prenot') { rdSess(null); rdPopHide(true); rdMsg('لم يبدأ المؤقت.'); return; }
  if (a === 'postsave') { rdPostSave(); return; }
  if (a === 'ext') { rdExtend(el.dataset.v); return; }
  if (a === 'idea') { rdBubbleHide(); $('rdTmPop').hidden = true; rdIdeaPop(); return; }
  if (a === 'ideasave') { if (rdIdeaSave()) rdPopHide(); return; }
  if (a === 'remsave') { if (remAddFrom($('rdPop').querySelector('.rem-ed'), $('rdPop').querySelector('[data-rem-form]'))) rdPopHide(); return; }
  if (a === 'theme') { rdKeep('mahami-rdtheme', el.dataset.v); rdThemeSet(el.dataset.v); rdPenTheme(el.dataset.v); rdThemePop(); return; }
  if (a === 'warm') { rdKeep('mahami-rdwarm', el.dataset.v); rdWarmSet(el.dataset.v); rdThemePop(); return; }
  if (a === 'dim') { rdKeep('mahami-rddim', el.dataset.v); rdDimSet(el.dataset.v); rdThemePop(); return; }
  if (a === 'focus') { rdFocus(true); return; }
  if (a === 'focusx') { rdFocus(false); return; }
  if (a === 'tmpop') { rdTmPop(); return; }
  if (a === 'tm') { rdTm(el.dataset.v); }
}
// a field left focused in a closed form keeps the dictation microphone floating above the page
// the timer's questions («قبل القراءة» and «بعد الجلسة») stay until one of their buttons (v237: back, the reader's
// buttons and a tap do not close them); the answers are optional (v300, his words «أتراجع الآن واجعله الإجابة اختيارية»)
function rdPopReq() { const pop = $('rdPop'); return !!(pop && !pop.hidden && pop.dataset.req); }
function rdPopHide(force) {
  const pop = $('rdPop');
  if (!pop) return;
  if (pop.dataset.req && !force && !pop.hidden) return;
  delete pop.dataset.req;
  if (pop.contains(document.activeElement)) document.activeElement.blur();
  pop.hidden = true;
  const st = rdState; // (v266) the gather bar, set aside while its topics were chosen, comes back
  if (st && st.tg && st.tg.ids.length > 1) st.tg = null;
  if (st && st.gather && $('rdGBar') && $('rdGBar').hidden) rdGatherBar();
}
function rdMsg(text, stay) {
  const m = $('rdMsg');
  if (!m) return;
  m.innerHTML = `<span>${esc(text)}</span>${stay ? '<button type="button" class="ghost" data-rd="msgx">حسناً</button>' : ''}`;
  m.hidden = false;
  clearTimeout(rdMsg.t);
  if (!stay) rdMsg.t = setTimeout(() => { m.hidden = true; }, 2800);
}

// the page numbering: the file's pages often start before the book's first page
function rdPgPop() {
  const st = rdState, b = rdBook();
  const bp = rdBookPage(b, st.cur);
  const pop = $('rdPop');
  pop.className = 'rd-pop';
  pop.innerHTML = `<label class="field"><span>اذهب إلى صفحة الكتاب</span><span class="rd-inrow"><input type="number" id="rdGoIn" inputmode="numeric" min="1" placeholder="مثال: ${bp || 24}"><button type="button" class="primary" data-rd="pggo">اذهب</button></span></label>
    <label class="field"><span>رقم هذه الصفحة في الكتاب المطبوع</span><span class="rd-inrow"><input type="number" id="rdSetIn" inputmode="numeric" min="1" value="${bp || ''}"><button type="button" class="ghost" data-rd="pgset">احفظ</button></span></label>
    <p class="note-text explain">إن كانت صفحات الملف تبدأ قبل الكتاب (غلاف ومقدمة)، فاكتب رقم الصفحة المطبوع عليها مرة واحدة، فتصير أرقام الفوائد أرقام الكتاب.</p>
    <button type="button" class="ghost" data-rd="popx">إغلاق</button>`;
  pop.hidden = false;
}
function rdPgSet() {
  const st = rdState, b = rdBook();
  const n = parseInt(num($('rdSetIn').value), 10);
  if (!(n > 0)) { rdMsg('اكتب رقم الصفحة.'); return; }
  b.rdOff = st.cur - n;
  save();
  rdPopHide();
  rdHeadShow(); rdPanelShow();
  rdMsg(`صارت هذه الصفحة ص ${n}`);
}
function rdPgGo() {
  const st = rdState, b = rdBook();
  const n = parseInt(num($('rdGoIn').value), 10);
  const p = n + ((b && b.rdOff) || 0);
  if (!(n > 0) || p < 1 || p > st.n) { rdMsg('هذه الصفحة ليست في الملف.'); return; }
  rdPopHide();
  rdGo(p); rdPanelShow(); rdSaveAt();
}

// ---------- «🔖 إشارات» (v259, his choice «هـ٢»): a page he marks with a name, a list that takes him back to it ----------
function rdBmPaint() {
  const b = rdBook(), st = rdState;
  if (!b || !st) return;
  const on = new Set(b.bm.flatMap((x) => x.ps));
  for (const pg of $('rdPages').children) { const i = pg.querySelector('.rd-bmk'); if (i) i.hidden = !on.has(Number(pg.dataset.p)); }
  if ($('rdBmBtn')) $('rdBmBtn').classList.toggle('on', on.has(st.cur));
}
function rdBmPop() {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const list = b.bm.slice().sort((x, y) => x.p - y.p || x.at - y.at);
  const ed = st.bmEd ? b.bm.find((x) => x.id === st.bmEd) : null;
  if (st.bmEd && !ed) st.bmEd = '';
  const pop = $('rdPop');
  pop.className = 'rd-pop rd-bmpop';
  pop.innerHTML = `<b class="rd-pop-h">🔖 إشاراتك</b>
    <label class="field"><span>${ed ? `اسم الإشارة في ${esc(rdPageLabel(b, ed.p))}` : `ضع إشارة على هذه الصفحة (${esc(rdPageLabel(b, st.cur))})`}</span><span class="rd-inrow"><input type="text" id="rdBmIn" maxlength="80" placeholder="مثال: تعريف الإيمان" value="${ed ? esc(ed.n) : ''}"><button type="button" class="primary" data-rd="bmadd">${ed ? 'احفظ الاسم' : 'ضع إشارة'}</button></span></label>
    ${list.length ? `<div class="rd-bmlist">${list.map((x) => { const here = x.ps.includes(st.cur); return `<div class="rd-bmrow${x.id === st.bmEd ? ' ed' : ''}${here ? ' here' : ''}"><div class="rd-bmtop"><button type="button" class="rd-bmgo" data-rd="bmgo" data-v="${x.id}"><b>${esc(x.n || 'بلا اسم')}</b><small>${rdBmCount(x)}</small></button><button type="button" class="ghost" data-rd="bmed" data-v="${x.id}" aria-label="عدّل اسمها">✎</button><button type="button" class="ghost" data-rd="bmdel" data-v="${x.id}" aria-label="احذفها">✕</button></div>
      <div class="rd-bmpgs">${x.ps.map((p) => `<button type="button" class="rd-bmpg${p === st.cur ? ' on' : ''}" data-rd="bmp" data-v="${p}">${esc(rdPageLabel(b, p))}</button>`).join('')}</div>
      <div class="rd-bmacts">${here ? (x.ps.length > 1 ? `<button type="button" class="ghost" data-rd="bmpg" data-v="${x.id}">− أزل هذه الصفحة منها</button>` : '') : `<button type="button" class="ghost" data-rd="bmpg" data-v="${x.id}">＋ أضف هذه الصفحة (${esc(rdPageLabel(b, st.cur))})</button>`}<button type="button" class="ghost" data-rd="bmcopy" data-v="${x.id}">📋 انسخ الصفحات</button><button type="button" class="ghost" data-rd="bmsend" data-v="${x.id}">📤 أرسلها مع صفحاتها</button></div></div>`; }).join('')}</div>` : '<p class="note-text">لا إشارات في هذا الكتاب بعد.</p>'}
    <button type="button" class="ghost" data-rd="popx">إغلاق</button>`;
  pop.hidden = false;
}
function rdBmAdd() {
  const st = rdState, b = rdBook(), inp = $('rdBmIn');
  if (!st || !b || !inp) return;
  const n = inp.value.trim();
  if (!n) { rdMsg('اكتب اسماً للإشارة.'); inp.focus(); return; }
  const ed = st.bmEd ? b.bm.find((x) => x.id === st.bmEd) : null;
  if (ed) { ed.n = n.slice(0, 80); st.bmEd = ''; rdMsg('عُدّل اسمها'); }
  else { b.bm.push(normalizeBm({ id: uid(), p: st.cur, n })); rdMsg(`وُضعت إشارة «${n}» على ${rdPageLabel(b, st.cur)}`); }
  save();
  rdBmPaint();
  rdBmPop();
}
// the page open now goes into the bookmark, or out of it (never its last page: «✕» deletes the bookmark)
function rdBmPage(id) {
  const st = rdState, b = rdBook(), x = b && b.bm.find((y) => y.id === id);
  if (!st || !x) return;
  if (x.ps.includes(st.cur)) {
    if (x.ps.length < 2) return;
    Object.assign(x, normalizeBm({ ...x, ps: x.ps.filter((p) => p !== st.cur), p: 0 }));
    rdMsg(`أُزيلت ${rdPageLabel(b, st.cur)} من «${x.n}»`);
  } else {
    Object.assign(x, normalizeBm({ ...x, ps: [...x.ps, st.cur] }));
    rdMsg(`أُضيفت ${rdPageLabel(b, st.cur)} إلى «${x.n}»`);
  }
  save(); rdBmPaint(); rdBmPop();
}
const rdBmCount = (x) => plural(x.ps.length, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة');
// (v357) the text he pastes to Claude with the book: his words «نسخ لهذه الـ10 صفحات أو لأرقام الصفحات… وأقول استخرج لي ما هو في هذا الباب»
// and «زر… أرسل لك الكتاب زائد هذه الإشارة بأرقام الصفحات». The file's page numbers always, the printed ones too when known.
function rdBmText(b, x, sent) {
  const d = (a) => digitsOut(a.join('، '));
  const printed = b.rdOff ? x.ps.map((p) => rdBookPage(b, p)).filter(Boolean) : [];
  return [`الكتاب: ${b.title}`, `الإشارة: ${x.n || 'بلا اسم'}`,
    `أرقام الصفحات في ملف PDF: ${d(x.ps)}`,
    printed.length ? `وأرقامها المطبوعة في الكتاب: ${d(printed)}` : '',
    sent ? 'الملف المرفق فيه هذه الصفحات وحدها بترتيبها.' : '',
    'استخرج لي ما في هذه الصفحات.'].filter(Boolean).join('\n');
}
function rdBmCopy(b, x) {
  (navigator.clipboard ? navigator.clipboard.writeText(rdBmText(b, x)) : Promise.reject()).then(() => toast(`نُسخت صفحات «${x.n}»`), () => toast('تعذّر النسخ'));
}
// the bookmark's pages drawn into a small PDF (a whole book is too big to send), the text copied at the press and sent with it
let rdBmBusy = false;
async function rdBmSend(b, x, el) {
  if (rdBmBusy) return;
  const text = rdBmText(b, x, true);
  if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {}); // now, while the press counts
  let rec = null;
  try { rec = await RdFiles.get(b.id); } catch {}
  if (!rec) { toast('ملف هذا الكتاب ليس في هذا الجهاز. نُسخت الصفحات وحدها.'); return; }
  rdBmBusy = true;
  const was = el.textContent;
  el.disabled = true;
  try {
    const lib = await rdLib();
    const doc = await lib.getDocument({ data: new Uint8Array(await rec.blob.arrayBuffer()), cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: './vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
    const ps = x.ps.filter((p) => p <= doc.numPages).slice(0, 80), pages = [];
    for (let i = 0; i < ps.length; i++) {
      el.textContent = `يُجهَّز ${digitsOut(i + 1)} من ${digitsOut(ps.length)}…`;
      const pg = await doc.getPage(ps[i]), vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 1240 / vp0.width });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: cx, viewport: vp }).promise;
      const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.8));
      pages.push({ w: cv.width, h: cv.height, bytes: new Uint8Array(await blob.arrayBuffer()) });
    }
    doc.destroy();
    if (!pages.length) throw new Error('no pages');
    const blob = bcPdf(pages), name = `mahami-bookmark-${today()}.pdf`, file = new File([blob], name, { type: 'application/pdf' });
    el.textContent = was; el.disabled = false; rdBmBusy = false;
    toast('نُسخ نص الإشارة: الصقه مع الملف في Claude');
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: x.n, text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    downloadBlob(blob, name);
    toast('حُفظ ملف الصفحات في التنزيلات، ونُسخ نص الإشارة: أرسلهما معاً');
  } catch {
    toast('تعذّر تجهيز ملف الصفحات. نُسخ نص الإشارة وحده.');
  }
  if (el.isConnected) { el.textContent = was; el.disabled = false; }
  rdBmBusy = false;
}
let rdBmArmed = { id: '', at: 0 };
function rdBmDel(el) {
  const st = rdState, b = rdBook(), id = el.dataset.v;
  if (!b) return;
  if (rdBmArmed.id !== id || Date.now() - rdBmArmed.at > 3000) {
    rdBmArmed = { id, at: Date.now() };
    el.textContent = 'متأكد؟'; el.classList.add('armed');
    setTimeout(() => { if (el.isConnected && rdBmArmed.id === id) { el.textContent = '✕'; el.classList.remove('armed'); } }, 3000);
    return;
  }
  rdBmArmed = { id: '', at: 0 };
  b.bm = b.bm.filter((x) => x.id !== id);
  if (st.bmEd === id) st.bmEd = '';
  save();
  rdBmPaint();
  rdBmPop();
  rdMsg('حُذفت الإشارة');
}

// ---------- «📄 صدّر التظليلات» (v259, his choice «و٢»): a Word file of the book's highlights in the order of its pages ----------
const rdTop = (h) => Math.min(...h.r.map((r) => r[1]));
const rdXList = (b, c) => b.hl.filter((h) => !c || h.c === c).sort((x, y) => x.p - y.p || rdTop(x) - rdTop(y));
const rdXN = (n) => (n === 1 ? 'تظليل واحد' : `${n} تظليلات`);
function rdXPop(busy, err) {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const counts = RD_COLORS.map(([k, col, n]) => [k, col, n, b.hl.filter((h) => h.c === k).length]).filter((x) => x[3]);
  if (st.xc && !counts.some((x) => x[0] === st.xc)) st.xc = '';
  const list = rdXList(b, st.xc), unread = list.filter((h) => !h.t).length;
  const pop = $('rdPop');
  pop.className = 'rd-pop rd-xpop';
  pop.innerHTML = `<b class="rd-pop-h">📄 صدّر التظليلات في ملف وورد</b>
    ${b.hl.length ? `<div class="field"><span>الألوان</span><div class="rd-xcs"><button type="button" class="chip" aria-pressed="${!st.xc}" data-rd="xc" data-v="">الكل (${b.hl.length})</button>${counts.map(([k, col, n, c]) => `<button type="button" class="chip" aria-pressed="${st.xc === k}" data-rd="xc" data-v="${k}"><u style="background:${col}"></u>${esc(n)} (${c})</button>`).join('')}</div></div>
    <p class="note-text">كل تظليل بنصه تحت رقم صفحته، ومعه شرحه وحوارك عنه إن كانا.</p>
    ${unread ? `<p class="note-text rd-xun">${rdXN(unread)} لم يقرأ الذكاء الاصطناعي ${unread === 1 ? 'نصه' : 'نصها'} بعد، ${AI.on() ? `${unread === 1 ? 'يُقرأ' : 'تُقرأ'} عند التصدير واحداً بعد واحد، وهذا من رصيد الذكاء الاصطناعي.` : 'ولن تدخل الملف حتى تضيف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».'}</p>` : ''}
    ${busy ? `<div class="rd-busy${err ? ' rd-err' : ''}">${err ? '' : '<span class="spin"></span>'}${esc(busy)}</div>` : ''}
    <span class="rd-inrow"><button type="button" class="primary" data-rd="xgo"${busy && !err ? ' disabled' : ''}>صدّر</button><button type="button" class="ghost" data-rd="popx">إغلاق</button></span>` : '<p class="note-text">لا تظليل في هذا الكتاب بعد.</p><button type="button" class="ghost" data-rd="popx">إغلاق</button>'}`;
  pop.hidden = false;
}
async function rdXGo() {
  const st = rdState, b = rdBook();
  if (!st || !b || st.xBusy) return;
  const c = st.xc, list = rdXList(b, c);
  if (!list.length) return;
  const open = () => rdState === st && !$('rdPop').hidden && $('rdPop').classList.contains('rd-xpop');
  const say = (t, err) => { if (open()) rdXPop(t, err); };
  st.xBusy = true;
  try {
    // what Claude has not read yet is read now, one after another (each kept, so it is not paid for again)
    if (AI.on()) {
      const un = list.filter((h) => !h.t);
      for (let k = 0; k < un.length; k++) {
        if (!open()) return; // he closed the window: what was read so far is kept
        const t = await rdRead(un[k], null, (x, err) => say(x && !err && un.length > 1 ? `${x} (${k + 1} من ${un.length})` : x, err));
        if (!t) return; // its message stays in the window
      }
    }
  } finally { st.xBusy = false; }
  if (rdState !== st) return;
  const done = list.map(rdLiveHl).filter((h) => h.t);
  if (!done.length) { say('لا نص مقروء في هذه التظليلات بعد.', true); return; }
  const ar = (x) => digitsOut(String(x));
  const color = c ? (RD_COLORS.find(([k]) => k === c) || [])[2] : '';
  const head = `تظليلات «${b.title}»`;
  const meta = [b.author || '', color ? `اللون: ${color}` : '', rdXN(done.length), dateBoth(today(), true)].filter(Boolean).join(' | ');
  const P = [{ style: 'Title', text: head }, { style: 'Meta', text: ar(meta), center: true }];
  const lines = (txt) => { const xs = String(txt).split('\n').map((x) => x.trim()).filter(Boolean); xs.forEach((t, j) => P.push({ style: j === xs.length - 1 ? 'Normal' : 'Tight', text: ar(t) })); };
  let last = 0;
  for (const h of done) {
    if (h.p !== last) { P.push({ style: 'Heading1', text: ar(rdPgName(b, h.p)) }); last = h.p; }
    else P.push({ style: 'Sep', text: '✦' });
    lines(h.t);
    for (const [k, n] of RD_EX) if (h.x[k]) { P.push({ style: 'Question', text: `الشرح ${n}` }); lines(h.x[k]); }
    if (h.q.length) {
      P.push({ style: 'Question', text: 'حوارك عن النص' });
      for (const m of h.q) { P.push({ style: 'Tight', runs: [{ text: 'سؤالك: ', bold: true }, { text: ar(m.q) }] }); lines(`الجواب: ${m.a}`); }
    }
  }
  const skipped = list.length - done.length;
  const blob = Docx.build(P, { title: head });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mahami-highlights-${today()}.docx`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  rdPopHide();
  rdMsg(`جُهّز ملف الوورد (${rdXN(done.length)}). تجده في التنزيلات.${skipped ? ` ولم يدخل ${rdXN(skipped)} لم يُقرأ نصها.` : ''}`, !!skipped);
}

// ---------- highlights ----------
const rdHl = (id) => { const b = rdBook(); return b ? b.hl.find((h) => h.id === id) : null; };
// a sync may replace the books while Claude writes: what comes back is kept in the book and highlight as they are now
const rdLiveHl = (h) => { if (!h) return h; for (const b of S.books) { const x = b.hl && b.hl.find((y) => y.id === h.id); if (x) return x; } return h; };
const rdLiveBook = (b) => (b && getBook(b.id)) || b;
function rdPaintHl(p) {
  const pg = rdPg(p), b = rdBook();
  if (!pg || !b) return;
  if (rdState && rdState.hand && rdState.hand.ps.includes(p) && rdHandStale(rdState.hand)) rdHandOff();
  const box = pg.querySelector('.rd-hls');
  const pct = (n) => `${rdNum(n * 100, 3)}%`;
  const st = rdState, sel = st && st.sel ? rdHl(st.sel) : null;
  let html = '';
  for (const h of b.hl) {
    if (h.p !== p) continue;
    const g = st && st.gather ? rdGatherOrd().indexOf(h.id) + 1 : 0;
    const c = rdColor(h.c), on = sel === h ? ' on' : g ? ' gat' : '';
    rdRowsMeet(h.r).forEach((r, i) => { html += `<i class="rd-hl${on}" data-h="${h.id}" data-i="${i}" style="right:${pct(1 - r[0] - r[2])};top:${pct(r[1])};width:${pct(r[2])};height:${pct(r[3])};background:${c}"></i>`; });
    if (g) { const r0 = h.r.reduce((a, r) => (r[1] < a[1] ? r : a)); html += `<b class="rd-gnum" style="right:${pct(Math.max(0, 1 - r0[0] - r0[2] - 0.035))};top:${pct(r0[1])}">${g}</b>`; }
    const f = h.ben && getBenefit(h.ben);
    if (f) html += `<button type="button" class="rd-mark" data-rd="openben" data-v="${f.id}" style="top:${pct(h.r[0][1] + h.r[0][3] / 2)}" aria-label="فائدة: ${esc(f.title || 'فائدة')}">💡</button>`;
  }
  box.innerHTML = html;
}

// (v252, his words «كل تحديد موحد يعني مرتبط أسطره بعضها مع بعض… فلتشتبك»): in the painting only, the lines of one
// highlight meet halfway across the white strip between them; what is stored and read stays each line's own ink
function rdRowsMeet(rs) {
  const out = rs.map((r) => r.slice());
  const ord = out.map((r, i) => i).sort((a, b) => out[a][1] - out[b][1]);
  for (let k = 0; k + 1 < ord.length; k++) {
    const a = out[ord[k]], b = out[ord[k + 1]];
    const gap = b[1] - (a[1] + a[3]);
    if (gap <= 0 || gap > Math.max(a[3], b[3])) continue; // touching already, or not the next line
    const mid = a[1] + a[3] + gap / 2;
    a[3] = mid - a[1]; b[3] += b[1] - mid; b[1] = mid;
  }
  return out;
}

// a stroke: from where the finger goes down to where it leaves, made straight along the line under it
function rdAt(e, pg) {
  const r = pg.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
}
function rdDown(e) {
  const st = rdState;
  if (!st || !st.doc) return;
  st.tap = null;
  if (!$('rdTools').hidden) rdMenu(false);
  if (!$('rdFPanel').hidden) rdFPanel(false); // (v251) a tap on the page hides the focus tools
  const pg = e.target.closest('.rd-pg');
  // (v231, his words «أريدها للتابليت فقط ولا أريد أن ينقلها الذكاء نصا»): on a tablet the pen writes, with no button
  if (e.target.closest('.rd-txpan')) return; // (v260) the text box's tools
  if (e.target.closest('.rd-txh')) { rdTxGrab(e); return; } // its handles: move it, or widen it
  if (e.target.closest('.rd-tx')) return; // a tap on a box picks it (its click); a drag over it still scrolls
  if (e.pointerType === 'pen' && rdPenOn()) { if (pg) rdInkDown(e, pg); return; }
  if (e.pointerType === 'touch' && (st.ink || rdInkRecent())) return; // the palm while the pen writes
  st.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (st.ptrs.size > 1) { // a second finger: the page moves under two fingers, the stroke is left
    rdHoldOff();
    if (st.stroke) { rdLiveOff(st.stroke); if (st.stroke.hand) rdHandBack(st.stroke.hand); st.stroke = null; }
    st.pan = { y: rdMidY(), top: $('rdScroll').scrollTop };
    return;
  }
  // (v245) a handle at an end of the last stroke: dragging it moves that end, letter by letter
  const hd = e.target.closest('.rd-hand');
  if (hd && st.hand) { rdGrab(e); rdHandDrag(hd, e); return; }
  if (e.target.closest('.rd-mark')) return;
  st.tap = { x: e.clientX, y: e.clientY, t: Date.now(), pg };
  if (!pg) return;
  if (st.mode === 'tx' || st.txSel) return; // (v260) a tap places a box, or takes the chosen one off
  if (st.mode === 'erase') { rdGrab(e); rdEraseAt(e); st.stroke = { erase: true, pg }; return; }
  // (v228, his words «التنقل باصبعين غير سلس والمراوحة بين ظلل ومرر متعبة»: no modes to switch) a finger scrolls as
  // the phone does; held still for a moment, it highlights from there. A mouse highlights as it drags.
  if (e.pointerType === 'mouse' || e.pointerType === 'pen') { rdGrab(e); rdStrokeAt(pg, e.clientX, e.clientY, e.pointerType === 'pen'); return; }
  const at = { x: e.clientX, y: e.clientY };
  st.hold = { id: e.pointerId, at, t: setTimeout(() => {
    if (!st.hold || st.hold.at !== at || st.ptrs.size !== 1) return;
    st.hold = null;
    try { $('rdScroll').setPointerCapture(e.pointerId); } catch {}
    if (typeof haptic === 'function') haptic();
    rdStrokeAt(pg, at.x, at.y, true);
  }, RD_HOLD) };
}
const RD_HOLD = 380; // ms a finger is held still before it highlights
const rdHoldOff = () => { if (rdState && rdState.hold) { clearTimeout(rdState.hold.t); rdState.hold = null; } };
function rdGrab(e) {
  e.preventDefault();
  try { $('rdScroll').setPointerCapture(e.pointerId); } catch {}
  rdBubbleHide(true);
}
function rdStrokeAt(pg, cx, cy, lp) {
  const st = rdState;
  rdBubbleHide(true);
  const [x, y] = rdAt({ clientX: cx, clientY: cy }, pg);
  // the line is the one the finger lands on, and the stroke keeps to it; the words of that line are read once: as the
  // finger moves, only arithmetic (v227: it lagged reading the picture each move)
  const cv = pg.querySelector('canvas');
  let band = rdBand(cv, y, x);
  // (v242: on a line of one short word, as «إلخ.», the full lines beside it outweighed it and the line found was not
  // the one under the finger; then it is looked for again in a narrow strip around the finger)
  if (!band || y < band[0] || y > band[0] + band[1]) {
    const nb = rdBand(cv, y, x, 0.05);
    if (nb && y >= nb[0] && y <= nb[0] + nb[1]) band = nb;
  }
  // lp: a finger (or the pen) covers the stroke's end, so the lens shows it above (v245)
  st.stroke = { pg, cv, x0: x, y0: y, x1: x, y1: y, cx, cy, lp, lives: [], band, L: band && rdLineInk(cv, band[0], band[1]) };
  rdLive(st.stroke);
}
const rdMidY = () => { const ys = [...rdState.ptrs.values()].map((q) => q.y); return ys.reduce((a, c) => a + c, 0) / ys.length; };
function rdMove(e) {
  const st = rdState;
  if (st && st.ink && st.ink.id === e.pointerId) { rdInkMove(e); return; }
  if (!st || !st.ptrs.has(e.pointerId)) return;
  st.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (st.hold && Math.hypot(e.clientX - st.hold.at.x, e.clientY - st.hold.at.y) > 10) rdHoldOff(); // it scrolls
  if (st.pan && st.ptrs.size > 1) { if (!st.pinch) $('rdScroll').scrollTop = st.pan.top - (rdMidY() - st.pan.y); return; }
  const s = st.stroke;
  if (!s) return;
  if (s.erase) { rdEraseAt(e); return; }
  const [x, y] = rdAt(e, s.pg), off = s.off || [0, 0];
  s.x1 = x + off[0]; s.y1 = y + off[1]; s.cx = e.clientX; s.cy = e.clientY;
  if (!s.raf) s.raf = requestAnimationFrame(() => { s.raf = 0; if (rdState && rdState.stroke === s) rdLive(s); });
}
// what the stroke will be, under the finger as it moves: on its lines, from word to the word the finger is on
function rdLive(s) {
  const rs = rdStrokeRects(s, true), box = s.pg.querySelector('.rd-hls');
  while (s.lives.length < rs.length) {
    const el = document.createElement('i');
    el.className = 'rd-live';
    el.style.background = rdColor(rdState.color);
    box.append(el);
    s.lives.push(el);
  }
  s.lives.forEach((el, i) => {
    const r = rs[i];
    el.hidden = !r;
    if (r) Object.assign(el.style, { right: `${(1 - r[0] - r[2]) * 100}%`, width: `${r[2] * 100}%`, top: `${r[1] * 100}%`, height: `${r[3] * 100}%` });
  });
  if (s.lp) rdLoupe(s, rs);
}
const rdLiveOff = (s) => { s.lives.forEach((el) => el.remove()); rdLoupeOff(); };
// (v245, his words «اصبعي يغطي طرف التحديد من أدنى فلا أدري أن يقف بدقة») as a finger highlights, a lens above it shows
// the line under it twice as big, the stroke on it, and a red line where the stroke stops if the finger leaves now
const RD_LP = 140, RD_LPZ = 2;
function rdLoupe(s, rs) {
  let lp = $('rdLoupe');
  if (!lp) { lp = document.createElement('canvas'); lp.id = 'rdLoupe'; lp.className = 'rd-loupe'; lp.setAttribute('aria-hidden', 'true'); $('rdView').append(lp); }
  const cv = s.cv, pr = s.pg.getBoundingClientRect();
  if (!cv.width || !pr.width) return;
  const dpr = Math.min(3, window.devicePixelRatio || 1), n = Math.round(RD_LP * dpr);
  if (lp.width !== n) lp.width = lp.height = n;
  let row = null; // the line the finger is on
  const mid = (r) => Math.abs(r[1] + r[3] / 2 - s.y1);
  for (const r of rs) if (r && (!row || mid(r) < mid(row))) row = r;
  const side = (RD_LP / RD_LPZ) * (cv.width / pr.width), f = n / side; // page pixels in the lens, and their scale
  const sx = s.x1 * cv.width - side / 2, sy = (row ? row[1] + row[3] / 2 : s.y1) * cv.height - side / 2;
  const c = lp.getContext('2d');
  c.filter = getComputedStyle(cv).filter || 'none'; // the page's colours (the night's)
  c.fillStyle = '#fff';
  c.fillRect(0, 0, n, n);
  c.drawImage(cv, sx, sy, side, side, 0, 0, n, n);
  const dark = c.filter !== 'none'; // (on a dark page a highlight is laid over, as on the page itself)
  c.filter = 'none';
  c.globalCompositeOperation = dark ? 'source-over' : 'multiply';
  c.globalAlpha = dark ? 0.38 : 0.55;
  c.fillStyle = rdColor(rdState.color);
  for (const r of rs) if (r) c.fillRect((r[0] * cv.width - sx) * f, (r[1] * cv.height - sy) * f, r[2] * cv.width * f, r[3] * cv.height * f);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  if (row) {
    const ex = Math.abs(row[0] - s.x1) < Math.abs(row[0] + row[2] - s.x1) ? row[0] : row[0] + row[2];
    c.fillStyle = '#dc2626';
    c.fillRect((ex * cv.width - sx) * f - dpr, (row[1] * cv.height - sy) * f - 4 * dpr, 2 * dpr, row[3] * cv.height * f + 8 * dpr);
  }
  // above the finger; near the top of the screen, beside it
  const W = window.innerWidth, gap = 64;
  let L = s.cx - RD_LP / 2, T = s.cy - RD_LP - gap;
  if (T < 6) { T = Math.max(6, s.cy - RD_LP / 2); L = s.cx > W / 2 ? s.cx - RD_LP - gap : s.cx + gap; }
  L = Math.max(6, Math.min(W - RD_LP - 6, L));
  Object.assign(lp.style, { left: `${L}px`, top: `${T}px` });
  lp.hidden = false;
}
function rdLoupeOff() { const lp = $('rdLoupe'); if (lp) lp.hidden = true; }
// (v245) after a stroke, a handle at each of its ends (its right end on its first line, its left end on its last): a
// handle dragged moves its end to the letter under it, the other end staying where it is. (v310, his words «أريد هذا
// التحديد الأزرق لا يزول إلا إذا ضغط على الشاشة ضغطتين عشان يمكنني تحريك الشاشة») they stay as the page scrolls or is
// touched, and go on a double tap, on a new stroke, or once the highlights of their pages change (rdHandStale)
function rdHandShow(s, rects, hl, ps) {
  const b = rdBook();
  if (!rects.length || !hl || !b) { rdHandOff(); return; }
  const t = rects[0], z = rects[rects.length - 1];
  const u = rdState.undo;
  if (!u || u.id !== hl.id) { rdHandOff(); return; }
  rdHandPut({ pg: s.pg, id: hl.id, ps, r: [t[0] + t[2], t[1], t[3]], l: [z[0], z[1], z[3]], before: u.before, after: JSON.parse(JSON.stringify(b.hl.filter((h) => ps.includes(h.p)))) });
}
// the highlights of the handles' pages are no longer as the stroke left them (erased, recoloured, made a benefit, synced)
function rdHandStale(h) {
  const b = rdBook();
  return !b || JSON.stringify(b.hl.filter((x) => h.ps.includes(x.p))) !== JSON.stringify(h.after);
}
function rdHandPut(h) {
  rdHandOff();
  rdState.hand = h;
  for (const e of ['r', 'l']) {
    const [x, y, ht] = h[e], el = document.createElement('b');
    el.className = 'rd-hand';
    el.dataset.e = e;
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, { left: `${x * 100}%`, top: `${y * 100}%`, height: `calc(${ht * 100}% + 26px)` });
    h.pg.append(el);
  }
}
function rdHandOff() {
  if (rdState) rdState.hand = null;
  document.querySelectorAll('.rd-hand').forEach((el) => el.remove());
}
// a handle pressed: the page goes back to what it was before the stroke, and the stroke is drawn again from its other
// end (on its letter) to the finger, as the finger moves
function rdHandDrag(hd, e) {
  const st = rdState, h = st.hand, b = rdBook();
  rdHandOff();
  if (!h || !b || rdHandStale(h)) return;
  const right = hd.dataset.e === 'r', [ax, ay, ah] = right ? h.l : h.r, [fx, fy, fh] = right ? h.r : h.l;
  b.hl = b.hl.filter((x) => !h.ps.includes(x.p)).concat(h.before.map(normalizeHl));
  for (const q of h.ps) rdPaintHl(q);
  const pr = h.pg.getBoundingClientRect();
  rdStrokeAt(h.pg, pr.left + ax * pr.width, pr.top + (ay + ah / 2) * pr.height, e.pointerType !== 'mouse');
  const s = st.stroke;
  if (!s) { rdHandBack(h); return; }
  const [px, py] = rdAt(e, h.pg);
  Object.assign(s, { hand: h, off: [fx - px, fy + fh / 2 - py], x1: fx, y1: fy + fh / 2, cx: e.clientX, cy: e.clientY });
  rdLive(s);
}
// the stroke as it was, its handles too (a handle let go with nothing between its ends, or a second finger)
function rdHandBack(h) {
  const b = rdBook();
  if (!b) return;
  b.hl = b.hl.filter((x) => !h.ps.includes(x.p)).concat(h.after.map(normalizeHl));
  save();
  for (const q of h.ps) rdPaintHl(q);
  rdHeadShow(); rdPanelShow();
  rdHandPut(h);
}
// the lines a stroke takes (v228, his words «إمكانية تحديد فقرة بكاملها مرة واحدة»): its own line, and when the finger
// goes down (or up) past it, every line from there to the one under the finger, found one after another and kept, so
// moving on the same lines reads nothing again. Lines are looked for on the right of the page, where every line of a
// paragraph has its words (its short last line too).
function rdStrokeLines(s) {
  const one = { band: s.band, L: s.L };
  if (!s.band) return [one];
  const [y, h] = s.band, d = s.y1 > y + h * 1.3 ? 1 : s.y1 < y - h * 0.3 ? -1 : 0;
  if (!d) return [one];
  const list = d > 0 ? (s.down = s.down || [one]) : (s.up = s.up || [one]);
  const past = (ln) => (d > 0 ? ln.band[0] + ln.band[1] >= s.y1 : ln.band[0] <= s.y1);
  while (!past(list[list.length - 1]) && list.length < 80) {
    const [ly, lh] = list[list.length - 1].band;
    // (v350) the lines found so far, back to where their size changes (the footnotes past their rule)
    const hs = [];
    for (let i = list.length - 1; i >= 0 && Math.abs(list[i].band[1] / lh - 1) < 0.25; i--) hs.push(list[i].band[1]);
    hs.sort((a, b) => a - b);
    const ph = hs[hs.length >> 1];
    let nb = null;
    for (let t = 0; t < 4 && !nb; t++) { // past a space between paragraphs too
      const fy = d > 0 ? ly + lh * (1.5 + t * 0.5) : ly - lh * (0.5 + t * 0.5);
      if (fy <= 0 || fy >= 1) break;
      const c = rdBand(s.cv, fy, 0.8, 0.15, ph, ly + lh / 2);
      if (c && (d > 0 ? c[0] >= ly + lh * 0.6 : c[0] + c[1] <= ly + lh * 0.4)) nb = c;
    }
    // (v242, his words «أقصد إلخ»: a paragraph's last line of one short word, «إلخ.», is faint beside the full lines
    // around it, and the line after it was found, the stroke going past it.) Where a line's height or more lies between
    // this line and the one found and it has ink, there is a line there.
    // (v281, his words «شف "منه" كيف خرجت»: with the space between paragraphs after such a line, «منه.» with no tall
    // letter, its ink was too little of the whole gap to count, and the line was put a line from this one, not on it.)
    // The ink is weighed against one line's height, and the line is set on the ink.
    if (nb) {
      const g0 = d > 0 ? ly + lh : nb[0] + nb[1], g1 = d > 0 ? nb[0] : ly;
      const k = g1 - g0 >= lh * 0.95 && rdInkIn(s.cv, g0, g1, lh);
      if (k) nb = [Math.min(Math.max(g0, (k[0] + k[1]) / 2 - lh / 2), g1 - lh), lh];
    }
    if (!nb) break;
    list.push({ band: nb, L: rdLineInk(s.cv, nb[0], nb[1]) });
  }
  const out = [];
  for (const ln of list) { out.push(ln); if (past(ln)) break; }
  return out;
}
// the writing between two heights of the page (fractions), from its first row of ink to its last: when a fifth of a
// line's height (lh) has ink across the page's width, else null. (Until v281 a third of the rows between the two heights.)
function rdInkIn(cv, y0, y1, lh) {
  const W = cv.width, H = cv.height, top = Math.max(0, Math.round(y0 * H)), rows = Math.min(H, Math.round(y1 * H)) - top;
  if (!W || rows < 2) return null;
  let data;
  try { data = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, top, W, rows).data; } catch { return null; }
  let n = 0, a = -1, z = -1;
  for (let r = 0; r < rows; r++) {
    let k = 0;
    if (rdRuleRow(data, W, r, Math.floor(W * 0.04), Math.ceil(W * 0.96), W)) continue;
    for (let c = Math.floor(W * 0.04); c < W * 0.96; c += 2) { const i = (r * W + c) * 4; if (data[i + 3] > 0 && data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 150) k++; }
    if (k >= 2) { n++; if (a < 0) a = r; z = r; }
  }
  return n >= Math.max(2, lh * H * 0.2) ? [(top + a) / H, (top + z + 1) / H] : null;
}
// the rectangles of a stroke, top to bottom: on one line, from where it starts to where the finger is; on several, the
// first line from where it starts to the line's end, the lines between whole, and the last from its start to the finger
function rdStrokeRects(s, live) {
  const st = rdState;
  if (!s.band) {
    const h = st.lastH || 0.03, y = Math.max(0, s.y0 - h / 2);
    return [[Math.max(0, Math.min(s.x0, s.x1)), y, Math.abs(s.x1 - s.x0), Math.min(h, 1 - y)]];
  }
  if (!live) st.lastH = s.band[1];
  const lines = rdStrokeLines(s), down = lines.length < 2 || lines[1].band[0] > lines[0].band[0];
  const rows = down ? lines : [...lines].reverse(), n = rows.length;
  return rows.map((ln, i) => {
    const [y, h] = ln.band;
    // (Arabic: a line runs from the right to the left.) Both ends of the stroke stop where the finger was; a line's own
    // ends are its edges
    let from = 1, to = 0, exF = false, exT = false;
    if (n === 1) { from = s.x0; to = s.x1; exF = true; exT = true; }
    else if (i === 0) { from = down ? s.x0 : s.x1; exF = true; }
    else if (i === n - 1) { to = down ? s.x1 : s.x0; exT = true; }
    const [x, w] = ln.L ? rdSnap(ln.L, from, to, exF, exT) : [Math.min(from, to), Math.abs(to - from)];
    return [x, Math.max(0, y), w, Math.min(h, 1 - Math.max(0, y))];
  }).filter((r) => r[2] > 0.002);
}
function rdCancel(e) {
  const st = rdState;
  if (!st) return;
  if (st.ink && st.ink.id === e.pointerId) { rdInkUp(e); return; }
  st.ptrs.delete(e.pointerId);
  rdHoldOff();
  if (st.stroke && st.stroke.lives) rdLiveOff(st.stroke);
  if (st.stroke && st.stroke.hand) rdHandBack(st.stroke.hand);
  st.stroke = null;
  if (st.ptrs.size < 2) st.pan = null;
}
function rdUp(e) {
  const st = rdState;
  if (!st) return;
  if (st.ink && st.ink.id === e.pointerId) { rdInkUp(e); return; }
  st.ptrs.delete(e.pointerId);
  rdHoldOff();
  if (st.pan) { if (!st.ptrs.size) st.pan = null; return; }
  const s = st.stroke;
  st.stroke = null;
  const tap = st.tap && Math.hypot(e.clientX - st.tap.x, e.clientY - st.tap.y) < 10 && Date.now() - st.tap.t < 600;
  if (!s && tap && st.txSel) { rdTxDone(); return; } // (v260) a tap beside the chosen box lets it go
  if (!s && tap && st.mode === 'tx' && st.tap && st.tap.pg) { rdTxNew(st.tap.pg, e.clientX, e.clientY); return; }
  if (s && s.erase) return;
  if (s) rdLiveOff(s);
  if (s && s.hand) { if (rdStrokeRects(s).length) rdAddLine(s); else rdHandBack(s.hand); return; }
  if (s && (Math.abs(s.x1 - s.x0) * s.pg.clientWidth >= 14 || rdStrokeLines(s).length > 1)) { rdAddLine(s); return; }
  // a tap (in any mode): on a highlight, its bubble; elsewhere, the bubble goes. «احذف» then takes the line tapped, or
  // the last stroke when the line tapped is of it
  if (tap) {
    const lt = st.lastTap, now = Date.now();
    st.lastTap = { x: e.clientX, y: e.clientY, t: now };
    if (st.hand && !st.gather && lt && now - lt.t < 400 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 40) { st.lastTap = null; rdHandOff(); rdBubbleHide(); return; }
    const hit = rdHitAt(e.clientX, e.clientY);
    if (st.gather) { if (hit) rdGatherTap(hit.dataset.h); return; } // (v253) «اجمع»: a tap picks or drops a highlight
    if (!hit) { rdBubbleHide(); return; }
    const th = rdHl(hit.dataset.h), tr = th && th.r[Number(hit.dataset.i)], u = st.undo;
    st.selR = tr ? tr.join() : '';
    const row = (q) => Math.min(q[1] + q[3], tr[1] + tr[3]) - Math.max(q[1], tr[1]) > Math.min(q[3], tr[3]) * 0.5;
    if (!(u && tr && u.id === th.id && u.rs.some(row))) st.undo = null;
    rdBubble(hit.dataset.h);
  }
}
function rdHitAt(x, y) {
  for (const el of document.elementsFromPoint(x, y)) if (el.classList && el.classList.contains('rd-hl')) return el;
  return null;
}
function rdEraseAt(e) {
  const hit = rdHitAt(e.clientX, e.clientY);
  if (!hit) return;
  const h = rdHl(hit.dataset.h), b = rdBook();
  if (!h) return;
  h.r.splice(Number(hit.dataset.i), 1);
  if (!h.r.length) { b.hl = b.hl.filter((x) => x.id !== h.id); if (h.ben && getBenefit(h.ben)) rdMsg('أُزيل التظليل، وبقيت فائدته في فوائد الكتاب.'); }
  else h.t = ''; // what Claude read was of all its lines
  save();
  rdPaintHl(h.p); rdHeadShow(); rdPanelShow();
}

// the line under a stroke, on the page's picture itself (so it works on a page photographed from paper too): the rows
// of ink are summed, the lines are their strongest rows one line apart, and each line ends at the emptiest row
// between it and the next, so two lines never share a row even when their marks above and below touch.
// (v228, his words «يتجاهل السطر الأخيرة من الفقرة إذا كانت قليلة الكلمات»: the lines are found from the ink around
// the finger, where a short last line is as dark as a full one; across the whole width it was too faint to count,
// and the line under it was taken. How far apart lines are is read over a wider stretch of the page, so a paragraph's
// short line or the space between paragraphs does not make it two lines.)
// (v268, his words «كي أحدد كلمة النفاق لا بد من تحديد الخط أسفلها!»): a row of a drawn line, as the rule above the
// footnotes, is not writing: one dark run a fifth of the page wide or more, holding nearly all the row's ink (a word is
// never that long). Its rows are left out where lines are looked for and where a line's text starts and ends; else a
// short last line over the rule took the rule for its line, and its highlight ran along it.
function rdRuleRow(data, w, r, c0, c1, W) {
  let run = 0, best = 0, n = 0;
  for (let c = c0; c < c1; c += 2) {
    const i = (r * w + c) * 4;
    if (data[i + 3] > 0 && data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 150) { n++; run++; if (run > best) best = run; } else run = 0;
  }
  return best * 2 >= W * 0.2 && best >= n * 0.8;
}
function rdBand(cv, fy, fx = 0.5, fw = 0.15, ph = 0, py = -1) {
  const W = cv.width, H = cv.height;
  if (!W || !H) return null;
  const x0 = Math.floor(W * 0.04), x1 = Math.ceil(W * 0.96);
  const R = Math.round(H * 0.2), yc = Math.round(fy * H);
  const top = Math.max(0, yc - R), bot = Math.min(H, yc + R);
  if (x1 - x0 < 6 || bot - top < 12) return null;
  let data;
  try { data = cv.getContext('2d', { willReadFrequently: true }).getImageData(x0, top, x1 - x0, bot - top).data; } catch { return null; }
  const w = x1 - x0, rows = bot - top;
  const l0 = Math.max(0, Math.round((fx - fw) * W) - x0), l1 = Math.min(w, Math.round((fx + fw) * W) - x0);
  const ink = new Array(rows).fill(0), near = new Array(rows).fill(0), rules = [];
  for (let r = 0; r < rows; r++) for (let q = 0; q < w; q += 2) {
    if (q === 0 && rdRuleRow(data, w, r, 0, w, W)) { rules.push(r); break; }
    const i = (r * w + q) * 4;
    if (data[i + 3] > 0 && data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 150) { ink[r]++; if (q >= l0 && q < l1) near[r]++; }
  }
  const k = Math.max(1, Math.round(H * 0.0015));
  const smooth = (a) => a.map((_, r) => { let t = 0, n = 0; for (let j = r - k; j <= r + k; j++) if (j >= 0 && j < rows) { t += a[j]; n++; } return t / n; });
  const all = smooth(ink);
  // one line apart: the distance at which the rows of ink repeat best
  // (v350) read on the finger's side of a drawn line (the rule above the footnotes) only: the footnotes' smaller
  // lines repeat at their own distance and were taken with the text's
  const at0 = yc - top;
  let rA = 0, rB = rows;
  for (const r of rules) { if (r < at0 - 2) rA = Math.max(rA, r + 1); else if (r > at0 + 2) rB = Math.min(rB, r); }
  if (rB - rA < H * 0.1) { rA = 0; rB = rows; }
  // lines found on the other side of such a line (py, where they are) are of another size: not taken
  if (py >= 0) { const pr = py * H - top; if (rules.some((r) => (r - pr) * (r - at0) < 0)) ph = 0; }
  const span = rB - rA, mean = all.slice(rA, rB).reduce((t, v) => t + v, 0) / span;
  const ac = [], L0 = Math.round(H * 0.012), L1 = Math.min(Math.round(H * 0.07), Math.floor(span / 2));
  for (let L = L0; L <= L1; L++) {
    let t = 0;
    for (let r = rA; r + L < rB; r++) t += (all[r] - mean) * (all[r + L] - mean);
    ac.push(t / (span - L));
  }
  const best = Math.max(0, ...ac);
  let pitch = 0; // the first repeat nearly as strong as the strongest (two lines apart repeat too)
  for (let i = 0; i < ac.length && !pitch; i++) if (ac[i] >= best * 0.7 && (i === 0 || ac[i] >= ac[i - 1]) && (i === ac.length - 1 || ac[i] >= ac[i + 1])) pitch = L0 + i;
  // (v350, his words «لكل سطر مستطيله»: with lines already found in the same stroke (ph, their height), a repeat about
  // twice theirs is not taken. Footnotes in smaller type below the text repeat too, three of their lines about two of
  // the text's, and that was the strongest; the stroke's last line was then one band three lines high.) Then the
  // strongest repeat near theirs is taken, else their height itself. (A repeat shorter than theirs is kept: a line
  // found too high before does not make the next ones so.)
  if (ph > 0 && pitch > ph * H * 1.2) {
    const P = ph * H;
    let pk = -1;
    for (let i = 0; i < ac.length; i++) {
      const L = L0 + i;
      if (L < P * 0.85 || L > P * 1.18 || ac[i] <= 0) continue;
      if ((i === 0 || ac[i] >= ac[i - 1]) && (i === ac.length - 1 || ac[i] >= ac[i + 1]) && (pk < 0 || ac[i] > ac[pk])) pk = i;
    }
    pitch = pk >= 0 ? L0 + pk : Math.round(P);
  }
  if (!pitch) pitch = Math.round(H * 0.03);
  // the lines: around the finger (there a short line is as dark as a full one), or across the page if no ink is near it
  let sm = smooth(near);
  const at = yc - top, win = (a) => { let m = 0; for (let r = Math.max(0, at - pitch * 2); r < Math.min(rows, at + pitch * 2); r++) m = Math.max(m, a[r]); return m; };
  if (win(sm) < 2) sm = all;
  const mx = win(sm);
  if (mx < 2) return null;
  const peaks = [];
  for (let r = 0; r < rows; r++) {
    if (sm[r] < mx * 0.25) continue;
    let top1 = true;
    for (let j = Math.max(0, r - Math.round(pitch * 0.55)); j <= Math.min(rows - 1, r + Math.round(pitch * 0.55)); j++) if (sm[j] > sm[r] || (sm[j] === sm[r] && j < r)) { top1 = false; break; }
    if (top1) peaks.push(r);
  }
  if (!peaks.length) return null;
  // where a line ends above its strongest row: the emptiest row between two lines, the same for all of them (the
  // middle of what is found), so every line is one line high and the next begins where it ends
  const lowest = (a, b) => { let m = a; for (let r = a; r <= b; r++) if (sm[r] < sm[m]) m = r; return m; };
  const ups = [];
  for (let i = 1; i < peaks.length; i++) if (peaks[i] - peaks[i - 1] < pitch * 1.4) ups.push(peaks[i] - lowest(peaks[i - 1], peaks[i]));
  ups.sort((x, y) => x - y);
  const up = ups.length ? ups[ups.length >> 1] : Math.round(pitch * 0.62);
  let pk = peaks[0];
  for (const q of peaks) if (Math.abs(q - (at + up - pitch / 2)) < Math.abs(pk - (at + up - pitch / 2))) pk = q;
  const a = Math.max(0, pk - up), b = Math.min(rows, pk - up + pitch);
  const h = (b - a) / H;
  if (h < 0.006 || h > 0.08) return null;
  // (v350) with no lines found before it (a stroke's first line), a band that holds two lines or more, each its own
  // run of ink across the page with an empty row between them, is looked for again at their height
  if (!ph) {
    const seg = all.slice(a, b), t = Math.max(...seg) * 0.08, runs = [];
    for (let r = 0, s0 = -1; r <= seg.length; r++) {
      if (r < seg.length && seg[r] > t) { if (s0 < 0) s0 = r; } else if (s0 >= 0) { runs.push(r - s0); s0 = -1; }
    }
    const n = runs.filter((q) => q >= seg.length * 0.22).length;
    if (n >= 2) { const nb = rdBand(cv, fy, fx, fw, h / n); if (nb) return nb; }
  }
  return [(top + a) / H, h];
}
// where one line's text starts and ends: its body (the rows where most of its letters are) gives its words, and the
// ink beside them as near as a space between two letters (a mark, a quote, a bracket, a number) is taken in too
function rdLineInk(cv, y, h) {
  const W = cv.width, H = cv.height;
  if (!W || !H) return null;
  const top = Math.max(0, Math.round(y * H)), rows = Math.min(H - top, Math.round(h * H));
  if (rows < 4) return null;
  let data;
  try { data = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, top, W, rows).data; } catch { return null; }
  const dark = (i) => data[i + 3] > 0 && data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 150;
  const rowInk = new Array(rows).fill(0), rule = new Array(rows).fill(false);
  for (let r = 0; r < rows; r++) { if ((rule[r] = rdRuleRow(data, W, r, 0, W, W))) continue; for (let c = 0; c < W; c += 2) if (dark((r * W + c) * 4)) rowInk[r]++; }
  const mx = Math.max(...rowInk);
  if (mx < 2) return null;
  const body = [];
  for (let r = 0; r < rows; r++) if (rowInk[r] >= mx * 0.3) body.push(r);
  const bh = body[body.length - 1] - body[0] + 1;
  const col = (c, rs) => { for (const r of rs) if (dark((r * W + c) * 4)) return true; return false; };
  let lo = 0, hi = W - 1;
  while (lo < W && !col(lo, body)) lo++;
  while (hi >= 0 && !col(hi, body)) hi--;
  if (lo > hi) return null;
  const all = [...Array(rows).keys()].filter((r) => !rule[r]), gap = Math.max(3, Math.round(bh * 0.8));
  for (let c = lo - 1, g = 0; c >= 0 && g <= gap; c--) { if (col(c, all)) { lo = c; g = 0; } else g++; }
  for (let c = hi + 1, g = 0; c < W && g <= gap; c++) { if (col(c, all)) { hi = c; g = 0; } else g++; }
  return { lo, hi, W, pad: Math.round(bh * 0.2) };
}
// a stroke from x0 to x1 (fractions of the page) on that line (v246, his words «أريده أن التظليل يأتمر بأصبعي ويقف حيث
// وقف ولو في حرف من كلمة»): an end the finger (or a handle) made stops on the very column it left, inside a word too;
// an end it did not make (a line inside a paragraph) is the line's own edge, its marks too
function rdSnap(L, x0, x1, ex0, ex1) {
  const { W, pad } = L, L0 = Math.max(0, L.lo - pad), H0 = Math.min(W, L.hi + pad);
  const a = Math.round(x0 * W), b = Math.round(x1 * W), dir = b < a ? -1 : 1; // (Arabic: mostly to the left)
  if (Math.max(a, b) < L.lo || Math.min(a, b) > L.hi) return [Math.min(x0, x1), Math.abs(x1 - x0)]; // no text here that the line knows
  const end = (c, d, ex) => (ex ? Math.max(L0, Math.min(H0, c)) : d > 0 ? H0 : L0);
  const s0 = end(a, -dir, ex0), e0 = end(b, dir, ex1), l = Math.min(s0, e0), r = Math.max(s0, e0);
  return [l / W, Math.max(0, r - l) / W];
}
function rdAddLine(s) {
  const st = rdState, b = rdBook();
  const p = Number(s.pg.dataset.p);
  const rects = rdStrokeRects(s).map((r) => r.map((n) => rdNum(n)));
  if (!rects.length) return;
  // what the pages had before this stroke (its page, and the pages its paragraph may go on to): «احذف» right after
  // it takes back this stroke alone
  const ps = [p - 1, p, p + 1];
  const undo = { ps, rs: rects.map((r) => [...r]), before: JSON.parse(JSON.stringify(b.hl.filter((h) => ps.includes(h.p)))) };
  st.selR = '';
  let hl = null;
  for (const rect of rects) {
    // the lines above and below keep theirs: a hair the picture finds of difference is taken off the new one
    for (const h of b.hl) if (h.p === p) for (const r of h.r) {
      if (Math.min(r[0] + r[2], rect[0] + rect[2]) <= Math.max(r[0], rect[0])) continue;
      const ov = Math.min(r[1] + r[3], rect[1] + rect[3]) - Math.max(r[1], rect[1]);
      if (ov <= 0 || ov > Math.min(r[3], rect[3]) * 0.4) continue;
      if (r[1] < rect[1]) { const e = rect[1] + rect[3]; rect[1] = rdNum(r[1] + r[3]); rect[3] = rdNum(e - rect[1]); }
      else rect[3] = rdNum(r[1] - rect[1]);
    }
    // on its own line, nothing is highlighted twice: what was there before gives way to the new stroke. The lines of
    // one stroke are one highlight; a new touch is a new highlight, never joined to another (v250, his words «ربط
    // الأسطر بعضها ببعض يكون في الآن نفسه فإذا ضغطت على أي جهة في الشاشة كان التحديد/ التظليل بعدها مستقل عنها»)
    rdSameLine(b, p, rect, hl);
    if (!hl) { hl = normalizeHl({ id: uid(), p, c: st.color, r: [rect], at: Date.now() }); b.hl.push(hl); }
    else hl.r = [...hl.r, rect].sort((x, y) => x[1] - y[1] || x[0] - y[0]);
  }
  save();
  // no bubble after a stroke (v228, his words «ألا تظهر القائمة بعدها إلا بالضغط مرة أخرى على التحديد»)
  rdBubbleHide();
  for (const q of ps) rdPaintHl(q);
  rdHeadShow(); rdPanelShow();
  st.undo = Object.assign(undo, { id: hl.id });
  rdHandShow(s, rects, hl, ps);
}
// on the same line as a new stroke (most of their height shared): the highlights it meets, of any colour, lose the
// part it covers (all but the stroke's own highlight)
function rdSameLine(b, p, rect, self) {
  const line = (r) => Math.min(r[1] + r[3], rect[1] + rect[3]) - Math.max(r[1], rect[1]) > Math.min(r[3], rect[3]) * 0.5;
  const meets = (r) => Math.min(r[0] + r[2], rect[0] + rect[2]) - Math.max(r[0], rect[0]) > 0;
  for (const h of [...b.hl]) {
    if (h.p !== p || h === self) continue;
    const before = JSON.stringify(h.r);
    const out = [];
    for (const r of h.r) {
      if (!line(r) || !meets(r)) { out.push(r); continue; }
      const l = r[0], e = r[0] + r[2];
      if (rect[0] - l > 0.004) out.push([l, r[1], rdNum(rect[0] - l), r[3]]);
      if (e - (rect[0] + rect[2]) > 0.004) out.push([rdNum(rect[0] + rect[2]), r[1], rdNum(e - rect[0] - rect[2]), r[3]]);
    }
    if (JSON.stringify(out) === before) continue;
    h.r = out.sort((x, y) => x[1] - y[1] || x[0] - y[0]);
    h.t = ''; // what Claude read was of the old lines
    if (!h.r.length) {
      b.hl = b.hl.filter((x) => x !== h);
      if (h.ben && getBenefit(h.ben)) rdMsg('أُزيل التظليل، وبقيت فائدته في فوائد الكتاب.');
    }
  }
}
// «احذف» (v227, his words «يمسح آخر تحديد قمت به فقط لا الجميع»): right after a stroke, that stroke alone goes (the page
// as it was before it); on a highlight he tapped, the line he tapped; a highlight of one line goes whole
function rdDelLast(id) {
  rdHandOff();
  const st = rdState, b = rdBook(), h = rdHl(id);
  if (!h) return;
  const u = st.undo;
  st.undo = null;
  if (u && u.id === id && u.ps.includes(h.p)) {
    b.hl = b.hl.filter((x) => !u.ps.includes(x.p)).concat(u.before.map(normalizeHl));
    save();
    st.sel = '';
    rdBubbleHide();
    for (const p of u.ps) rdPaintHl(p);
    rdHeadShow(); rdPanelShow();
    return;
  }
  const i = h.r.findIndex((r) => r.join() === st.selR);
  if (h.r.length > 1 && i >= 0) {
    h.r.splice(i, 1);
    h.t = ''; // what Claude read was of all its lines
    save();
    st.sel = '';
    rdBubbleHide();
    rdPaintHl(h.p); rdHeadShow(); rdPanelShow();
    return;
  }
  rdDelHl(id);
}
function rdDelHl(id) {
  const b = rdBook(), h = rdHl(id);
  if (!h) return;
  b.hl = b.hl.filter((x) => x.id !== id);
  save();
  rdState.sel = '';
  rdBubbleHide();
  rdPaintHl(h.p); rdHeadShow(); rdPanelShow();
  if (h.ben && getBenefit(h.ben)) rdMsg('أُزيل التظليل، وبقيت فائدته في فوائد الكتاب.');
}

// the bubble under a highlight
function rdBubble(id) {
  const st = rdState;
  let h = rdHl(id);
  if (!h) return;
  const prev = rdHl(st.sel);
  st.sel = id;
  if (prev && prev.p !== h.p) rdPaintHl(prev.p);
  rdPaintHl(h.p);
  const f = h.ben && getBenefit(h.ben);
  const bb = $('rdBubble');
  bb.innerHTML = `<span class="rd-dots">${RD_COLORS.map(([k, c, n]) => `<u data-rd="recolor" data-v="${k}" style="background:${c}" class="${h.c === k ? 'on' : ''}" aria-label="${n}"></u>`).join('')}</span>
    <button type="button" data-rd="copy"><i>📋</i>انسخ نصه</button>
    <button type="button" data-rd="explain"><i>🤔</i>اشرح لي</button>
    ${f ? `<button type="button" class="go" data-rd="openben" data-v="${f.id}"><i>💡</i>افتح فائدته</button>` : '<button type="button" class="go" data-rd="ben"><i>💡</i>انقله فائدة</button>'}
    <button type="button" data-rd="del"><i>🗑</i>احذف</button>
    <button type="button" data-rd="mode" data-v="erase"><i>🧽</i>امسح بلمسها</button>
    <div class="rd-busy" id="rdBusy" hidden></div>`;
  bb.hidden = false;
  rdBubblePlace();
}
function rdBubblePlace() {
  const st = rdState, h = st && rdHl(st.sel), bb = $('rdBubble');
  if (!h || bb.hidden) return;
  const pg = rdPg(h.p).getBoundingClientRect(), last = h.r[h.r.length - 1], first = h.r[0];
  const wrap = $('rdCol').getBoundingClientRect();
  let top = pg.top + (last[1] + last[3]) * pg.height + 8;
  if (top + bb.offsetHeight > wrap.bottom - 70) top = pg.top + first[1] * pg.height - bb.offsetHeight - 8;
  bb.style.top = `${Math.max(8, top - wrap.top)}px`;
}
function rdBubbleHide(keepSel) {
  const bb = $('rdBubble');
  if (bb) bb.hidden = true;
  if (rdState && !keepSel && rdState.sel) { const h = rdHl(rdState.sel); rdState.sel = ''; if (h) rdPaintHl(h.p); }
}

// ---------- Claude reads what he highlighted (only those lines, as a picture) ----------
async function rdRead(h, el, say = rdBusy) {
  if (h.t) return h.t;
  if (!AI.on()) { say('ليقرأ الذكاء الاصطناعي ما ظلّلته أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».', true); return null; }
  const st = rdState;
  say('يقرأ الذكاء الاصطناعي ما ظلّلته…');
  if (el) el.disabled = true;
  try {
    const page = await st.doc.getPage(h.p);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 1800 / vp1.width });
    const src = document.createElement('canvas');
    src.width = Math.floor(vp.width); src.height = Math.floor(vp.height);
    await page.render({ canvasContext: src.getContext('2d'), viewport: vp }).promise;
    // the lines alone, on white: what is outside them (the start of a first line, the end of a last) is not read
    const W = src.width, H = src.height, pad = 0.004;
    const xs = h.r.map((r) => [r[0] - pad, r[0] + r[2] + pad]), ys = h.r.map((r) => [r[1] - pad, r[1] + r[3] + pad]);
    const bx = Math.max(0, Math.min(...xs.map((a) => a[0]))), by = Math.max(0, Math.min(...ys.map((a) => a[0])));
    const ex = Math.min(1, Math.max(...xs.map((a) => a[1]))), ey = Math.min(1, Math.max(...ys.map((a) => a[1])));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round((ex - bx) * W)); out.height = Math.max(1, Math.round((ey - by) * H));
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
    for (const r of h.r) {
      const sx = Math.max(0, (r[0] - pad) * W), sy = Math.max(0, (r[1] - pad) * H);
      const sw = Math.min(W - sx, (r[2] + pad * 2) * W), sh = Math.min(H - sy, (r[3] + pad * 2) * H);
      ctx.drawImage(src, sx, sy, sw, sh, sx - bx * W, sy - by * H, sw, sh);
    }
    const data = out.toDataURL('image/jpeg', 0.88).split(',')[1];
    const res = await AI.ask({
      system: 'You transcribe printed Arabic book text from images, exactly as printed.',
      effort: 'low', maxTokens: 4000,
      schema: { type: 'object', additionalProperties: false, required: ['text', 'title'], properties: { text: { type: 'string', description: 'the text, exactly as printed' }, title: { type: 'string', description: 'a short Arabic title (2 to 7 words) naming the idea of the text, for a reader\'s note; empty if there is no text' } } },
      prompt: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
        { type: 'text', text: 'These are lines cut from a page of a book (white areas are not part of them). Write their text exactly as printed, in reading order (right to left, top to bottom), the lines joined into one paragraph. Keep every word, diacritic, bracket and punctuation mark as printed; Quranic verses are printed between ornate brackets: write them with the characters \u00ab﴿\u00bb before the verse and \u00ab﴾\u00bb after it (never plain parentheses); write the tanween fath on the letter before the alif, not on the alif (\u00abكتابًا\u00bb, never \u00abكتاباً\u00bb), write every pair of round brackets ( ) and every pair of quotation marks (" " or \u201c \u201d) as the guillemets \u00ab \u00bb around the same words, and keep \u00ab \u00bb, square brackets [ ] and the ornate brackets as they appear; do not add, explain, summarise or correct anything. If a word is cut at an edge, write only what is visible of it. If there is no readable text, return an empty string. Also give a short Arabic title (2 to 7 words) that names the main idea of these lines, as a reader would title a note of a benefit; no quotation marks, no ending punctuation.' },
      ],
    });
    // (v262) the tanween fath on the letter before the alif, as he writes it, whatever the AI returned
    // (v281, his words «اطلب من الذكاء الاصطناعي أن يحول كل قوسين إلى « »»): round brackets and quotation marks become
    // « », whatever the AI returned; the ornate brackets of a verse and square brackets stay
    const text = rdGuil(String((res && res.text) || '').trim().replace(/\u0627\u064B/g, '\u064B\u0627'));
    if (!text) { say('لم يجد الذكاء الاصطناعي نصاً مقروءاً فيما ظلّلته.', true); return null; }
    h = rdLiveHl(h);
    h.t = text;
    const tt = String((res && res.title) || '').replace(/^[«"'\s]+|[»"'.،:\s]+$/g, '').trim();
    if (tt) h.tt = tt.slice(0, 120); // (v243) its title, asked in the same reading
    // kept even if he closed the reader while Claude read: the next time it is not paid for again
    save();
    if (rdState !== st) return null;
    say('');
    return text;
  } catch (e) {
    say(AI.friendly(e), true);
    return null;
  } finally { if (el && el.isConnected) el.disabled = false; }
}
function rdGuil(t) {
  return t.replace(/\(([^()\n]*)\)/g, '\u00ab$1\u00bb').replace(/\u201c([^\u201c\u201d"\n]*)\u201d/g, '\u00ab$1\u00bb').replace(/"([^"\n]*)"/g, '\u00ab$1\u00bb');
}
function rdBusy(text, err) {
  const b = $('rdBusy');
  if (!b) { if (text) rdMsg(text, !!err); return; }
  b.hidden = !text;
  b.className = `rd-busy${err ? ' rd-err' : ''}`;
  b.innerHTML = text ? `${err ? '' : '<span class="spin"></span>'}${esc(text)}` : '';
  rdBubblePlace();
}
async function rdCopy(id, el) {
  const h = rdHl(id);
  if (!h) return;
  const text = await rdRead(h, el);
  if (!text) return;
  try { await navigator.clipboard.writeText(text); rdBusy(''); rdBubbleHide(); rdMsg('نُسخ النص'); }
  catch { rdBusy('تعذّر النسخ. افتحه فائدة وانسخه منها.', true); }
}
// «اشرح لي»: Claude reads what he highlighted (as for a benefit), then explains it in the way he picks
// «حاوره عن النص» (v224): his questions about the highlighted text, and Claude's answers, kept with the highlight
function rdChatHTML(h) {
  const open = h.q.length || (rdState && rdState.chat);
  const log = h.q.map((m) => `<div class="rd-chat-q">${esc(m.q)}</div><div class="rd-chat-a">${esc(m.a).split(/\n+/).filter((x) => x.trim()).map((x) => `<p>${x}</p>`).join('')}</div>`).join('');
  return open ? `<b class="rd-chat-h">💬 حوارك عن النص</b>${log}<div class="rd-chat-msg" id="rdChatMsg"></div>
      <span class="rd-inrow"><textarea id="rdChatIn" rows="2" placeholder="اسأله عن النص: لماذا…؟ ما الفرق بين…؟"></textarea><button type="button" class="primary" data-rd="chatgo">أرسل</button></span>`
    : '<button type="button" class="ghost rd-chat-on" data-rd="chaton">💬 حاوره عن النص</button>';
}
async function rdChatSend(el) {
  const st = rdState;
  let h = rdHl(st.ex);
  const b = rdBook(), inp = $('rdChatIn');
  if (!h || !b || !inp) return;
  const q = inp.value.trim();
  if (!q) { inp.focus(); return; }
  const say = (t, err) => { const m = $('rdChatMsg'); if (m) m.innerHTML = t ? `<p class="${err ? 'rd-err' : 'rd-wait-in'}">${err ? '' : '<span class="spin"></span> '}${esc(t)}</p>` : ''; };
  if (!AI.on()) { say('ليجيبك الذكاء الاصطناعي أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».', true); return; }
  el.disabled = true;
  say('يكتب الذكاء الاصطناعي جوابه…');
  const prev = h.q.slice(-6).map((m) => `Reader: ${m.q}\nYou: ${m.a}`).join('\n\n');
  try {
    const res = await AI.ask({
      system: 'You are a patient teacher discussing a passage from an Arabic book (often Islamic and scholarly works) with its reader. Answer his question about the passage faithfully and briefly, in clear Modern Standard Arabic, plain text only (no markdown). When the passage does not settle a point, say so rather than invent; keep apart what the author says from what you add.',
      effort: 'low', maxTokens: 2000,
      schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
      prompt: `Book: «${b.title}»${b.author ? ` by ${b.author}` : ''}.\nPassage:\n«${h.t}»\n${h.x.s ? `\nYour earlier simple explanation:\n${h.x.s}\n` : ''}${prev ? `\nThe conversation so far:\n${prev}\n` : ''}\nReader's question: ${q}`,
    });
    const a = String((res && res.text) || '').trim();
    if (!a) throw new Error('empty');
    h = rdLiveHl(h);
    h.q.push({ q, a, at: Date.now() });
    if (h.q.length > 30) h.q = h.q.slice(-30);
    save();
    if (rdState !== st || st.ex !== h.id || $('rdPop').hidden) return;
    $('rdChat').innerHTML = rdChatHTML(h);
    const last = $('rdChat').querySelectorAll('.rd-chat-q');
    if (last.length) last[last.length - 1].scrollIntoView({ block: 'start' });
  } catch (e) {
    if (el.isConnected) el.disabled = false;
    say(e && e.message === 'empty' ? 'لم يكتب الذكاء الاصطناعي جواباً. حاول مرة أخرى.' : AI.friendly(e), true);
  }
}
async function rdExplain(id, way, el) {
  const st = rdState, b = rdBook();
  let h = rdHl(id);
  if (!h || !b) return;
  const text = await rdRead(h, el);
  if (!text || rdState !== st) return;
  h = rdLiveHl(h);
  if (st.ex !== h.id) st.chat = false;
  st.ex = h.id; st.exWay = way;
  rdBubbleHide(true);
  const pop = $('rdPop');
  const paint = (body) => {
    pop.className = 'rd-pop rd-ex';
    pop.innerHTML = `<b class="rd-ex-h">🤔 اشرح لي</b>
      <blockquote class="rd-ex-q">${esc(text)}</blockquote>
      <div class="seg rd-ex-ways">${RD_EX.map(([k, n]) => `<button type="button" data-rd="exway" data-v="${k}" aria-pressed="${k === way}">${n}</button>`).join('')}</div>
      <div class="rd-ex-a" id="rdExA">${body}</div>
      <div class="rd-chat" id="rdChat">${rdChatHTML(h)}</div>
      <div class="btn-row"><button type="button" class="primary" data-rd="exben"${h.x[way] ? '' : ' disabled'}>💡 انقله فائدة مع شرحه</button><button type="button" class="ghost" data-rd="excopy"${h.x[way] ? '' : ' disabled'}>انسخ الشرح</button><button type="button" class="ghost" data-rd="popx">إغلاق</button></div>`;
    pop.hidden = false;
  };
  const show = (t) => esc(t).split(/\n+/).filter((x) => x.trim()).map((x) => `<p>${x}</p>`).join('');
  if (h.x[way]) { paint(show(h.x[way])); return; }
  if (!AI.on()) { paint('<p class="rd-err">ليشرح الذكاء الاصطناعي أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».</p>'); return; }
  paint('<p class="rd-wait-in"><span class="spin"></span> يكتب الذكاء الاصطناعي الشرح…</p>');
  const ask = {
    s: 'Explain this passage in plain, simple Arabic for a thoughtful general reader: what it says and what it means, in one to three short paragraphs. Do not add opinions of your own or rulings it does not state.',
    e: 'Explain this passage in plain Arabic through one or two concrete everyday examples that make its meaning clear, in one to three short paragraphs. Do not add opinions of your own or rulings it does not state.',
    w: 'List the difficult or technical words and terms in this passage (at most 12), each on its own line as «الكلمة: معناها في هذا السياق», in plain Arabic. If there are none, say so in one line.',
  }[way];
  try {
    const res = await AI.ask({
      system: 'You are a patient teacher who explains passages from Arabic books (often Islamic and scholarly works) faithfully, in clear Modern Standard Arabic. Plain text only, no markdown, no headings.',
      effort: 'low', maxTokens: 2000,
      schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
      prompt: `Book: «${b.title}»${b.author ? ` by ${b.author}` : ''}.\nPassage:\n«${text}»\n\n${ask}`,
    });
    const out = String((res && res.text) || '').trim();
    if (!out) throw new Error('empty');
    h = rdLiveHl(h);
    h.x[way] = out; // kept with the highlight even if he closed the reader: not paid for again
    save();
    if (rdState !== st || st.ex !== h.id || st.exWay !== way || $('rdPop').hidden) return;
    paint(show(out));
  } catch (e) {
    if (rdState !== st || st.ex !== h.id || st.exWay !== way) return;
    paint(`<p class="rd-err">${esc(e && e.message === 'empty' ? 'لم يكتب الذكاء الاصطناعي شرحاً. حاول مرة أخرى.' : AI.friendly(e))}</p>`);
  }
}
// «📝 مختصر»: from page … to page … (the book's numbers), the yellow highlights there, read one by one
const rdSumHls = (b, a, z) => b.hl.filter((h) => h.c === 's' && h.p >= a && h.p <= z).sort((x, y) => x.p - y.p || x.r[0][1] - y.r[0][1]);
function rdSumPop() {
  const st = rdState, b = rdBook();
  const bp = rdBookPage(b, st.cur) || st.cur;
  const pop = $('rdPop');
  pop.className = 'rd-pop rd-ex';
  pop.innerHTML = `<b class="rd-ex-h">📝 مختصر من تظليلك الرمادي</b>
    <span class="rd-inrow"><label class="field"><span>من صفحة</span><input type="number" id="rdSumA" inputmode="numeric" min="1" value="${bp}"></label><label class="field"><span>إلى صفحة</span><input type="number" id="rdSumZ" inputmode="numeric" min="1" value="${bp}"></label></span>
    <p class="note-text" id="rdSumN"></p>
    <div class="rd-ex-a" id="rdSumMsg"></div>
    <div class="btn-row"><button type="button" class="primary" data-rd="sumgo">اصنع المختصر</button><button type="button" class="ghost" data-rd="popx">إغلاق</button></div>`;
  pop.hidden = false;
  const count = () => {
    const off = b.rdOff || 0, a = parseInt(num($('rdSumA').value), 10), z = parseInt(num($('rdSumZ').value), 10);
    const n = a > 0 && z >= a ? rdSumHls(b, a + off, z + off).length : 0;
    $('rdSumN').textContent = !(a > 0 && z >= a) ? 'اكتب صفحتين، والأولى قبل الثانية.' : n ? `فيها ${plural(n, 'تظليل رمادي واحد', 'تظليلان رماديان', 'تظليلات رمادية', 'تظليلاً رمادياً')}.` : 'لا تظليل رمادي في هذه الصفحات.';
  };
  $('rdSumA').addEventListener('input', count); $('rdSumZ').addEventListener('input', count);
  count();
}
async function rdSumMake(el) {
  const st = rdState, b = rdBook();
  if (!b) return;
  const off = b.rdOff || 0, a = parseInt(num($('rdSumA').value), 10), z = parseInt(num($('rdSumZ').value), 10);
  const msg = (t, err) => { const m = $('rdSumMsg'); if (m) m.innerHTML = t ? `<p class="${err ? 'rd-err' : 'rd-wait-in'}">${err ? '' : '<span class="spin"></span> '}${esc(t)}</p>` : ''; };
  if (!(a > 0 && z >= a)) { msg('اكتب صفحتين، والأولى قبل الثانية.', true); return; }
  const hls = rdSumHls(b, a + off, z + off);
  if (!hls.length) { msg('لا تظليل رمادي في هذه الصفحات.', true); return; }
  if (hls.some((h) => !h.t) && !AI.on()) { msg('ليقرأ الذكاء الاصطناعي ما ظلّلته أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».', true); return; }
  el.disabled = true;
  const parts = [];
  let i = 0;
  for (const h of hls) {
    i++;
    const t = await rdRead(h, null, (x, err) => { if (err) msg(x, true); else if (x) msg(`يقرأ الذكاء الاصطناعي ${i} من ${hls.length}…`); });
    if (rdState !== st) return;
    if (!t) { if (el.isConnected) el.disabled = false; return; } // its error is written above; what was read is kept
    parts.push([h.p, t]);
  }
  const text = parts.map(([, t]) => t).join('\n\n');
  const sum = normalizeSum({ id: uid(), from: a, to: z, n: hls.length, text, at: Date.now() });
  rdLiveBook(b).sums.push(sum);
  save();
  if (el.isConnected) el.disabled = false;
  const m = $('rdSumMsg');
  if (m) m.innerHTML = `<p>✓ حُفظ المختصر في «المكتبة ← مختصرات».</p>`;
  const row = el.parentElement;
  if (row) row.innerHTML = `<button type="button" class="primary" data-rd="sumshow" data-v="${sum.id}">افتحه في «مختصرات»</button><button type="button" class="ghost" data-rd="popx">إغلاق</button>`;
}
async function rdToBenefit(id, el, lesson) {
  const st = rdState, h = rdHl(id), b = rdBook();
  if (!h || !b) return;
  // without Claude: an empty benefit at its page, his to write
  const text = AI.on() ? await rdRead(h, el) : '';
  if (AI.on() && !text) return;
  const title = AI.on() ? await rdBenTitle(h, text, el) : '';
  if (rdState !== st) return;
  rdBubbleHide(true);
  openLib('benefit', null, { bookId: b.id });
  ldraft.rdHl = { book: b.id, h: h.id };
  rdBenTopics([h]);
  if ($('lText')) $('lText').value = text;
  if (title && $('lTitle') && !$('lTitle').value.trim()) $('lTitle').value = title;
  const bp = rdBookPage(b, h.p);
  if ($('lPage')) $('lPage').value = bp;
  if (lesson && $('lText')) $('lText').value = `${text}\n\nالشرح:\n${lesson}`; // his choice «ب: الشرح تحت النص»
  rdBxAdd();
  if (!AI.on()) setTimeout(() => { if ($('lText')) $('lText').focus(); }, 80);
}
// (v286, his words «هل تقدر تضيف في انقله فائدة القدر على طلب الذكاء أن يعدل النص؟»): under «نص الفائدة» of a benefit
// that «انقله فائدة» opened, a box where he writes what the AI should change in the text; the text comes back edited in its
// place, and «↩ أرجعه» undoes each edit. Nothing is saved until he saves the benefit.
function rdBxAdd() {
  const t = $('lText');
  if (!AI.on() || !t || $('rdBx')) return;
  t.closest('.field').insertAdjacentHTML('afterend', `<div class="rd-bx" id="rdBx">
    <span class="rd-bx-h">✨ اطلب من الذكاء تعديل النص</span>
    <textarea id="rdBxQ" rows="2" dir="rtl" placeholder="مثلاً: احذف الإحالات بين المعقوفين، أو صحّح الأخطاء، أو اختصره في سطرين"></textarea>
    <div class="btn-row"><button type="button" class="primary" data-bx="go">عدّله</button><button type="button" class="ghost" data-bx="undo" hidden>↩ أرجعه كما كان</button></div>
    <p class="rd-bx-msg" id="rdBxMsg" hidden></p></div>`);
  ldraft.bxUndo = [];
  // (v304, his words «إذا ضغطته يحدث أو يغير العنوان، عنوان الفائدة، وبشكل أدق، فكأني أقول له ائتني بأدق»): under
  // «عنوان الفائدة», each press asks for a title more precise than the ones already given; «↩» brings the last one back.
  const ti = $('lTitle');
  if (ti && !$('rdTt')) ti.closest('.field').insertAdjacentHTML('afterend', `<div class="rd-tt" id="rdTt"><button type="button" class="ghost" data-tt="go">✨ عنوان أدق</button><button type="button" class="ghost" data-tt="undo" hidden>↩ العنوان السابق</button><span class="rd-bx-msg" id="rdTtMsg" hidden></span></div>`);
  ldraft.ttPast = [];
}
function rdTtSay(text, err, busy) {
  const m = $('rdTtMsg');
  if (!m) return;
  m.hidden = !text;
  m.className = `rd-bx-msg${err ? ' rd-err' : ''}`;
  m.innerHTML = text ? `${busy ? '<span class="spin"></span>' : ''}${esc(text)}` : '';
}
async function rdTtGo(el) {
  const ti = $('lTitle'), t = $('lText'), d = ldraft;
  if (!ti || !t) return;
  const text = t.value.trim(), cur = ti.value.trim();
  if (!text) { rdTtSay('نص الفائدة فارغ.', true); return; }
  const tried = [...new Set([...(d.ttPast || []), cur].filter(Boolean))];
  el.disabled = true;
  rdTtSay('يكتب الذكاء عنواناً أدق…', false, true);
  try {
    const res = await AI.ask({
      system: 'You title notes of benefits a reader takes from Arabic books.',
      effort: 'low', maxTokens: 300,
      schema: { type: 'object', additionalProperties: false, required: ['title'], properties: { title: { type: 'string' } } },
      prompt: `Give a short Arabic title (2 to 9 words) for this benefit, as a reader would title a note he took from the text.${tried.length ? ` It must be more precise than the titles below: name the exact point the text makes, not its general topic, and do not repeat any of them.\n\nTitles already given:\n${tried.map((x) => `- ${x}`).join('\n')}` : ''}\n\nNo quotation marks, no ending punctuation.\n\nThe text:\n${text.slice(0, 6000)}`,
    });
    const tt = String((res && res.title) || '').replace(/^[«"'\s]+|[»"'.،:\s]+$/g, '').trim().slice(0, 120);
    if (ldraft !== d || !$('lTitle')) return;
    if (!tt) { rdTtSay('لم يرجع الذكاء الاصطناعي عنواناً. جرّب مرة أخرى.', true); return; }
    d.ttPast.push(ti.value);
    ti.value = tt;
    ti.dispatchEvent(new Event('input', { bubbles: true }));
    const u = document.querySelector('[data-tt="undo"]');
    if (u) u.hidden = false;
    rdTtSay('');
  } catch (e) {
    if (ldraft === d) rdTtSay(AI.friendly(e), true);
  } finally { if (el.isConnected) el.disabled = false; }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-tt]');
  if (!el || !ldraft || !$('rdTt')) return;
  if (el.dataset.tt === 'go') { rdTtGo(el); return; }
  const ti = $('lTitle'), st = ldraft.ttPast || [];
  if (!ti || !st.length) return;
  ti.value = st.pop();
  ti.dispatchEvent(new Event('input', { bubbles: true }));
  el.hidden = !st.length;
  rdTtSay('');
});
function rdBxSay(text, err, busy) {
  const m = $('rdBxMsg');
  if (!m) return;
  m.hidden = !text;
  m.className = `rd-bx-msg${err ? ' rd-err' : ''}`;
  m.innerHTML = text ? `${busy ? '<span class="spin"></span>' : ''}${esc(text)}` : '';
}
async function rdBxGo(el) {
  const t = $('lText'), q = $('rdBxQ'), d = ldraft;
  if (!t || !q) return;
  const ask = q.value.trim(), text = t.value.trim();
  if (!ask) { rdBxSay('اكتب ما تريد أن يعدّله الذكاء في النص.', true); q.focus(); return; }
  if (!text) { rdBxSay('نص الفائدة فارغ.', true); return; }
  el.disabled = true;
  rdBxSay('يعدّل الذكاء الاصطناعي النص…', false, true);
  try {
    const res = await AI.ask({
      system: 'You edit Arabic text a reader took from a book, exactly as he asks and nothing more.',
      effort: 'low', maxTokens: 8000,
      schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string', description: 'the whole text after the edit' } } },
      prompt: `Apply this request of the reader to the text below, and change nothing he did not ask for (keep every other word, diacritic and punctuation mark as it is). Quranic verses stay between \u00ab﴿\u00bb and \u00ab﴾\u00bb; write the tanween fath on the letter before the alif (\u00abكتابًا\u00bb); write round brackets and quotation marks as \u00ab \u00bb. Return the whole text after the edit, with its line breaks.\n\nHis request:\n${ask}\n\nThe text:\n${text}`,
    });
    const out = rdGuil(String((res && res.text) || '').trim().replace(/\u0627\u064B/g, '\u064B\u0627'));
    if (ldraft !== d || !$('lText')) return; // the benefit was closed meanwhile
    if (!out) { rdBxSay('لم يرجع الذكاء الاصطناعي نصاً. جرّب طلباً آخر.', true); return; }
    if (out === text) { rdBxSay('لم يتغير شيء في النص.'); return; }
    d.bxUndo.push(t.value);
    t.value = out;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    q.value = '';
    const u = document.querySelector('[data-bx="undo"]');
    if (u) u.hidden = false;
    rdBxSay('✓ عُدّل النص. راجعه ثم احفظ الفائدة.');
  } catch (e) {
    if (ldraft === d) rdBxSay(AI.friendly(e), true);
  } finally { if (el.isConnected) el.disabled = false; }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-bx]');
  if (!el || !ldraft || !$('rdBx')) return;
  if (el.dataset.bx === 'go') { rdBxGo(el); return; }
  const t = $('lText'), st = ldraft.bxUndo || [];
  if (!t || !st.length) return;
  t.value = st.pop();
  t.dispatchEvent(new Event('input', { bubbles: true }));
  el.hidden = !st.length;
  rdBxSay('↩ أُرجع النص كما كان قبل آخر تعديل.');
});
// (v243, his words «هل تقدر تخلي الذكاء الاصطناعي يعنون الفوائد من نفسه إذا ضغطت اجعله فائدة» and «ب: نعم، وانشره مباشرة»):
// the benefit's title. A highlight has it from its reading; a text read before v243 asks Claude once for it from the
// text (no picture), and keeps it so it is not paid for again.
async function rdBenTitle(h, text, el) {
  if (h && h.tt) return h.tt;
  if (el) el.disabled = true;
  rdBusy('يكتب الذكاء الاصطناعي عنواناً للفائدة…');
  try {
    const res = await AI.ask({
      system: 'You title notes of benefits a reader takes from Arabic books.',
      effort: 'low', maxTokens: 300,
      schema: { type: 'object', additionalProperties: false, required: ['title'], properties: { title: { type: 'string' } } },
      prompt: `Give a short Arabic title (2 to 7 words) that names the main idea of this text, as a reader would title a note of a benefit he took from it; no quotation marks, no ending punctuation.\n\n${text.slice(0, 6000)}`,
    });
    const tt = String((res && res.title) || '').replace(/^[«"'\s]+|[»"'.،:\s]+$/g, '').trim().slice(0, 120);
    if (tt && h) { rdLiveHl(h).tt = tt; save(); }
    rdBusy('');
    return tt;
  } catch { rdBusy(''); return ''; } // no title: the benefit opens as before, his to title
  finally { if (el) el.disabled = false; }
}
// (v253, his words «هل يسهل وضع زر إذا فعلته ثم ضغطت على نصوص محددة اجتمعت كلها وفق ترتيبها في صفحاتها وقرأهما الذكاء فإذا
// طلبته نسخها أو إضافتها كفائدة كان للكل؟» and «ب: نعم، نفذ وانشر مباشرة»): «📎 اجمع» — while it is on, a tap on a highlight
// picks it (numbered in the order of the book: its page, then top to bottom) or drops it, over any pages; «انسخ نصها» and
// «انقلها فائدة» take them all, Claude reading those not read yet. Nothing ties them after (v250: each stroke stays its own),
// except the one benefit they are all marked with.
function rdGather(on) {
  const st = rdState;
  if (!st) return;
  const was = st.gather || [];
  st.gather = on ? [] : null;
  rdBubbleHide(); $('rdBubble').innerHTML = ''; // its busy line is not left to take the messages
  if (!$('rdFPanel').hidden) rdFPanel(false);
  for (const btn of document.querySelectorAll('#rdView [data-rd="gather"]')) btn.setAttribute('aria-pressed', String(!!on));
  new Set(was.map((id) => rdHl(id)).filter(Boolean).map((h) => h.p)).forEach(rdPaintHl);
  rdGatherBar();
}
const rdGatherOrd = () => {
  const st = rdState;
  if (!st || !st.gather) return [];
  // (v310, his words «تتلخبط أرقامي رغم أن التحديد رقم ٢ قبل»): by page, then by first line; two on one line (their
  // first rows overlapping by half a line) go right to left, as the line is read, not by a pixel of height between them
  const top = (h) => h.r.reduce((a, r) => (r[1] < a[1] || (r[1] === a[1] && r[0] > a[0]) ? r : a));
  return st.gather.map(rdHl).filter(Boolean).sort((a, b) => {
    if (a.p !== b.p) return a.p - b.p;
    const x = top(a), y = top(b), on = Math.min(x[1] + x[3], y[1] + y[3]) - Math.max(x[1], y[1]) > Math.min(x[3], y[3]) * 0.5;
    return on ? (y[0] + y[2]) - (x[0] + x[2]) : x[1] - y[1];
  }).map((h) => h.id);
};
function rdGatherTap(id) {
  const st = rdState, h = rdHl(id);
  if (!h) return;
  const i = st.gather.indexOf(id);
  if (i >= 0) st.gather.splice(i, 1); else st.gather.push(id);
  // the numbers of the pages it changes
  new Set([h.p, ...st.gather.map((x) => rdHl(x)).filter(Boolean).map((x) => x.p)]).forEach(rdPaintHl);
  rdGatherBar();
}
function rdGatherBar(busy, err) {
  const st = rdState, bar = $('rdGBar');
  if (!bar) return;
  if (!st || !st.gather) { bar.hidden = true; bar.innerHTML = ''; return; }
  const n = st.gather.length, b = rdBook();
  const hs = rdGatherOrd().map(rdHl);
  const pages = hs.length ? [...new Set(hs.map((h) => rdPageLabel(b, h.p)))] : [];
  bar.hidden = false;
  bar.innerHTML = `<span class="rd-gn"><b>📎 المختار: ${n || 'لا شيء بعد'}</b>${n ? '' : '<small>اضغط على التظليلات التي تريد جمعها</small>'}${pages.length ? `<small>${esc(pages.length > 1 ? `${pages[0]} إلى ${pages[pages.length - 1]}` : pages[0])}</small>` : ''}</span>
    <button type="button" data-rd="gcopy"${n ? '' : ' disabled'}><i>📋</i>انسخ نصها</button>
    <button type="button" class="go" data-rd="gben"${n ? '' : ' disabled'}><i>💡</i>انقلها فائدة</button>
    <button type="button" data-rd="gtg"${n ? '' : ' disabled'}><i>🏷</i>في موضوع</button>
    <button type="button" data-rd="gather" aria-label="أنهِ الجمع"><i>✕</i>أنهِ</button>
    ${busy ? `<div class="rd-busy${err ? ' rd-err' : ''}">${err ? '' : '<span class="spin"></span>'}${esc(busy)}</div>` : ''}`;
}
// the texts, in the order of the book; Claude reads, one after another, those not read yet
async function rdGatherText(el) {
  const st = rdState, ids = rdGatherOrd(), out = [];
  if (!ids.length) return null;
  const say = (t, err) => { if (rdState === st) rdGatherBar(t, err); };
  for (let k = 0; k < ids.length; k++) {
    const h = rdHl(ids[k]);
    if (!h) continue;
    const t = h.t || await rdRead(h, el, (x, err) => say(x && !err && ids.length > 1 ? `${x} (${k + 1} من ${ids.length})` : x, err));
    if (!t) return null;
    out.push(t);
  }
  return out.join('\n\n');
}
async function rdGatherCopy(el) {
  const st = rdState;
  const text = await rdGatherText(el);
  if (!text || rdState !== st) return;
  try { await navigator.clipboard.writeText(text); rdGather(false); rdMsg('نُسخ نصها كلها بترتيبها في الكتاب'); }
  catch { rdGatherBar('تعذّر النسخ. انقلها فائدة وانسخها منها.', true); }
}
async function rdGatherBen(el) {
  const st = rdState, b = rdBook(), ids = rdGatherOrd();
  if (!b || !ids.length) return;
  const hs = ids.map(rdHl);
  const text = AI.on() ? await rdGatherText(el) : '';
  if (AI.on() && !text) return;
  if (rdState !== st) return;
  let title = '';
  if (AI.on()) {
    if (hs.length === 1) title = hs[0].tt || '';
    if (!title) { rdGatherBar('يكتب الذكاء الاصطناعي عنواناً للفائدة…'); title = await rdBenTitle(hs.length === 1 ? hs[0] : null, text, el); }
  }
  if (rdState !== st) return;
  rdGather(false);
  openLib('benefit', null, { bookId: b.id });
  ldraft.rdHl = { book: b.id, h: ids };
  rdBenTopics(hs);
  if ($('lText')) $('lText').value = text;
  if (title && $('lTitle') && !$('lTitle').value.trim()) $('lTitle').value = title;
  const bp = rdBookPage(b, hs[0].p);
  if ($('lPage')) $('lPage').value = bp;
  rdBxAdd();
  if (!AI.on()) setTimeout(() => { if ($('lText')) $('lText').focus(); }, 80);
}
// called when a benefit opened from a highlight is saved (library.js): the 💡 stands by its lines
function rdLinked(link, benId) {
  const b = getBook(link.book);
  const hs = b ? [].concat(link.h).map((id) => b.hl.find((x) => x.id === id)).filter(Boolean) : []; // (v253) «اجمع» links all it gathered
  if (!hs.length || !getBenefit(benId)) return;
  for (const h of hs) h.ben = benId;
  save();
  if (rdState && rdState.id === b.id) { rdState.sel = ''; new Set(hs.map((h) => h.p)).forEach(rdPaintHl); rdHeadShow(); rdPanelShow(); }
}

// ---------- the benefits of the page on the screen (beside it on a tablet or an open Fold, over it on a phone) ----------
function rdPageBens(b, p) {
  const bp = rdBookPage(b, p);
  const ids = new Set(b.hl.filter((h) => h.p === p && h.ben).map((h) => h.ben));
  return benefitsOf(b.id).filter((f) => ids.has(f.id) || (bp !== '' && f.page === bp)).sort((a, c) => a.created - c.created);
}
function rdPanelShow() {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const list = rdPageBens(b, st.cur), bp = rdBookPage(b, st.cur);
  $('rdPanel').innerHTML = `<div class="rd-panel-head"><b>💡 فوائد هذه الصفحة</b><button type="button" class="ghost" data-rd="panel">إخفاء</button></div>
    ${list.length ? list.map((f) => `<button type="button" class="bk-ben" data-rd="openben" data-v="${f.id}"><span class="ben-head"><b>${esc(f.title || 'فائدة')}</b>${f.page !== '' ? `<small>صفحة ${f.page}</small>` : ''}</span>${benBody(f)}</button>`).join('')
      : `<p class="note-text">لا فوائد في ${bp ? `ص ${bp}` : 'هذه الصفحة'} بعد. ظلّل نصاً ثم «انقله فائدة».</p>`}`;
  $('rdView').classList.toggle('rd-panel-on', st.panel);
}
function rdPanelToggle() {
  const st = rdState;
  st.panel = !st.panel;
  if (innerWidth >= 700) rdKeep('mahami-rdpanel', st.panel ? '1' : '0'); // beside the page it stays as he leaves it; over it, only when asked
  rdPanelShow();
}

// a benefit opened from the reader was saved, changed or deleted: its 💡 and the page's benefits follow
document.addEventListener('close', (e) => {
  if (!rdState || !e.target || e.target.id !== 'libSheet') return;
  const b = rdBook();
  if (!b) return;
  for (const p of new Set(b.hl.map((h) => h.p))) rdPaintHl(p);
  rdHeadShow(); rdPanelShow();
}, true);

// ---------- «✨ اسأل» (v229): his words «خانة للذكاء الاصطناعي موجودة بلا تحديث يجيب على سؤالي الذي يطرأ، وكذلك يمكنه تلخيص وشرح
// نطاق من الصفحات وأسائله عنها». A panel under the pages that stays open while he reads (the pages scroll above it):
//  «سؤال»: Claude sees the page he is on (a picture of it) and answers from it, or from what it knows, saying which;
//  «صفحات»: from page … to page … (the book's numbers), «لخّصها» or «اشرحها» (20 pages at most), then his questions about them.
// All kept with the book (b.ask), so nothing is paid for twice: «q» the questions, «r» the ranges (file pages a–z, the way k,
// the text t, Claude's own notes n of what the pages say, used to answer his questions without reading the pages again, c the talk)
const RD_ASK_MAX = 20;
function normalizeAsk(x) {
  const qa = (m) => ({ q: String(m.q), a: String(m.a), at: Number(m.at) || 0 });
  const q = (x && Array.isArray(x.q) ? x.q : []).filter((m) => m && m.id && m.q && m.a).slice(-60).map((m) => ({ id: String(m.id), p: Math.max(1, Math.round(Number(m.p) || 1)), ...qa(m) }));
  const r = (x && Array.isArray(x.r) ? x.r : []).filter((m) => m && m.id && m.t).slice(-30).map((m) => ({ id: String(m.id), a: Math.max(1, Math.round(Number(m.a) || 1)), z: Math.max(1, Math.round(Number(m.z) || 1)), k: m.k === 'e' ? 'e' : 's', t: String(m.t), n: String(m.n || ''), at: Number(m.at) || 0, c: (Array.isArray(m.c) ? m.c : []).filter((c) => c && c.q && c.a).slice(-30).map(qa) }));
  return { q, r };
}
const rdAskWay = { s: 'ملخص', e: 'شرح' };
const rdPara = (t) => esc(t).split(/\n+/).filter((x) => x.trim()).map((x) => `<p>${x}</p>`).join('');
const rdPgName = (b, p) => { const n = rdBookPage(b, p); return n ? `صفحة ${n}` : `صفحة ${p} في الملف`; };
const rdRangeName = (b, x) => (x.a === x.z ? rdPgName(b, x.a) : `${rdPgName(b, x.a).replace(' في الملف', '')} إلى ${rdPgName(b, x.z).replace('صفحة ', '')}`);
// a page as a picture for Claude (not the one on the screen: its colours and size are his)
async function rdPageJpeg(p) {
  const page = await rdState.doc.getPage(p);
  const vp1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: 1300 / vp1.width });
  const cv = document.createElement('canvas');
  cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return cv.toDataURL('image/jpeg', 0.8).split(',')[1];
}
function rdAskToggle(on) {
  const st = rdState, box = $('rdAsk');
  if (!st || !box) return;
  if (!st.ask) st.ask = { tab: 'q', open: '' };
  box.hidden = on === undefined ? !box.hidden : !on;
  $('rdView').classList.toggle('rd-ask-on', !box.hidden);
  if (!box.hidden) { rdBubbleHide(); rdAskShow(); }
  for (const btn of document.querySelectorAll('#rdView [data-rd="ask"]')) btn.setAttribute('aria-pressed', String(!box.hidden));
}
function rdAskShow(keepIn) {
  const st = rdState, b = rdBook(), box = $('rdAsk');
  if (!st || !b || !box || box.hidden) return;
  const A = b.ask, tab = st.ask.tab;
  const typed = keepIn && $('rdAskIn') ? $('rdAskIn').value : '';
  const head = `<div class="rd-ask-h"><b>✨ اسأل عن «${esc(b.title)}»</b><button type="button" class="icon-btn" data-rd="askx" aria-label="أغلق">✕</button></div>
    <div class="seg"><button type="button" data-rd="asktab" data-v="q" aria-pressed="${tab === 'q'}">سؤال</button><button type="button" data-rd="asktab" data-v="r" aria-pressed="${tab === 'r'}">صفحات</button></div>`;
  let body = '';
  if (tab === 'q') {
    const log = A.q.slice(-20).map((m) => `<div class="rd-chat-q">${esc(m.q)}<small> | ${esc(rdPgName(b, m.p))}</small></div><div class="rd-chat-a">${rdPara(m.a)}</div>`).join('');
    body = `<p class="note-text rd-ask-note" id="rdAskNote">يجيب من صفحتك الآن (${esc(rdPgName(b, st.cur))})، وما ليس فيها يجيب عنه من علمه ويقول ذلك.</p>
      <div class="rd-ask-log" id="rdAskLog">${log || '<p class="note-text">اسأله ما يطرأ لك وأنت تقرأ.</p>'}</div>
      <div class="rd-chat-msg" id="rdAskMsg"></div>
      <span class="rd-inrow"><textarea id="rdAskIn" rows="2" placeholder="اكتب سؤالك…"></textarea><button type="button" class="primary" data-rd="askgo">أرسل</button></span>`;
  } else {
    const x = A.r.find((m) => m.id === st.ask.open);
    const bp = rdBookPage(b, st.cur) || st.cur;
    const past = A.r.slice().reverse().filter((m) => !x || m.id !== x.id).slice(0, 8);
    body = `<div class="rd-ask-range"><span>من صفحة</span><input type="number" id="rdAskA" inputmode="numeric" min="1" value="${x ? rdBookPage(b, x.a) || x.a : bp}" aria-label="من صفحة" data-novoice><span>إلى</span><input type="number" id="rdAskZ" inputmode="numeric" min="1" value="${x ? rdBookPage(b, x.z) || x.z : bp}" aria-label="إلى صفحة" data-novoice>
      <button type="button" class="primary" data-rd="askr" data-v="s">لخّصها</button><button type="button" class="primary" data-rd="askr" data-v="e">اشرحها</button></div>
      <p class="note-text">يقرأ الصفحات صوراً، فكل صفحة تُحسب من رصيد مفتاحك، والحد ${RD_ASK_MAX} صفحة في المرة. وما كتبه يُحفظ مع الكتاب فلا يُدفع ثانية.</p>
      <div class="rd-chat-msg" id="rdAskMsg"></div>
      ${x ? `<div class="rd-ask-log" id="rdAskLog"><div class="rd-chat-a"><b>${rdAskWay[x.k]} ${esc(rdRangeName(b, x))}</b>${rdPara(x.t)}</div>
        ${x.c.map((m) => `<div class="rd-chat-q">${esc(m.q)}</div><div class="rd-chat-a">${rdPara(m.a)}</div>`).join('')}</div>
        <span class="rd-inrow"><textarea id="rdAskIn" rows="2" placeholder="اسأله عن هذه الصفحات…"></textarea><button type="button" class="primary" data-rd="askgo">أرسل</button></span>` : ''}
      ${past.length ? `<div class="rd-ask-past"><small>ما سألته قبل:</small>${past.map((m) => `<button type="button" class="chip" data-rd="askopen" data-v="${m.id}">${rdAskWay[m.k]} ${esc(rdRangeName(b, m))}</button>`).join('')}</div>` : ''}`;
  }
  box.innerHTML = head + body;
  if (typed && $('rdAskIn')) $('rdAskIn').value = typed;
  const log = $('rdAskLog');
  if (log) log.scrollTop = tab === 'r' && !st.ask.toEnd ? 0 : log.scrollHeight;
  st.ask.toEnd = false;
}
// the page he is on, as he scrolls
function rdAskNoteShow() {
  const st = rdState, b = rdBook(), n = $('rdAskNote');
  if (st && b && n) n.textContent = `يجيب من صفحتك الآن (${rdPgName(b, st.cur)})، وما ليس فيها يجيب عنه من علمه ويقول ذلك.`;
}
const rdAskSay = (t, err) => { const m = $('rdAskMsg'); if (m) m.innerHTML = t ? `<p class="${err ? 'rd-err' : 'rd-wait-in'}">${err ? '' : '<span class="spin"></span> '}${esc(t)}</p>` : ''; };
const RD_ASK_SYS = 'You are a patient teacher helping a reader with an Arabic book (often Islamic and scholarly works). Write clear Modern Standard Arabic, plain text only (no markdown, no headings with #). Be faithful: keep apart what the book says from what you add, and never invent what the pages do not say.';
async function rdAskSend(el) {
  const st = rdState, b = rdBook(), inp = $('rdAskIn');
  if (!st || !b || !inp) return;
  const q = inp.value.trim();
  if (!q) { inp.focus(); return; }
  if (!AI.on()) { rdAskSay('ليجيبك الذكاء الاصطناعي أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».', true); return; }
  const tab = st.ask.tab, x = tab === 'r' ? b.ask.r.find((m) => m.id === st.ask.open) : null;
  if (tab === 'r' && !x) return;
  el.disabled = true;
  rdAskSay('يكتب الذكاء الاصطناعي جوابه…');
  const book = `Book: «${b.title}»${b.author ? ` by ${b.author}` : ''}.`;
  try {
    let res;
    const schema = { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } };
    if (x) {
      const prev = x.c.slice(-6).map((m) => `Reader: ${m.q}\nYou: ${m.a}`).join('\n\n');
      res = await AI.ask({ system: RD_ASK_SYS, effort: 'low', maxTokens: 2500, schema,
        prompt: `${book}\nPages ${rdRangeName(b, x)}.\nYour detailed notes of what these pages say:\n${x.n || '(none)'}\n\nYour ${x.k === 'e' ? 'explanation' : 'summary'} of them:\n${x.t}\n${prev ? `\nThe conversation so far:\n${prev}\n` : ''}\nReader's question about these pages: ${q}\n\nAnswer briefly. If your notes do not settle it, say that the answer is not in what you noted of these pages before answering from your own knowledge.` });
    } else {
      const p = st.cur, img = await rdPageJpeg(p);
      if (rdState !== st) return;
      const prev = b.ask.q.slice(-4).map((m) => `Reader (at ${rdPgName(b, m.p)}): ${m.q}\nYou: ${m.a}`).join('\n\n');
      res = await AI.ask({ system: RD_ASK_SYS, effort: 'low', maxTokens: 2500, schema,
        prompt: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img } },
          { type: 'text', text: `${book}\nThe image is the page he is reading now (${rdPgName(b, p)}).${prev ? `\nHis earlier questions:\n${prev}\n` : ''}\nHis question: ${q}\n\nAnswer briefly. Answer from this page when it answers the question, and then say in a last short line which part of the page you relied on; when the page does not answer it, begin with «ليس في هذه الصفحة جوابه، ومن علمي:» and answer from your own knowledge.` }] });
      if (!String((res && res.text) || '').trim()) throw new Error('empty');
      const lb = rdLiveBook(b);
      lb.ask.q.push({ id: uid(), p, q, a: String(res.text).trim(), at: Date.now() });
      if (lb.ask.q.length > 60) lb.ask.q = lb.ask.q.slice(-60);
    }
    const a = String((res && res.text) || '').trim();
    if (!a) throw new Error('empty');
    if (x) { const lx = rdLiveBook(b).ask.r.find((m) => m.id === x.id) || x; lx.c.push({ q, a, at: Date.now() }); if (lx.c.length > 30) lx.c = lx.c.slice(-30); }
    save();
    if (rdState !== st) return;
    st.ask.toEnd = true;
    rdAskShow();
  } catch (e) {
    if (el.isConnected) el.disabled = false;
    rdAskSay(e && e.message === 'empty' ? 'لم يكتب الذكاء الاصطناعي جواباً. حاول مرة أخرى.' : AI.friendly(e), true);
  }
}
async function rdAskRange(k, el) {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const off = b.rdOff || 0, A = parseInt(num($('rdAskA').value), 10), Z = parseInt(num($('rdAskZ').value), 10);
  const a = A + off, z = Z + off;
  if (!(A > 0 && Z >= A)) { rdAskSay('اكتب صفحتين، والأولى قبل الثانية.', true); return; }
  if (a < 1 || z > st.n) { rdAskSay('هذه الصفحات ليست كلها في الملف.', true); return; }
  if (z - a + 1 > RD_ASK_MAX) { rdAskSay(`الحد ${RD_ASK_MAX} صفحة في المرة.`, true); return; }
  const old = b.ask.r.find((m) => m.a === a && m.z === z && m.k === k);
  if (old) { st.ask.open = old.id; rdAskShow(); return; } // kept: not paid for again
  if (!AI.on()) { rdAskSay('ليقرأ الذكاء الاصطناعي الصفحات أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».', true); return; }
  for (const btn of document.querySelectorAll('#rdAsk [data-rd="askr"]')) btn.disabled = true;
  const again = () => { for (const btn of document.querySelectorAll('#rdAsk [data-rd="askr"]')) btn.disabled = false; };
  try {
    const imgs = [];
    for (let p = a; p <= z; p++) {
      rdAskSay(`يجهّز الصفحات ${p - a + 1} من ${z - a + 1}…`);
      imgs.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await rdPageJpeg(p) } });
      if (rdState !== st) return;
    }
    rdAskSay(`يقرأ الذكاء الاصطناعي ${plural(z - a + 1, 'صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة')} ويكتب…`);
    const want = k === 'e'
      ? 'Explain these pages in plain, simple Arabic for a thoughtful general reader: what the author argues and means, step by step in the order of the pages, in short paragraphs; clarify difficult terms briefly where they occur. Do not add opinions or rulings the pages do not state.'
      : 'Summarise these pages in Arabic: their main ideas in the order of the pages, as short numbered points written «١- …» each on its own line, faithful to the author. Do not add opinions or rulings the pages do not state.';
    const res = await AI.ask({ system: RD_ASK_SYS, effort: 'low', maxTokens: 12000,
      schema: { type: 'object', additionalProperties: false, required: ['text', 'notes'], properties: { text: { type: 'string', description: 'what the reader asked for' }, notes: { type: 'string', description: 'detailed notes of what each page says, page by page, faithful and specific (claims, evidence, examples, names, terms), to answer later questions without the pages' } } },
      prompt: [...imgs, { type: 'text', text: `Book: «${b.title}»${b.author ? ` by ${b.author}` : ''}.\nThe images are the book's pages ${rdRangeName(b, { a, z })}, in order.\n\n${want}\n\nAlso write «notes»: detailed notes of what each page says, page by page (headed with its page), for answering the reader's later questions about these pages.` }] });
    const t = String((res && res.text) || '').trim();
    if (!t) throw new Error('empty');
    const x = { id: uid(), a, z, k, t, n: String(res.notes || '').trim(), at: Date.now(), c: [] };
    const lb = rdLiveBook(b);
    lb.ask.r.push(x);
    if (lb.ask.r.length > 30) lb.ask.r = lb.ask.r.slice(-30);
    save();
    if (rdState !== st) return;
    st.ask.open = x.id;
    rdAskShow();
  } catch (e) {
    again();
    rdAskSay(e && e.message === 'empty' ? 'لم يكتب الذكاء الاصطناعي شيئاً. حاول مرة أخرى.' : AI.friendly(e), true);
  }
}

// ---------- «🎨 الألوان» (v229): his words «ألوان لصفحات pdf أكثر هدوءًا». The colour lies over the page (the text darker
// with it, as on paper); «ليلي هادئ» turns the page dark and its text light. For this device, as the writing pages' colours
const RD_THEMES = [['w', 'أبيض', '#ffffff'], ['i', 'عاجي', '#fbf6e9'], ['c', 'كريمي', '#f6ecd4'], ['s', 'رملي', '#efe3c8'], ['g', 'أخضر ورقي', '#e6efdd'], ['b', 'رمادي مزرق', '#e4e9ee'], ['n', 'ليلي هادئ', '#2b2b2b'], ['k', 'أسود', '#000000'], ['h', 'بني ليلي', '#1e1813']];
function rdThemeSet(k) {
  const d = $('rdView'), t = RD_THEMES.find(([x]) => x === k) || RD_THEMES[0];
  if (!d) return;
  d.dataset.th = t[0];
  d.style.setProperty('--rd-tint', t[2]);
  // «الأخضر فوق يبقى» (v275): on «أسود» the phone's top bar follows the page, not the app's green; closing restores it
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && t[0] === 'k') meta.content = '#000000';
  else if (typeof applyTheme === 'function') applyTheme();
  rdStatusBar(t[0] === 'k');
}
// v276 (his choice «أ: أسود والساعة ظاهرة»): in the Android app the phone's bar is set by the app itself, so ask it; '' = the app's green
function rdStatusBar(black) {
  try { if (window.WaiNative && typeof WaiNative.statusBar === 'function') WaiNative.statusBar(black ? '#000000' : ''); } catch (e) {}
}
// «الطبقة الدافئة» (v238, his choice «أ» with «لا تجعل اشتدادها تلقائيا وإنما أنا أفعل فتحفظ على ما فعلت»): an amber veil over
// the whole reader that takes out some blue light; its strength is his choice alone, kept on this device; it never changes by itself
const RD_WARM = [['0', 'بلا'], ['1', 'خفيفة'], ['2', 'متوسطة'], ['3', 'قوية']];
function rdWarmSet(k) {
  const d = $('rdView');
  if (!d) return;
  let w = $('rdWarm');
  if (!w) { w = document.createElement('div'); w.id = 'rdWarm'; w.className = 'rd-warm'; w.setAttribute('aria-hidden', 'true'); d.append(w); }
  d.dataset.warm = RD_WARM.some(([x]) => x === k) ? k : '0';
}
// «🔅 خفت» (v265, his choice «د: أ و ج معاً» after «هل يمكن إضافة خفت أكبر مع وضوح القراءة؟»): a dark veil over the whole
// reader at the strength he picks (never by itself), on top of any page colour and the warm layer; kept on this device
const RD_DIM = [['0', 'بلا'], ['1', '٢٠٪'], ['2', '٤٠٪'], ['3', '٦٠٪']];
function rdDimSet(k) {
  const d = $('rdView');
  if (!d) return;
  let w = $('rdDim');
  if (!w) { w = document.createElement('div'); w.id = 'rdDim'; w.className = 'rd-dim'; w.setAttribute('aria-hidden', 'true'); d.append(w); }
  d.dataset.dim = RD_DIM.some(([x]) => x === k) ? k : '0';
}
function rdThemePop() {
  const cur = rdKeep('mahami-rdtheme') || 'w', pop = $('rdPop');
  pop.className = 'rd-pop';
  pop.innerHTML = `<b class="rd-ex-h">🎨 لون الصفحات</b>
    <div class="rd-ths">${RD_THEMES.map(([k, n, c]) => `<button type="button" data-rd="theme" data-v="${k}" aria-pressed="${k === cur}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>
    <b class="rd-ex-h">🌅 الطبقة الدافئة</b>
    <div class="chips rd-warms">${RD_WARM.map(([k, n]) => `<button type="button" class="chip" data-rd="warm" data-v="${k}" aria-pressed="${k === (rdKeep('mahami-rdwarm') || '0')}">${n}</button>`).join('')}</div>
    <b class="rd-ex-h">🔅 خفت</b>
    <div class="chips rd-warms">${RD_DIM.map(([k, n]) => `<button type="button" class="chip" data-rd="dim" data-v="${k}" aria-pressed="${k === (rdKeep('mahami-rddim') || '0')}">${n}</button>`).join('')}</div>
    <p class="note-text explain">الطبقة الدافئة تخفّف الضوء الأزرق، والخفت يعتّم الشاشة كلها. يتذكّر هذا الجهاز اختيارك، ولا يغيّر ملف الكتاب.</p>
    <button type="button" class="ghost" data-rd="popx">إغلاق</button>`;
  pop.hidden = false;
}

// ---------- «🎯 تركيز» (v229): his words «أن تبقى الصفحة وحدها ظاهرة بكامل الشاشة مع مؤقت نفس الذي في كتاباتي».
// The head, the tools, the side panel and «اسأل» go; the screen is the phone's whole screen where it allows it; two small
// buttons stay at the foot: the timer of «مؤلفاتي» itself (the same one: started here or there, it is one) and «✕» to come back.
// Its time is a session «القراءة: «الكتاب»» in «وقت التركيز»
function rdFocus(on) {
  const d = $('rdView');
  if (!d || !rdState) return;
  rdState.focus = on;
  d.classList.toggle('rd-focus', on);
  rdFPanel(false);
  rdBubbleHide();
  rdPopHide();
  $('rdTmPop').hidden = true;
  try {
    if (on && !document.fullscreenElement && d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch {}
  wrTmShow();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && rdState && rdState.focus) rdFocus(false); });
function rdTmPop() {
  const p = $('rdTmPop');
  if (!p.hidden) { p.hidden = true; return; }
  p.innerHTML = wrTmPopHTML().replace(/data-wtm=/g, 'data-rd="tm" data-v=').replace('id="wrTmMin"', 'id="rdTmMin"');
  p.hidden = false;
}
function rdTm(v) {
  const b = rdBook();
  if (v === 'own') { const m = Math.round(num(($('rdTmMin') || {}).value || '')); if (!(m >= 1 && m <= 600)) { toast('اكتب الدقائق، مثل: ٢٥'); return; } v = String(m); }
  const fresh = !wrTmS && /^\d+$/.test(v);
  $('rdTmPop').hidden = true;
  if (fresh && b) { // (v236) a session begins: «قبل القراءة»; (v300) the timer starts on «ابدأ»; the answers are optional
    rdSess({ id: b.id, from: rdBookPage(b, rdState.cur), pre: ['', ''], wait: v });
    rdPrePop();
    return;
  }
  wrTm(v, { what: 'القراءة', label: b ? b.title : '', bk: b ? b.id : '', daily: 'read' });
  rdDuringShow();
}

// ---------- the reading session's questions on the reader's timer (v236): his words «ما قبل القراءة تظهر أثناء تفعيل
// المؤقت، وما بعدها تظهر بعد الانتهاء، وإنجاز جلسة القراءة بطاقته كما هي», and his choice «مؤقت القارئ». When its timer
// starts: «قبل القراءة» (١ and ٢ of the card at the top of «اليوم»); while it runs: «أثناء القراءة» (٣ to ٥) a small line;
// when it ends (or is ended): «بعد الجلسة» (٦ and ٧) with the pages from where it started to where he is. All of it one
// entry in the book's tab «بعد الجلسة»; the card after crossing the reading task does not ask ٦ and ٧ again that day.
// The session waits in this device (mahami-rdsess) if the app closes: its questions come when this book's reader opens.
const rdSess = (v) => { if (v === undefined) { try { return JSON.parse(rdKeep('mahami-rdsess') || 'null'); } catch { return null; } } if (v) rdKeep('mahami-rdsess', JSON.stringify(v)); else { try { localStorage.removeItem('mahami-rdsess'); } catch {} } return v; };
const rdQLabel = (n, q, x) => `${n}- ${esc(q)}${x ? ` <small>– ${esc(x)}</small>` : ''}`;
function rdPrePop() {
  const s = rdSess(), pop = $('rdPop');
  if (!s || !pop) return;
  pop.className = 'rd-pop rd-rem';
  pop.innerHTML = `<b class="rd-ex-h">قبل القراءة</b>
    <div class="rd-remf">${rdPre().map(([q, x], i) => `<label class="field"><span>${rdQLabel('١٢'[i], q, x)}</span><textarea id="rdPre${i}" rows="2" dir="rtl">${esc(s.pre[i] || '')}</textarea></label>`).join('')}</div>
    <div class="btn-row"><button type="button" class="primary" data-rd="presave">ابدأ القراءة والمؤقت</button><button type="button" class="ghost" data-rd="prenot">لا أقرأ الآن</button></div>`;
  pop.dataset.req = '1'; pop.hidden = false;
  setTimeout(() => { const x = $('rdPre0'); if (x) x.focus(); }, 50);
}
function rdPreSave() {
  const s = rdSess();
  if (s) {
    s.pre = [0, 1].map((i) => ($(`rdPre${i}`) ? $(`rdPre${i}`).value.trim() : ''));
    const v = s.wait; delete s.wait; s.t = Date.now(); rdSess(s);
    const b = rdBook();
    if (v && !wrTmS) wrTm(v, { what: 'القراءة', label: b ? b.title : '', bk: b ? b.id : '', daily: 'read' });
  }
  rdPopHide(true);
  rdDuringShow();
}
// «أثناء القراءة» while the timer of this book's session runs: his words «أقترح تصير قائمة في مربع لا يمتدد وتظهر
// الأفكار على شكل نقاط وزر للصفحة» and «جميل نفذ» after its picture: a box of a fixed size, the three questions, the
// points he writes (each with its page, scrolled inside the box), a field and «＋ ص N» adding one; folded to its head
// (kept per device, mahami-rdbox); the points go with the session into «بعد الجلسة»
function rdDuringShow() {
  const el = $('rdDuring'), s = rdSess();
  if (!el) return;
  const on = !!(rdState && s && s.id === rdState.id && !s.end && wrTmS && wrTmS.what === 'القراءة');
  el.hidden = !on;
  if (!on) return;
  const fold = rdKeep('mahami-rdbox') === '0', pts = s.pts || [];
  el.classList.toggle('fold', fold);
  el.innerHTML = `<div class="rdb-h"><b>أثناء القراءة${pts.length ? ` (${pts.length})` : ''}</b><button type="button" data-rd="boxfold">${fold ? '▴ افتحه' : '▾ طيّه'}</button></div>
    ${fold ? '' : `<div class="rdb-qs">${RM_SECS[1][1].map(([q]) => esc(q)).join(' | ')}</div>
    <ul class="rdb-l">${pts.length ? pts.map((x, i) => `<li data-rd="boxpt" data-v="${i}" class="${rdState.boxEd === i ? 'on' : ''}">${esc(x.t)}${x.p !== '' ? ` <small>ص ${x.p}</small>` : ''}</li>`).join('') : '<li class="rdb-none">اكتب الفكرة أو الدليل أو ما لم تفهمه، ثم اضغط زر الصفحة.</li>'}</ul>
    <div class="rdb-in"><textarea id="rdBoxIn" rows="1" placeholder="${rdState.boxEd !== undefined ? 'عدّل النقطة، أو امسحها لتحذفها' : 'اكتب نقطة…'}" dir="rtl" autocomplete="off">${rdState.boxEd !== undefined && pts[rdState.boxEd] ? esc(pts[rdState.boxEd].t) : ''}</textarea><button type="button" data-rd="boxadd" id="rdBoxAdd"></button></div>`}`;
  rdBoxPage();
  rdBoxFit();
  const l = el.querySelector('.rdb-l'); if (l) l.scrollTop = l.scrollHeight;
}
// the point being written shows whole: the field grows with its lines (up to 5), then scrolls
function rdBoxFit() {
  const x = $('rdBoxIn');
  if (!x) return;
  x.style.height = 'auto';
  x.style.height = Math.min(x.scrollHeight + 2, parseFloat(getComputedStyle(x).lineHeight) * 5 + 18) + 'px';
}
function rdBoxPage() {
  const btn = $('rdBoxAdd'), b = rdBook();
  if (!btn || !b || !rdState) return;
  const n = rdBookPage(b, rdState.cur);
  btn.textContent = rdState.boxEd !== undefined ? '✓ عدّلها' : n ? `＋ ص ${n}` : '＋ أضف';
}
function rdBoxAdd() {
  const s = rdSess(), inp = $('rdBoxIn'), b = rdBook();
  if (!s || !inp || !b) return;
  const t = inp.value.trim(), ed = rdState.boxEd;
  s.pts = s.pts || [];
  if (ed !== undefined && s.pts[ed]) { if (t) s.pts[ed].t = t; else s.pts.splice(ed, 1); delete rdState.boxEd; } // (its page stays)
  else if (!t) { inp.focus(); return; }
  else s.pts.push({ t, p: rdBookPage(b, rdState.cur) });
  rdSess(s);
  rdDuringShow();
  setTimeout(() => { const x = $('rdBoxIn'); if (x) x.focus(); }, 30);
}
// the timer ended (wrTmDone in writing.js): «بعد الجلسة» now if this book is open, or when it opens
function rdTmEnded(was, full) {
  const s = rdSess();
  if (!s || !was || was.what !== 'القراءة') return;
  if (Date.now() - s.t < 60000) { rdSess(null); rdDuringShow(); return; } // started and ended at once: no session
  s.end = Date.now(); s.full = !!full; rdSess(s);
  rdDuringShow();
  if (rdState && rdState.id === s.id) rdPostPop();
}
function rdPostPop() {
  const s = rdSess(), b = rdBook(), pop = $('rdPop');
  if (!s || !b || s.id !== b.id || !pop) return;
  const to = rdBookPage(b, rdState.cur);
  const pg = (id, k, v) => `<label class="field"><span>${k}</span><input type="text" inputmode="numeric" id="${id}" class="num-in" value="${v === '' ? '' : digitsOut(String(v))}" data-novoice autocomplete="off"></label>`;
  pop.className = 'rd-pop rd-rem';
  pop.innerHTML = `<b class="rd-ex-h">بعد الجلسة</b>
    <div class="rd-remf"><div class="rn-pgs">${pg('rdPostFrom', 'من صفحة', s.from)}${pg('rdPostTo', 'إلى صفحة', to)}</div>
    ${RN_QS.map(([q, x], i) => `<label class="field"><span>${rdQLabel('٦٧'[i], q, x)}</span><textarea id="rdPost${i}" rows="3" dir="rtl">${esc((s.ans || [])[i] || '')}</textarea></label>`).join('')}</div>
    ${(s.pts || []).length ? `<p class="note-text">ومعها نقاطك أثناء القراءة: ${(s.pts || []).length}</p>` : ''}
    <p class="note-text explain">تُحفظ في تبويب «بعد الجلسة» في صفحة الكتاب، مع جوابيك «قبل القراءة».</p>
    ${s.full && Date.now() - s.end < 1800000 ? `<div class="rd-ext"><span>أو مدّد الجلسة:</span>${RD_EXT.map((m) => `<button type="button" class="chip" data-rd="ext" data-v="${m}">${wrNum(m)} د</button>`).join('')}</div>` : ''}
    <div class="btn-row"><button type="button" class="primary" data-rd="postsave">احفظ</button></div>`;
  pop.dataset.req = '1'; pop.hidden = false;
}
// (v242, his words «إذا انتهى وقت القراءة المقرر اجعل من ضمن الخيارات تمديد الجلسة»: when the time set ran out, not
// when it was ended early) the same session goes on: the timer starts again for the minutes picked, its points and
// «قبل القراءة» stay, and «بعد الجلسة» comes when it ends. (Offered while the time has just run out: not for a timer
// that ended while the app was closed long ago.) Each run of the timer is its own time in «وقت التركيز».
const RD_EXT = [5, 10, 15, 25];
function rdExtend(v) {
  const s = rdSess(), b = rdBook(), m = Number(v);
  if (!s || !b || s.id !== b.id || wrTmS || !(m >= 1)) return;
  s.ans = [0, 1].map((i) => ($(`rdPost${i}`) ? $(`rdPost${i}`).value : '')); // (what was written waits for its end)
  delete s.end; delete s.full; rdSess(s);
  rdPopHide(true);
  wrTm(String(m), { what: 'القراءة', label: b.title, bk: b.id, daily: 'read' });
  rdDuringShow();
  rdMsg(`مُدّدت الجلسة ${wrNum(m)} د.`);
}
function rdPostSave() {
  const s = rdSess(), b = rdBook();
  if (!s || !b) { rdPopHide(true); return; }
  const pg = (id) => { const x = ($(id).value || '').match(/[0-9٠-٩۰-۹]+/); return x ? Math.round(num(x[0])) : ''; };
  const a = [0, 1].map((i) => $(`rdPost${i}`).value.trim());
  if (a.some(Boolean) || s.pre.some(Boolean) || (s.pts || []).length) {
    b.after.push(normalizeAfter({ id: uid(), d: today(), from: pg('rdPostFrom'), to: pg('rdPostTo'), a, pre: s.pre, pts: s.pts, rd: true }));
    save();
    rdMsg(`حُفظت الجلسة في «بعد الجلسة» من «${b.title}» ✓`);
  }
  rdSess(null); rdPopHide(true);
}

// ---------- «🔔 تذكير» (v230): his words «القدرة على كتابة تذكير إذا طرأ علي ما يستدعي العمل ولكن ملتزم بوقت القراءة».
// A small form above the page (in «تركيز» too): it goes to «التذكيرات» like the header's «تذكير», and the reader stays.
function rdOpenNow() { return !!rdState; } // asked by toast() (app.js), loaded before this file
function rdRemPop() {
  const pop = $('rdPop');
  pop.className = 'rd-pop rd-rem';
  pop.innerHTML = `<b class="rd-ex-h">🔔 تذكير وأنت تقرأ</b>
    <div class="rd-remf" data-rem-form>${remEdHTML(null, 'مثل: أتصل بفلان بعد العصر')}
    ${remTimeHTML()}</div>
    <p class="note-text explain">يُحفظ في «${esc(pageName('reminders'))}» ويبقى «القارئ» مفتوحاً، والمؤقت يكمل.</p>
    <div class="btn-row"><button type="button" class="primary" data-rd="remsave">احفظ وأكمل القراءة</button><button type="button" class="ghost" data-rd="popx">إغلاق</button></div>`;
  pop.hidden = false;
  qxReset();
  setTimeout(() => remEdFocus($('rdPop').querySelector('[data-rem-form]')), 50);
}

// ---------- «💡 فكرة» (v236): the tenth of the ideas he was offered, «طبق ١٠»: an idea that comes while reading goes to
// «أفكار» in «مؤلفاتي» (books tab), to one of his books there if he picks one (the last pick is kept for this reading
// book on this device), with a line saying the book read and its page; the reader stays open and the timer goes on.
const rdIdeaPick = (id, v) => { let m = {}; try { m = JSON.parse(rdKeep('mahami-rdidea') || '{}') || {}; } catch {} if (v === undefined) return m[id] || ''; m[id] = v; rdKeep('mahami-rdidea', JSON.stringify(m)); return v; };
function rdIdeaFrom() {
  const b = rdBook(), st = rdState;
  if (!b || !st) return '';
  const n = rdBookPage(b, st.cur);
  return `من «${b.title}»${n ? ` ص ${n}` : ''}`;
}
// v272 «أفكار كتابية»: the kind it is headed for (كتاب | مقالة | منشور) is a label in the idea; v273: a work of that kind may be
// named (the last one kept per kind for this reading book), or what he writes is added to one of his ideas before
function rdIdeaPop() {
  const st = rdState;
  if (!st) return;
  const k = WRI_KIND[rdIdeaPick(`${st.id}:k`)] ? rdIdeaPick(`${st.id}:k`) : 'book';
  const work = rdIdeaPick(k === 'book' ? st.id : `${st.id}:w:${k}`);
  const pop = $('rdPop');
  pop.className = 'rd-pop rd-rem';
  pop.innerHTML = `<b class="rd-ex-h">✍️ فكرة كتابية وأنت تقرأ</b>
    <div class="rd-remf">${wriFormHTML('rdI', { modes: [['new', 'فكرة جديدة'], ['old', 'أضفها إلى فكرة سابقة']], mode: 'new', kind: k, work })}
    <p class="rd-idfrom">${esc(rdIdeaFrom())}</p></div>
    <p class="note-text explain">تُحفظ في «💡 أفكار كتابية» في «مؤلفاتي»، ومعها اسم الكتاب ورقم الصفحة، ويبقى «القارئ» مفتوحاً.</p>
    <div class="btn-row"><button type="button" class="primary" data-rd="ideasave">احفظ وأكمل القراءة</button><button type="button" class="ghost" data-rd="popx">إغلاق</button></div>`;
  pop.hidden = false;
  wriFormReady('rdI');
  setTimeout(() => { const x = $('rdIT'); if (x && !x.closest('[hidden]')) x.focus(); }, 50);
}
function rdIdeaSave() {
  const st = rdState, r = wriRead('rdI');
  if (!st || !r) return false;
  if (r.mode === 'old') {
    const y = getWrIdea(r.pick);
    if (!y) { rdMsg('اختر الفكرة السابقة أولاً.'); return false; }
    wrIdeaAppend(y, [r.add, rdIdeaFrom()].filter(Boolean).join('\n'));
    save();
    rdMsg(`أُضيفت إلى «${wrIdeaTitle(y)}» ✓`);
    return true;
  }
  if (!r.title && !r.text) { rdMsg('اكتب الفكرة أولاً.'); return false; }
  rdIdeaPick(r.kind === 'book' ? st.id : `${st.id}:w:${r.kind}`, r.work);
  rdIdeaPick(`${st.id}:k`, r.kind);
  S.wrIdeas.push(normalizeWrIdea({ kind: r.kind, title: r.title, text: [r.text, rdIdeaFrom()].filter(Boolean).join('\n'), book: r.work }));
  save();
  const w = r.work && wrUi.list ? wrUi.list.find((x) => x.id === r.work) : null;
  rdMsg(w ? `حُفظت في «أفكار كتابية» لـ«${wrWorkTitle(w)}» ✓` : `حُفظت في «💡 أفكار كتابية» (${WRI_KIND[r.kind]}) ✓`);
  return true;
}

// ---------- the book's progress follows the reader (v230): his words «اجعل تقدمي مرتبطًا ببطاقة الكتاب في صفحة الكتب
// إذا كان للبطاقة كتاب pdf», and his choice «للأمام فقط»: on leaving the reader, the page reached in the book moves the
// card's page on (as read today, like a reading session), never back; a book without its count of pages takes the file's.
function rdProgress() {
  const st = rdState, b = rdBook();
  if (!st || !b || !st.n) return;
  let changed = false;
  const all = st.n - (b.rdOff || 0);
  if (!b.pages && all > 0) { b.pages = all; changed = true; }
  const bp = Number(rdBookPage(b, st.cur)) || 0;
  if (bp > (b.page || 0)) { bookAdvance(b, bp - (b.page || 0)); changed = true; }
  if (changed) save();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && rdState) rdProgress(); });

// ---------- the tools: a menu that shows when he asks for it (v231, his words «أريد قائمة الخيارات الأفقية منسدلة وتظهر باختياري») ----------
function rdMenu(on) {
  const m = $('rdTools'), btn = $('rdMenuBtn');
  if (!m) return;
  if (on === undefined) on = m.hidden;
  if (on) { rdBubbleHide(); rdPopHide(); $('rdTmPop').hidden = true; }
  m.hidden = !on;
  if (btn) btn.setAttribute('aria-expanded', String(on));
}
// (v251) «تركيز»: one round button; it shows the tools in a panel, and a tap on the page hides them
function rdFPanel(on) {
  const m = $('rdFPanel'), btn = $('rdFFab');
  if (!m) return;
  if (on === undefined) on = m.hidden;
  if (on) { rdBubbleHide(); rdPopHide(); $('rdTmPop').hidden = true; }
  m.hidden = !on;
  if (btn) { btn.setAttribute('aria-expanded', String(on)); btn.firstChild.textContent = on ? '✕' : '☰'; }
}

// ---------- «⟳ زامن» (v231, his words «زرًا للمزامنة في أعلى الكتاب ليتيسر الانتقال لجهاز آخر والإكمال منه أثناء جلستي القرائية») ----------
// sends where he is, his highlights and his writing to the cloud, and takes what the other device sent; when the reader
// opens it does so by itself; and when the page he stopped at came from the other device, it goes there
let rdSyncing = false;
async function rdSync(auto) {
  const st = rdState;
  if (!st || rdSyncing) return;
  if (typeof Sync === 'undefined' || !Sync.connected()) { if (!auto) rdMsg('المزامنة غير مربوطة في هذا الجهاز. اربطها مرة من «الإعدادات ← المزامنة السحابية».', true); return; }
  rdSyncing = true;
  const btn = $('rdSyncBtn');
  btn.classList.add('busy'); btn.disabled = true;
  try {
    rdSaveAt(true);
    rdProgress();
    const before = (rdBook() || {}).rdAt;
    for (let i = 0; i < 40 && Sync.busy(); i++) await new Promise((ok) => setTimeout(ok, 250)); // a sync already on its way
    const ok = await Sync.syncNow();
    if (rdState !== st) return;
    const b = rdBook();
    if (!ok) { if (!auto) rdMsg(`لم تتم المزامنة: ${Sync.status()}`, true); return; }
    if (!b) return;
    for (let p = 1; p <= st.n; p++) { rdPaintHl(p); rdPaintInk(p); }
    rdBmPaint(); rdTxPaint();
    rdHeadShow(); rdPanelShow();
    if (b.rdAt && b.rdAt !== before && b.rdAt !== st.cur && b.rdAt <= st.n) { // the other device's page came with it
      rdGo(b.rdAt);
      rdMsg(`فتحتُ على صفحتك من الجهاز الآخر: ${rdPageLabel(b, b.rdAt)}`);
    } else if (!auto) rdMsg('تمت المزامنة: صفحتك وتظليلاتك وكتابتك في السحابة. افتح الكتاب في الجهاز الآخر يفتح عندها.');
  } finally {
    rdSyncing = false;
    btn.classList.remove('busy'); btn.disabled = false;
  }
}

// (v256) a sync that brought something (the 5-second check while reading) repaints what came, without moving his page;
// a finger or the pen still drawing waits for it to lift
let rdSyncedT = 0;
document.addEventListener('wai-synced', function rdOnSynced() {
  const st = rdState;
  clearTimeout(rdSyncedT);
  if (!st || !st.n || !rdBook()) return;
  if (st.stroke || st.ink || st.pinch || st.hold || st.txEd || st.txDrag || (st.ptrs && st.ptrs.size)) { rdSyncedT = setTimeout(rdOnSynced, 600); return; }
  for (let p = 1; p <= st.n; p++) { rdPaintHl(p); rdPaintInk(p); }
  rdBmPaint(); rdTxPaint();
  rdHeadShow(); rdPanelShow();
});

// ---------- the pen (v231): on a tablet it writes on the page, as on paper, with no button; the finger still scrolls and highlights ----------
const rdPenOn = () => Math.min(innerWidth, innerHeight) >= 600;
const rdInkRecent = () => !!rdState && Date.now() - (rdState.inkAt || 0) < 700; // the palm resting between words
const rdInkColor = (k) => (RD_INK.find(([x]) => x === k) || RD_INK[0])[1];
function rdPenPref() {
  let o = {};
  try { o = JSON.parse(rdKeep('mahami-rdpen') || '{}') || {}; } catch {}
  return { t: RD_PENS.some(([k]) => k === o.t) ? o.t : 'p', c0: RD_INK.some(([k]) => k === o.c0) ? o.c0 : '', c: RD_INK.some(([k]) => k === o.c) ? o.c : 'r', cb: RD_INK.some(([k]) => k === o.cb) ? o.cb : '', w: RD_INKW.includes(o.w) ? o.w : RD_INKW[1] };
}
// how each kind draws: its width beside the chosen one, and how it shows
const rdPenW = (t, w) => (t === 'h' ? w * 6 : t === 'c' ? w * 0.6 : w);
function rdInkAttrs(t, c, w) {
  const col = rdInkColor(c);
  if (t === 'h') return `stroke="${col}" stroke-width="${rdPenW(t, w)}" class="ik-h"`;
  if (t === 'c') return `stroke="${col}" stroke-width="${rdPenW(t, w)}" class="ik-c"`;
  return `stroke="${col}" stroke-width="${w}"`;
}
// «ريشة»: an outline around the line, wide where he pressed and thin where he lightened (or went fast, without pressure)
function rdInkNib(P, pr, w) {
  const n = P.length / 2;
  if (n < 2) return `M${P[0] - w / 2} ${P[1]}a${w / 2} ${w / 2} 0 1 0 ${w} 0a${w / 2} ${w / 2} 0 1 0 ${-w} 0`;
  const W = [];
  for (let i = 0; i < n; i++) {
    let q = pr ? pr[i] / 100 : 0.5;
    W.push(w * (0.2 + 1.5 * q));
  }
  for (let k = 0; k < 2; k++) for (let i = 1; i < n - 1; i++) W[i] = (W[i - 1] + 2 * W[i] + W[i + 1]) / 4; // no jumps
  W[0] *= 0.6; W[n - 1] *= 0.6;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = P[2 * b] - P[2 * a], dy = P[2 * b + 1] - P[2 * a + 1];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const h = W[i] / 2, x = P[2 * i], y = P[2 * i + 1];
    L.push([x - dy * h, y + dx * h]); R.push([x + dy * h, y - dx * h]);
  }
  const f = (v) => Math.round(v);
  const side = (A) => A.map(([x, y], i) => `${i ? 'L' : ''}${f(x)} ${f(y)}`).join('');
  const e = R[n - 1], st = L[0];
  return `M${side(L)}A${f(W[n - 1] / 2)} ${f(W[n - 1] / 2)} 0 0 1 ${f(e[0])} ${f(e[1])}L${side(R.slice().reverse()).replace(/^M?/, '')}A${f(W[0] / 2)} ${f(W[0] / 2)} 0 0 1 ${f(st[0])} ${f(st[1])}Z`;
}
const rdInkSvg = (k) => k.t === 'f' ? `<path class="ik-f" d="${rdInkNib(k.pts, k.pr, k.w)}" style="fill:${rdInkColor(k.c)}"/>` : `<path d="${rdInkPath(k.pts)}" ${rdInkAttrs(k.t, k.c, k.w)}/>`;
const rdInkPt = (e, r) => { const k = 10000 / r.width; return [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k)]; };
// a smooth line through the points (curves from the middle of one step to the middle of the next)
function rdInkPath(P) {
  const n = P.length / 2;
  if (n < 2) return `M${P[0]} ${P[1]}l0.1 0`;
  let d = `M${P[0]} ${P[1]}`;
  for (let i = 1; i < n - 1; i++) d += `Q${P[2 * i]} ${P[2 * i + 1]} ${(P[2 * i] + P[2 * i + 2]) / 2} ${(P[2 * i + 1] + P[2 * i + 3]) / 2}`;
  return `${d}L${P[2 * n - 2]} ${P[2 * n - 1]}`;
}
function rdPaintInk(p) {
  const st = rdState, pg = rdPg(p), b = rdBook();
  if (!st || !pg || !b) return;
  const svg = pg.querySelector('.rd-ink');
  svg.setAttribute('viewBox', `0 0 10000 ${Math.round(10000 * (st.sizes[p] || st.ratio))}`);
  const ks = (b.ink || []).filter((k) => k.p === p);
  // the highlighter under the rest, as on paper
  svg.innerHTML = [...ks.filter((k) => k.t === 'h'), ...ks.filter((k) => k.t !== 'h')].map(rdInkSvg).join('');
}
function rdInkDown(e, pg) {
  const st = rdState;
  e.preventDefault();
  try { $('rdScroll').setPointerCapture(e.pointerId); } catch {}
  rdBubbleHide(true); rdHoldOff();
  if (st.stroke) { if (st.stroke.lives) rdLiveOff(st.stroke); st.stroke = null; } // a palm's highlight begun
  st.ptrs.clear(); st.pan = null;
  st.inkAt = Date.now();
  const pen = st.pen || (st.pen = rdPenPref());
  rdPenBar(true); rdErFab();
  st.ink = { id: e.pointerId, pg, p: Number(pg.dataset.p), er: !!st.penEr || rdBtnEr(e), pts: [], el: null, raf: 0 };
  if (st.ink.er) { rdInkErase(e); return; }
  rdInkStart(e);
}
// (v232, his words «إذا ضغطت زر القلم وعلقت يمسح كما هو في سامسونج نوتز»): the pen's side button held erases
// (the browser tells it as the pen's second button, 2; the eraser end as 32)
const rdBtnEr = (e) => (e.buttons & 34) !== 0;
function rdInkStart(e) {
  const st = rdState, s = st.ink, pen = st.pen;
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.t = pen.t; s.c = pen.c; s.w = pen.w; s.pr = pen.t === 'f' ? [] : null;
  if (pen.t === 'f') { el.style.fill = rdInkColor(pen.c); el.setAttribute('class', 'ik-f'); }
  else { el.setAttribute('stroke', rdInkColor(pen.c)); el.setAttribute('stroke-width', rdPenW(pen.t, pen.w)); if (pen.t !== 'p') el.setAttribute('class', `ik-${pen.t}`); }
  const svg = s.pg.querySelector('.rd-ink');
  if (pen.t === 'h') svg.prepend(el); else svg.append(el);
  s.el = el;
  rdInkAdd(e);
}
function rdInkAdd(e) {
  const s = rdState.ink, r = s.pg.getBoundingClientRect();
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; // every point the pen passed, not only one a frame
  for (const ev of evs.length ? evs : [e]) {
    const [x, y] = rdInkPt(ev, r), n = s.pts.length;
    if (n && Math.abs(x - s.pts[n - 2]) + Math.abs(y - s.pts[n - 1]) < 4) continue;
    s.pts.push(x, y);
    if (s.pr) {
      // the pressure the pen gives; a pen without it (a mouse gives 0.5) goes by speed: fast is thin
      let q = ev.pressure;
      if (!(q > 0) || q === 0.5) q = n ? Math.max(0.15, Math.min(0.85, 0.85 - Math.hypot(x - s.pts[n - 2], y - s.pts[n - 1]) / 400)) : 0.5;
      s.pr.push(Math.round(q * 100));
    }
  }
  if (!s.raf) s.raf = requestAnimationFrame(() => { s.raf = 0; if (s.el && s.pts.length) s.el.setAttribute('d', s.t === 'f' ? rdInkNib(s.pts, s.pr, s.w) : rdInkPath(s.pts)); });
}
function rdInkMove(e) {
  const st = rdState, s = st.ink;
  st.inkAt = Date.now();
  // the side button pressed or let go while the pen is on the page: from here it erases, or writes again
  const er = !!st.penEr || rdBtnEr(e);
  if (er !== s.er) {
    rdInkEnd(s);
    st.ink = { id: s.id, pg: s.pg, p: s.p, er, pts: [], el: null, raf: 0 };
    if (er) rdInkErase(e); else rdInkStart(e);
    return;
  }
  if (s.er) rdInkErase(e); else rdInkAdd(e);
}
function rdInkUp() {
  const st = rdState, s = st.ink;
  st.ink = null; st.inkAt = Date.now();
  // (v235) the floating eraser erases once: the pen lifted, it writes again
  if (s.er && st.penEr === 'once') { st.penEr = false; rdErFab(); }
  rdPenBar(true);
  rdInkEnd(s);
}
// (v235, his words «ضع زر ممحاة عائم إذا ضغطته ومسحت يعود القلم بعد تلقائيًا بعد الرفع»): a round eraser over the
// pages on a tablet, shown once the pen has written; a tap and the pen erases until it lifts; a finger moves it
// wherever, and it stays there on this device (mahami-rderfab: its middle, as a share of the screen)
function rdErFab(off) {
  const el = $('rdErFab'), st = rdState;
  if (!el) return;
  const hf = $('rdHlFab');
  if (off || !st || !rdPenOn()) { el.hidden = true; if (hf) hf.hidden = true; return; }
  if (hf && hf.hidden) { hf.hidden = false; hf.setAttribute('aria-pressed', String(st.mode === 'erase')); }
  const on = st.penEr === 'once';
  el.classList.toggle('on', on);
  el.setAttribute('aria-pressed', String(on));
  if (el.hidden) {
    let at = null;
    try { at = JSON.parse(rdKeep('mahami-rderfab') || 'null'); } catch {}
    if (!Array.isArray(at) || at.length !== 2 || !at.every((v) => v >= 0 && v <= 1)) at = null;
    el.hidden = false;
    rdErFabAt(at ? at[0] * innerWidth : 46, at ? at[1] * innerHeight : innerHeight * 0.5);
  }
  if (!el.dataset.wired) {
    el.dataset.wired = '1';
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch {}
      const r = el.getBoundingClientRect();
      el.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2), moved: false };
    });
    el.addEventListener('pointermove', (e) => {
      const d = el.drag;
      if (!d || d.id !== e.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.moved = true;
      rdErFabAt(e.clientX - d.dx, e.clientY - d.dy);
    });
    const up = (e) => {
      const d = el.drag;
      if (!d || d.id !== e.pointerId) return;
      el.drag = null;
      if (d.moved) { const r = el.getBoundingClientRect(); rdKeep('mahami-rderfab', JSON.stringify([(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight].map((v) => Math.round(v * 1000) / 1000))); return; }
      if (e.type !== 'pointerup' || !rdState) return;
      rdState.penEr = rdState.penEr === 'once' ? false : 'once';
      rdErFab(); rdPenBar(true);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
  }
}
function rdErFabAt(x, y) {
  const el = $('rdErFab'), h = 26;
  x = Math.min(Math.max(x, h + 4), innerWidth - h - 4);
  y = Math.min(Math.max(y, h + 64), innerHeight - h - 4);
  el.style.left = (x - h) + 'px'; el.style.top = (y - h) + 'px';
  // (v263, his words «ضع زر مسح التظليل ملاصق لزر مسح القلم») the highlights' eraser, touching it: under it, or over it at the bottom
  const hf = $('rdHlFab');
  if (hf) { hf.style.left = (x - h) + 'px'; hf.style.top = (y + h + 56 <= innerHeight - 4 ? y + h + 2 : y - h - 54) + 'px'; }
}
// a stroke ends (the pen lifted, or its button changed what it does): what it wrote or erased is kept
function rdInkEnd(s) {
  if (s.raf) cancelAnimationFrame(s.raf);
  const b = rdBook();
  if (s.er) { if (s.cur) s.cur.remove(); if (s.gone && s.gone.length) { rdInkUndoPush({ del: s.gone }); save(); } return; }
  if (!b || !s.pts.length) { if (s.el) s.el.remove(); return; }
  const k = normalizeInk({ id: uid(), p: s.p, t: s.t, c: s.c, w: s.w, pts: s.pts, pr: s.pr, at: Date.now() });
  if (!Array.isArray(b.ink)) b.ink = [];
  b.ink.push(k);
  rdInkUndoPush({ add: k.id });
  save();
  rdPaintInk(s.p);
}
const rdInkUndoPush = (u) => { const st = rdState; (st.inkUndo = st.inkUndo || []).push(u); if (st.inkUndo.length > 60) st.inkUndo.shift(); };
// the pen's eraser (or the pen's own eraser end): a stroke it touches goes whole
function rdInkNear(k, x, y, t) {
  const P = k.pts;
  for (let i = 0; i < P.length; i += 2) {
    const ax = P[i], ay = P[i + 1], dx = (i + 2 < P.length ? P[i + 2] : ax) - ax, dy = (i + 2 < P.length ? P[i + 3] : ay) - ay;
    const L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
    if (Math.hypot(x - ax - u * dx, y - ay - u * dy) <= t) return true;
  }
  return false;
}
function rdInkErase(e) {
  const s = rdState.ink, b = rdBook();
  const r = s.pg.getBoundingClientRect(), [x, y] = rdInkPt(e, r), tol = (12 * 10000) / r.width;
  if (!s.cur || !s.cur.isConnected) { // the eraser shows where it is, as in Samsung Notes
    s.cur = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    s.cur.setAttribute('class', 'ik-er'); s.cur.setAttribute('r', tol);
    s.pg.querySelector('.rd-ink').append(s.cur);
  }
  s.cur.setAttribute('cx', x); s.cur.setAttribute('cy', y);
  if (!b || !b.ink || !b.ink.length) return;
  // the way from where the eraser was to where it is now, in steps: a fast eraser takes what it passed over too
  const [lx, ly] = s.last || [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - lx, y - ly) / tol));
  s.last = [x, y];
  const hit = b.ink.filter((k) => k.p === s.p && Array.from({ length: n }, (_, i) => i + 1).some((i) => rdInkNear(k, lx + ((x - lx) * i) / n, ly + ((y - ly) * i) / n, tol + k.w / 2)));
  if (!hit.length) return;
  b.ink = b.ink.filter((k) => !hit.includes(k));
  (s.gone = s.gone || []).push(...hit);
  rdPaintInk(s.p);
  s.pg.querySelector('.rd-ink').append(s.cur); // the painting took the eraser's circle away
}
function rdInkUndo() {
  const st = rdState, b = rdBook(), u = st.inkUndo && st.inkUndo.pop();
  if (!u || !b) { rdMsg('لا كتابة تتراجع عنها.'); return; }
  let ps = [];
  if (u.add) { const k = b.ink.find((x) => x.id === u.add); b.ink = b.ink.filter((x) => x.id !== u.add); if (k) ps = [k.p]; }
  else { b.ink.push(...u.del); ps = u.del.map((k) => k.p); }
  save();
  for (const p of new Set(ps)) rdPaintInk(p);
}
// the pen's bar: shows when the pen touches the page, and goes by itself a few seconds after it leaves
function rdPenBar(on) {
  const bar = $('rdPenBar'), st = rdState;
  if (!bar) return;
  clearTimeout(rdPenBar.t);
  if (!on || !st) { bar.hidden = true; return; }
  const pen = st.pen || (st.pen = rdPenPref()), er = !!st.penEr;
  bar.innerHTML = `${RD_PENS.map(([k, i, n]) => `<button type="button" class="rd-pk${!er && k === pen.t ? ' on' : ''}" data-rd="pen" data-k="t" data-v="${k}" aria-pressed="${!er && k === pen.t}"><i>${i}</i>${n}</button>`).join('')}<span class="sep"></span>${RD_INK.map(([k, c, n]) => `<button type="button" class="rd-pc${!er && k === pen.c ? ' on' : ''}" data-rd="pen" data-k="c" data-v="${k}" style="background:${c}" aria-label="${n}"></button>`).join('')}<span class="sep"></span>${RD_INKW.map((w, i) => `<button type="button" class="rd-pw${!er && w === pen.w ? ' on' : ''}" data-rd="pen" data-k="w" data-v="${w}" aria-label="${['رفيع', 'متوسط', 'عريض'][i]}"><b style="height:${pen.t === 'h' ? 6 + i * 4 : Math.max(1.5, rdPenW(pen.t, 2 + i * 2.5))}px;background:${rdInkColor(pen.c)};opacity:${pen.t === 'h' ? 0.45 : 1}"></b></button>`).join('')}<span class="sep"></span><button type="button" class="rd-pt${er ? ' on' : ''}" data-rd="pen" data-k="e" aria-pressed="${er}">🧽 ممحاة</button><button type="button" class="rd-pt" data-rd="pen" data-k="u">↶ تراجع</button><button type="button" class="rd-pt" data-rd="pen" data-k="x" aria-label="أخفِ شريط القلم">✕</button>`;
  bar.hidden = false;
  rdPenBar.t = setTimeout(() => { if (rdState && rdState.ink) rdPenBar(true); else bar.hidden = true; }, 6000);
}
// the black page (v258, his choice «أ»): black ink shows white there (CSS), and choosing it turns the pen black, so it writes white;
// leaving it gives the pen its colour back. The saved ink stays black, so it shows on a white page again.
function rdPenTheme(th) {
  const st = rdState;
  if (!st) return;
  const pen = st.pen || (st.pen = rdPenPref()), key = pen.t === 'h' ? 'c0' : 'c';
  if (th === 'k' && pen[key] !== 'k') { pen.cb = pen[key] || 'r'; pen[key] = 'k'; }
  else if (th !== 'k' && pen.cb) { if (pen[key] === 'k') pen[key] = pen.cb; pen.cb = ''; }
  else return;
  rdKeep('mahami-rdpen', JSON.stringify(pen));
  if ($('rdPenBar') && !$('rdPenBar').hidden) rdPenBar(true);
}
function rdPenSet(k, v) {
  const st = rdState, pen = st.pen || (st.pen = rdPenPref());
  if (k === 'x') { rdPenBar(false); return; }
  if (k === 'u') { rdInkUndo(); rdPenBar(true); return; }
  if (k === 'e') { st.penEr = !st.penEr; rdPenBar(true); rdErFab(); return; }
  if (k === 't' && RD_PENS.some(([x]) => x === v)) {
    if (v === 'h' && pen.t !== 'h') { pen.c0 = pen.c; pen.c = 'y'; } // the highlighter begins yellow, and the pen gets its colour back
    else if (pen.t === 'h' && v !== 'h') { pen.c = pen.c0 && pen.c0 !== 'y' ? pen.c0 : 'r'; }
    pen.t = v;
  }
  if (k === 'c' && RD_INK.some(([x]) => x === v)) { pen.c = v; pen.cb = ''; } // his own choice ends the black page's swap
  if (k === 'w' && RD_INKW.includes(Number(v))) pen.w = Number(v);
  st.penEr = false;
  rdKeep('mahami-rdpen', JSON.stringify(pen));
  rdPenBar(true); rdErFab();
}

// ---------- «✎ نص» (v260, his words «أريد القدرة على إضافة مربع نص باختيار خط ولون يبقى ثابت مع مربع إطار نحيف» and his
// choice «أ: نعم، نفذه وانشره» after the picture): a box on the page, in its place, with a thin frame in the text's colour.
// It is his own words: Claude does not read it, and nothing of it goes into the highlights or benefits ----------
const RD_TXC = [['r', '#b91c1c', 'أحمر'], ['b', '#1d4ed8', 'أزرق'], ['k', '#111111', 'أسود'], ['g', '#15803d', 'أخضر'], ['m', '#7f1d1d', 'عنابي'], ['v', '#6d28d9', 'بنفسجي']];
const RD_TXF = ['', 'Amiri', 'Noto Naskh Arabic', 'Aref Ruqaa', 'Noto Kufi Arabic']; // the first row; «المزيد…» shows the rest
const rdTxColor = (k) => (RD_TXC.find(([x]) => x === k) || RD_TXC[0])[1];
const rdTxFonts = () => (typeof WR_FONTS !== 'undefined' ? WR_FONTS : [['', 'خط التطبيق']]);
const rdTxOf = (id) => { const b = rdBook(); return (b && id && (b.tx || []).find((x) => x.id === id)) || null; };
function rdTxPref() { // the last font, colour and size he chose, on this device
  let o = {};
  try { o = JSON.parse(rdKeep('mahami-rdtx') || '{}') || {}; } catch {}
  return { f: typeof o.f === 'string' ? o.f : '', c: RD_TXC.some(([k]) => k === o.c) ? o.c : 'r', s: Number(o.s) >= 10 && Number(o.s) <= 120 ? Number(o.s) : 28 };
}
function rdTxFont(f) { // a font of the app's list that is not loaded with the page is fetched once
  if (f && f !== 'Amiri' && f !== 'Aref Ruqaa' && typeof wrFonts === 'function') wrFonts();
}
function rdTxHTML(x, st) {
  const sel = st.txSel === x.id, ed = st.txEd === x.id;
  const ff = x.f ? `font-family:'${esc(x.f)}';` : '';
  return `<div class="rd-tx${sel ? ' sel' : ''}${ed ? ' ed' : ''}" data-rd="txsel" data-v="${x.id}" data-c="${esc(x.c)}" style="left:${x.x * 100}%;top:${x.y * 100}%;width:${x.w * 100}%;--c:${rdTxColor(x.c)};${ff}font-size:calc(var(--pw, 600px) * ${x.s / 1000})"><div class="rd-txt"${ed ? ' contenteditable="plaintext-only" dir="auto"' : ''}>${esc(x.t)}</div>${sel ? '<b class="rd-txh rd-txmv" data-h="mv" aria-label="اسحبه إلى مكانه">✥</b><b class="rd-txh rd-txrz" data-h="rz" aria-label="وسّعه أو ضيّقه">⤡</b>' : ''}</div>`;
}
function rdTxPaint() {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const by = new Map();
  for (const x of b.tx || []) { if (!by.has(x.p)) by.set(x.p, []); by.get(x.p).push(x); rdTxFont(x.f); }
  if (st.txSel && !rdTxOf(st.txSel)) { st.txSel = ''; st.txEd = ''; }
  for (const pg of $('rdPages').children) {
    const lay = pg.querySelector('.rd-txs');
    if (!lay) continue;
    const list = by.get(Number(pg.dataset.p)) || [];
    lay.innerHTML = list.map((x) => rdTxHTML(x, st)).join('') + (list.some((x) => x.id === st.txSel) ? '<div class="rd-txpan" id="rdTxPan"></div>' : '');
  }
  if (st.txSel) rdTxPanel();
  if (st.txEd) { const t = rdTxEl(st.txEd); if (t) rdTxFocus(t.querySelector('.rd-txt')); }
}
const rdTxEl = (id) => $('rdPages').querySelector(`.rd-tx[data-v="${id}"]`);
function rdTxFocus(el) {
  if (!el) return;
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'; // a browser without the plain kind: the text is read plain anyway
  el.focus({ preventScroll: true });
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
// the tools under the chosen box (above it near the page's end), as in the picture he approved
function rdTxPanel() {
  const st = rdState, x = rdTxOf(st.txSel), pan = $('rdTxPan');
  if (!x || !pan) return;
  const fonts = rdTxFonts(), name = (f) => (fonts.find(([k]) => k === f) || [f, f])[1];
  const first = RD_TXF.filter((f) => fonts.some(([k]) => k === f));
  const shown = st.txMore ? fonts.map(([k]) => k) : (first.includes(x.f) ? first : [...first, x.f]);
  pan.innerHTML = `<div class="rd-txrow"><span>الخط</span><div class="rd-txfs">${shown.map((f) => `<button type="button" class="chip" data-rd="txf" data-v="${esc(f)}" aria-pressed="${f === x.f}" style="${f ? `font-family:'${esc(f)}'` : ''}">${esc(name(f))}</button>`).join('')}<button type="button" class="chip" data-rd="txmore">${st.txMore ? 'أقل' : 'المزيد…'}</button></div></div>
    <div class="rd-txrow"><span>اللون</span><div class="rd-txcs">${RD_TXC.map(([k, col, n]) => `<button type="button" data-rd="txc" data-v="${k}" aria-pressed="${k === x.c}" style="background:${col}" aria-label="${n}"></button>`).join('')}</div></div>
    <div class="rd-txrow"><span>الحجم</span><div class="rd-txss"><button type="button" class="ghost" data-rd="txs" data-v="-" aria-label="صغّره">أ−</button><button type="button" class="ghost" data-rd="txs" data-v="+" aria-label="كبّره">أ+</button><small>الإطار نحيف بلون النص</small></div></div>
    <div class="rd-txbtns"><button type="button" class="primary" data-rd="txok">تم</button>${st.txEd === x.id ? '' : '<button type="button" class="ghost" data-rd="txed">✎ عدّل النص</button>'}<button type="button" class="ghost rd-txdel" data-rd="txdel">احذفه</button></div>`;
  rdTxPlace();
}
function rdTxPlace() {
  const st = rdState, pan = $('rdTxPan'), box = st && rdTxEl(st.txSel);
  if (!pan || !box) return;
  const pg = box.closest('.rd-pg'), W = pg.clientWidth, H = pg.clientHeight;
  const pw = Math.min(380, W - 8);
  pan.style.width = `${pw}px`;
  const bx = box.offsetLeft, bw = box.offsetWidth;
  pan.style.left = `${Math.max(4, Math.min(W - pw - 4, bx + bw - pw))}px`;
  const ph = pan.offsetHeight, below = box.offsetTop + box.offsetHeight + 20;
  pan.style.top = `${below + ph <= H || box.offsetTop - ph - 20 < 0 ? below : box.offsetTop - ph - 20}px`;
}
function rdTxNew(pg, cx, cy) {
  const st = rdState, b = rdBook();
  if (!st || !b) return;
  const r = pg.getBoundingClientRect(), pref = rdTxPref();
  const w = Math.min(.6, Math.max(.3, 260 / r.width));
  const fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
  const x = normalizeRdTx({ id: uid(), p: Number(pg.dataset.p), x: Math.max(0, Math.min(1 - w, fx - w)), y: Math.max(0, Math.min(.95, fy - .01)), w, t: '', ...pref });
  b.tx = b.tx || [];
  b.tx.push(x);
  st.mode = 'hl'; rdModeShow();
  $('rdMsg').hidden = true;
  st.txSel = x.id; st.txEd = x.id; st.txMore = false;
  rdTxPaint();
}
function rdTxSel(id) {
  const st = rdState;
  if (!rdTxOf(id)) return;
  if (st.txSel && st.txSel !== id) rdTxDone(true);
  rdBubbleHide();
  if (st.mode === 'tx') { st.mode = 'hl'; rdModeShow(); }
  st.txSel = id; st.txEd = ''; st.txMore = false;
  rdTxPaint();
}
function rdTxEdit(id) {
  const st = rdState;
  if (!rdTxOf(id)) return;
  st.txSel = id; st.txEd = id;
  rdTxPaint();
}
// «تم», a tap beside it, «رجوع»: the box is let go; one with no words goes
function rdTxDone(quiet) {
  const st = rdState;
  if (!st || !st.txSel) return;
  const b = rdBook(), x = rdTxOf(st.txSel);
  rdTxRead();
  clearTimeout(st.txT);
  st.txSel = ''; st.txEd = ''; st.txMore = false;
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.rd-tx')) document.activeElement.blur();
  if (b && x && !x.t.trim()) { b.tx = b.tx.filter((y) => y.id !== x.id); if (!quiet) rdMsg('لم يُكتب فيه شيء، فلم يبقَ.'); }
  save();
  rdTxPaint();
}
function rdTxRead() { // what is typed in the open box, into the book
  const st = rdState, x = st && rdTxOf(st.txEd), el = x && rdTxEl(x.id);
  const t = el && el.querySelector('.rd-txt');
  if (!t) return;
  x.t = t.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '').slice(0, 4000);
}
document.addEventListener('input', (e) => {
  const st = rdState;
  if (!st || !st.txEd || !e.target.closest || !e.target.closest('.rd-tx')) return;
  rdTxRead();
  rdTxPlace();
  clearTimeout(st.txT);
  st.txT = setTimeout(() => { if (rdState === st) save(); }, 600);
});
function rdTxSet(k, v) {
  const st = rdState, x = rdTxOf(st.txSel);
  if (!x) return;
  rdTxRead();
  x[k] = v;
  if (k === 'f') rdTxFont(v);
  rdKeep('mahami-rdtx', JSON.stringify({ f: x.f, c: x.c, s: x.s }));
  save();
  rdTxPaint();
}
let rdTxArmed = 0;
function rdTxDel(el) {
  const st = rdState, b = rdBook();
  if (!b || !st.txSel) return;
  if (Date.now() - rdTxArmed > 3000) {
    rdTxArmed = Date.now();
    el.textContent = 'متأكد؟'; el.classList.add('armed');
    setTimeout(() => { if (el.isConnected) { el.textContent = 'احذفه'; el.classList.remove('armed'); } }, 3000);
    return;
  }
  rdTxArmed = 0;
  b.tx = b.tx.filter((y) => y.id !== st.txSel);
  st.txSel = ''; st.txEd = '';
  save();
  rdTxPaint();
  rdMsg('حُذف مربع النص');
}
// ✥ moves the box with the finger; ⤡ moves its left side, so it grows or narrows and its right side stays (Arabic starts there)
function rdTxGrab(e) {
  const st = rdState, h = e.target.closest('.rd-txh'), box = h.closest('.rd-tx'), x = rdTxOf(box.dataset.v);
  if (!x) return;
  e.preventDefault(); e.stopPropagation();
  rdTxRead();
  const pg = box.closest('.rd-pg'), r = pg.getBoundingClientRect();
  st.txDrag = { id: e.pointerId, k: h.dataset.h, x, box, pg, sx: e.clientX, sy: e.clientY, x0: x.x, y0: x.y, w0: x.w, W: r.width, H: r.height };
  try { h.setPointerCapture(e.pointerId); } catch {}
  const mv = (ev) => {
    const g = st.txDrag;
    if (!g || ev.pointerId !== g.id) return;
    const dx = (ev.clientX - g.sx) / g.W, dy = (ev.clientY - g.sy) / g.H;
    if (g.k === 'mv') {
      g.x.x = Math.max(0, Math.min(1 - g.x.w, g.x0 + dx));
      g.x.y = Math.max(0, Math.min(1 - g.box.offsetHeight / g.H, g.y0 + dy));
    } else {
      const right = g.x0 + g.w0;
      g.x.x = Math.max(0, Math.min(right - .08, g.x0 + dx));
      g.x.w = right - g.x.x;
    }
    g.box.style.left = `${g.x.x * 100}%`; g.box.style.top = `${g.x.y * 100}%`; g.box.style.width = `${g.x.w * 100}%`;
    rdTxPlace();
  };
  const up = (ev) => {
    const g = st.txDrag;
    if (!g || ev.pointerId !== g.id) return;
    st.txDrag = null;
    h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
    save();
  };
  h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
}

// ---------- «✍️ اكتب منه» (v263, his choice «أ» of the ideas «في مساعدة القراءة للإنتاج», and «نفذها وانشرهما»): the text of
// a highlight or of a benefit goes into his writing in «مؤلفاتي» (a new chapter, the end of a chapter, an article, a post),
// with its source as a footnote ready in it (the author, the book, the page). One window for the reader, a benefit and a topic.
const WF_KEY = 'mahami-wrfrom';
let wfState = null;
// the footnote: «المؤلف، «الكتاب»، ص ٤٥» (no full stop after the number: «٤٥.» reads «٠٤٥»; the digits as the app writes them)
const wfSrc = (title, author, page) => [author, title ? `«${title}»` : '', String(page || '').trim() ? `ص ${digitsOut(page)}` : ''].filter(Boolean).join('، ');
function wfDlg() {
  let d = $('wfDlg');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'wfDlg';
  d.className = 'wf-dlg';
  d.setAttribute('aria-label', 'اكتب منه في «مؤلفاتي»');
  document.body.append(d);
  d.addEventListener('click', (e) => {
    if (e.target === d) { d.close(); return; } // (a tap outside it)
    const el = e.target.closest('[data-wf]');
    if (!el) return;
    const a = el.dataset.wf;
    if (a === 'x') d.close();
    else if (a === 'go') wfGo(el);
    else if (a === 'open') wfOpenIt();
  });
  d.addEventListener('change', (e) => { if (e.target.id === 'wfTo') wfToShow(); });
  d.addEventListener('close', () => { if (!d.open) wfState = null; });
  return d;
}
// items: [{ t: text, note: its source }]; title: the new chapter's (or article's) title; miss: texts not read yet (a topic)
async function wfOpen(items, title, miss = 0, tp = '') {
  const d = wfDlg();
  wfState = { items, title: title || '', miss, tp };
  d.innerHTML = '<div class="wf-in"><p class="note-text"><span class="spin"></span> تُقرأ كتاباتك…</p></div>';
  if (!d.open) d.showModal();
  const list = await lbSumBooks();
  if (!wfState || wfState.items !== items) return;
  const one = items.length === 1;
  const ws = (k) => list.filter((w) => w.kind === k);
  const nm = (w) => w.title || WR_KINDS[w.kind].none;
  let last = rdKeep(WF_KEY) || '';
  const opts = [
    ...ws('book').map((w) => `<optgroup label="📚 ${esc(nm(w))}"><option value="b:${w.id}:new">فصل جديد في آخره</option>${w.chapters.filter((c) => !c.main).map((c) => `<option value="b:${w.id}:${c.id}">في آخر: ${esc(wrChName(w, c))}</option>`).join('')}</optgroup>`),
    ws('article').length ? `<optgroup label="المقالات">${ws('article').map((w) => `<option value="a:${w.id}">في آخر مقالة: ${esc(nm(w))}</option>`).join('')}</optgroup>` : '',
    ws('post').length ? `<optgroup label="المنشورات">${ws('post').map((w) => `<option value="p:${w.id}">في آخر منشور: ${esc(nm(w))}</option>`).join('')}</optgroup>` : '',
    `<optgroup label="جديد"><option value="new:book">كتاب جديد</option><option value="new:article">مقالة جديدة</option><option value="new:post">منشور جديد</option></optgroup>`,
  ].join('');
  const vals = [...opts.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  if (!vals.includes(last)) last = ws('book').length ? `b:${ws('book')[0].id}:new` : 'new:article';
  d.innerHTML = `<div class="wf-in">
    <h3>✍️ اكتب منه في «مؤلفاتي»</h3>
    ${one ? `<label class="field"><span>النص</span><textarea id="wfT" rows="6" dir="rtl">${esc(items[0].t)}</textarea></label>
      <label class="field"><span>الحاشية: مصدره</span><input type="text" id="wfN" dir="rtl" autocomplete="off" value="${esc(items[0].note)}"></label>`
      : `<p class="note-text">${plural(items.length, 'نص واحد', 'نصان', 'نصوص', 'نصاً')}، كل نص فقرة، وفي آخره رقم حاشية فيها مصدره، بترتيب الكتب والصفحات.</p>${miss ? `<p class="note-text rd-err">${plural(miss, 'تظليل واحد لم يُقرأ نصه بعد فلا يُضاف', 'تظليلان لم يُقرأ نصهما بعد فلا يُضافان', 'تظليلات لم يُقرأ نصها بعد فلا تُضاف', 'تظليلاً لم يُقرأ نصه بعد فلا يُضاف')}. افتحه في القارئ، واضغط عليه، ثم «انسخ نصه».</p>` : ''}`}
    <label class="field"><span>إلى أين؟</span><select id="wfTo">${opts.replace(`value="${last}"`, `value="${last}" selected`)}</select></label>
    <label class="field" id="wfNameF"><span id="wfNameL">عنوان الفصل الجديد</span><input type="text" id="wfName" dir="rtl" autocomplete="off" value="${esc(wfState.title)}"></label>
    <p class="wf-msg" id="wfMsg" hidden></p>
    <div class="btn-row" id="wfBtns"><button type="button" class="primary" data-wf="go">أضفه</button><button type="button" class="ghost" data-wf="x">إغلاق</button></div>
  </div>`;
  wfToShow();
}
function wfToShow() {
  const to = $('wfTo') ? $('wfTo').value : '', f = $('wfNameF');
  if (!f) return;
  const k = to.startsWith('new:') ? to.slice(4) : to.endsWith(':new') ? 'ch' : '';
  f.hidden = !k;
  $('wfNameL').textContent = { ch: 'عنوان الفصل الجديد', book: 'عنوان الكتاب الجديد', article: 'عنوان المقالة', post: 'عنوان المنشور (اختياري)' }[k] || '';
}
// the paragraphs: each text its own, its source a footnote at the end of its last paragraph
function wfHTML(items, notes) {
  return items.map(({ t, note }) => {
    const ps = String(t || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
    if (!ps.length) return '';
    let mark = '';
    if (String(note || '').trim()) { const id = uid(); notes[id] = String(note).trim(); mark = `<sup class="fn" data-fn="${id}" contenteditable="false">*</sup>`; }
    return ps.map((x, i) => `<p>${esc(x)}${i === ps.length - 1 ? mark : ''}</p>`).join('');
  }).join('');
}
async function wfGo(el) {
  const st = wfState, to = $('wfTo') ? $('wfTo').value : '';
  if (!st || !to) return;
  const items = st.items.length === 1 ? [{ t: $('wfT').value, note: $('wfN').value }] : st.items;
  const notes = {}, html = wfHTML(items, notes);
  if (!html) { wfMsgShow('النص فارغ. اكتبه أولاً.', true); return; }
  el.disabled = true;
  const list = await lbSumBooks(), name = ($('wfName') ? $('wfName').value : '').trim();
  let w = null, ch = null;
  if (to.startsWith('new:')) {
    const kind = to.slice(4);
    if (kind === 'book') { ch = normalizeWChapter({ title: st.title || name, html, notes }); w = normalizeWBook({ kind, title: name, chapters: [ch] }); }
    else { w = normalizeWBook({ kind, title: name, chapters: [{ html, notes }] }); ch = w.chapters[0]; }
    list.unshift(w);
  } else {
    const [k, wid, cid] = to.split(':');
    w = list.find((x) => x.id === wid);
    if (!w) { el.disabled = false; wfMsgShow('لم أجده في «مؤلفاتي»: لعلك حذفته.', true); return; }
    if (k === 'b' && cid === 'new') { ch = normalizeWChapter({ title: name, html, notes }); w.chapters.push(ch); }
    else {
      ch = k === 'b' ? w.chapters.find((c) => c.id === cid) : w.chapters[0];
      if (!ch) { el.disabled = false; wfMsgShow('لم أجد هذا الفصل: لعلك حذفته.', true); return; }
      ch.html = (ch.html || '') + html; Object.assign(ch.notes, notes); ch.updated = Date.now();
    }
  }
  await wrSave(w);
  rdKeep(WF_KEY, to.startsWith('new:') ? (w.kind === 'book' ? `b:${w.id}:new` : `${w.kind[0]}:${w.id}`) : to);
  st.done = { w: w.id, ch: ch.id };
  for (const t of [].concat(st.tp || [])) tpWrLink(t, w, ch); // (v267) its topics keep what he wrote from it
  const where = w.kind === 'book' ? `«${w.title || WR_KINDS.book.none}»، ${wrChName(w, ch)}` : `${WR_KINDS[w.kind].one} «${w.title || WR_KINDS[w.kind].none}»`;
  wfMsgShow(`أُضيف إلى ${where} ✓ وحاشيته فيه.`);
  $('wfBtns').innerHTML = '<button type="button" class="primary" data-wf="open">افتحه في «مؤلفاتي»</button><button type="button" class="ghost" data-wf="x">إغلاق</button>';
}
function wfMsgShow(t, err) { const m = $('wfMsg'); if (m) { m.hidden = !t; m.className = `wf-msg${err ? ' rd-err' : ''}`; m.textContent = t; } }
function wfOpenIt() {
  const st = wfState, w = st && st.done && (wrUi.list || []).find((x) => x.id === st.done.w);
  if (!w) return;
  const ch = st.done.ch;
  $('wfDlg').close();
  if (typeof rdState !== 'undefined' && rdState) rdClose();
  if (rdState) return; // (the timer's questions keep the reader open until they are answered)
  if ($('libSheet').open) closeLib();
  ui.tab = 'writing'; wrUi.tab = w.kind; if (w.kind === 'book') wrUi.book = w.id;
  render();
  wrEdit(w, ch);
}
// from a benefit (its window, «✍️ اكتب منه في «مؤلفاتي»»)
function wfBen(id) {
  const f = getBenefit(id);
  if (!f) return;
  const t = String(f.text || '').trim() || String(f.title || '').trim();
  if (!t) { toast('الفائدة بلا نص.'); return; }
  const b = f.bookId && getBook(f.bookId);
  wfOpen([{ t, note: wfSrc(b ? b.title : benefitBookTitle(f), b ? b.author : '', f.page) }], f.title || '', 0, benCatList(f));
}

// ---------- «🏷 موضوع» and «المكتبة ← المواضيع» (v263, his choice «د: دفتر الموضوع»): a highlight is put under one topic
// or more («الصبر»، «التوحيد»), and the topic gathers what is under it from every book: the material of one chapter ----------
function rdTgAll() {
  tpSync(); // (v266) the topics of the benefits too: one list
  const m = new Map(benCats().map((c) => [c.name, 0]));
  for (const b of S.books) for (const h of b.hl || []) for (const t of h.tg || []) m.set(t, (m.get(t) || 0) + 1);
  return m;
}
// (v266) a benefit made from highlights takes their topics
function rdBenTopics(hs) {
  if (!ldraft || ldraft.kind !== 'benefit' || !ldraft.cats) return;
  for (const t of new Set(hs.flatMap((h) => (h && h.tg) || []))) { const c = benCatCreate(t); if (c && !ldraft.cats.includes(c.id)) ldraft.cats.push(c.id); }
  benCatPickPaint();
}
// (v266, his words «أن تظهر مع خيار جمع النص القدرة على إضافتها ضمن موضوع»): the picked highlights in one topic or more;
// a topic all of them had and he takes off leaves them all
function rdGatherTg() {
  const st = rdState, ids = rdGatherOrd();
  if (!st || !ids.length) return;
  const hs = ids.map(rdHl).filter(Boolean);
  const all = new Set(hs[0].tg || []);
  for (const h of hs.slice(1)) for (const t of [...all]) if (!(h.tg || []).includes(t)) all.delete(t);
  st.tg = { ids, on: new Set(all), was: new Set(all), more: [] };
  $('rdGBar').hidden = true; // it lies over the box
  rdTgPop();
}
function rdTgPop() {
  const st = rdState, t = st && st.tg;
  if (!t) return;
  // (v324) in the tree's order, each with its path
  const ord = new Map(benCatTree().map(({ c }, i) => [c.name, i]));
  const all = [...new Set([...rdTgAll().keys(), ...t.more, ...t.on])].sort((a, c) => (ord.has(a) ? ord.get(a) : 1e9) - (ord.has(c) ? ord.get(c) : 1e9) || a.localeCompare(c, 'ar'));
  const lab = (x) => { const c = benCats().find((y) => y.name === x); return c ? benCatPath(c.id) : x; };
  const pop = $('rdPop');
  pop.className = 'rd-pop rd-rem';
  pop.innerHTML = `<b class="rd-ex-h">🏷 ${t.ids.length > 1 ? `موضوع التظليلات المختارة (${t.ids.length})` : 'موضوع هذا التظليل'}</b>
    <p class="note-text explain">يجتمع مع ما تضعه في الموضوع نفسه من كل الكتب ومن الفوائد، في «المكتبة ← المواضيع»، ومنه تصنع فصلاً.</p>
    ${all.length ? `<div class="rd-tgs">${all.map((x) => `<button type="button" class="rd-tg" data-rd="tg" data-v="${esc(x)}" aria-pressed="${t.on.has(x)}">${t.on.has(x) ? '✓ ' : ''}${esc(lab(x))}</button>`).join('')}</div>` : ''}
    <div class="rd-tgnew"><input type="text" id="rdTgIn" dir="rtl" autocomplete="off" maxlength="40" placeholder="موضوع جديد، مثل: الصبر"><button type="button" class="ghost" data-rd="tgadd">أضف</button></div>
    <div class="btn-row"><button type="button" class="primary" data-rd="tgsave">احفظ</button><button type="button" class="ghost" data-rd="popx">إغلاق</button></div>`;
  pop.hidden = false;
  const inp = $('rdTgIn');
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rdTgAdd(); } });
  if (!all.length) setTimeout(() => inp.focus(), 50);
}
function rdTgAdd() {
  const t = rdState && rdState.tg, inp = $('rdTgIn');
  if (!t || !inp) return;
  const x = inp.value.replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!x) { rdMsg('اكتب اسم الموضوع أولاً.'); return; }
  t.more.push(x); t.on.add(x);
  rdTgPop();
}
function rdTgSave() {
  const st = rdState, t = st && st.tg, hs = t ? t.ids.map(rdHl).filter(Boolean) : [];
  if (!hs.length) { if (st) st.tg = null; rdPopHide(); return; }
  const inp = $('rdTgIn');
  if (inp && inp.value.trim()) { rdTgAdd(); }
  for (const h of hs) {
    const a = [...new Set([...(h.tg || []).filter((x) => !t.was.has(x) || t.on.has(x)), ...t.on])];
    delete h.tg;
    Object.assign(h, rdTgKeep(a));
  }
  for (const x of t.on) benCatCreate(x); // in the one list, for the benefits too
  st.tg = null;
  save();
  rdPopHide();
  const many = hs.length > 1;
  if (many) rdGather(false);
  if (!t.on.size) rdMsg(many ? 'لا موضوع مشترك لها الآن.' : 'لا موضوع لهذا التظليل الآن.');
  else rdMsg(`${many ? `${hs.length} تظليلات ` : ''}في ${[...t.on].map((x) => `«${x}»`).join(' و')} ✓`);
  // their texts are read now, one after another, so the topic has them ready for a chapter (read once, not paid for again)
  if (AI.on()) (async () => { for (const h of hs) if (!h.t && !(await rdRead(h, null, (m, err) => { if (err) rdMsg(m, true); }))) return; })();
}
// the topics with what is under them, in the order of the books and their pages
// (v266) and the benefits put under them; a highlight whose benefit (with a text) is in the same topic is shown once, as its benefit
function lbTags() {
  tpSync();
  const m = new Map(), put = (t, it) => { if (!m.has(t)) m.set(t, []); m.get(t).push(it); };
  for (const f of S.benefits) for (const t of benCatList(f)) put(t, { f });
  for (const b of S.books) for (const h of b.hl || []) for (const t of h.tg || []) {
    const f = h.ben && getBenefit(h.ben);
    if (!(f && String(f.text || '').trim() && benCatList(f).includes(t))) put(t, { b, h });
  }
  const pgOf = (f) => (f.page === '' ? 1e9 : Number(f.page) || 1e9);
  const key = ({ b, h, f }) => (f ? [benefitBookTitle(f), pgOf(f), 0] : [b.title, rdBookPage(b, h.p) || h.p, h.r[0] ? h.r[0][1] : 0]);
  return [...m].map(([name, items]) => ({ name, items: tpOrd(name, items.sort((x, y) => { const [a1, a2, a3] = key(x), [c1, c2, c3] = key(y); return a1.localeCompare(c1, 'ar') || a2 - c2 || a3 - c3; })) }))
    .sort((a, c) => a.name.localeCompare(c.name, 'ar'));
}
// (v268, his request «تغيير مكان الاقتباسات»): the order he set with ▲▼ is kept on the topic (S.settings.benCats, `ord`:
// the items' keys), so it syncs; what came after he ordered it goes at the end, in the order of the books and pages
const lbTgKey = ({ h, f }) => (f ? `f:${f.id}` : `h:${h.id}`);
function tpOrd(name, items) {
  const c = benCats().find((x) => x.name === name), ord = c && Array.isArray(c.ord) ? c.ord : [];
  if (!ord.length) return items;
  const at = new Map(ord.map((k, i) => [k, i])), pos = (x) => (at.has(lbTgKey(x)) ? at.get(lbTgKey(x)) : 1e9);
  return items.map((x, i) => [x, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map((a) => a[0]);
}
function tpMove(name, key, d) {
  const tag = lbTags().find((x) => x.name === name), c = benCats().find((x) => x.name === name) || benCatCreate(name);
  if (!tag || !c) return;
  const keys = tag.items.map(lbTgKey), i = keys.indexOf(key), j = i + d;
  if (i < 0 || j < 0 || j >= keys.length) return;
  [keys[i], keys[j]] = [keys[j], keys[i]];
  S.settings.benCats = benCats().map((x) => (x.id === c.id ? { ...x, ord: keys } : x));
  save(); render();
}
// (v268, his request «تعديل عنوان الموضوع»): the new name on the topic, its benefits (by id) and its highlights (by name)
function tpNameSave(name, to) {
  to = String(to || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!to) { toast('اكتب اسم الموضوع أولاً.'); return; }
  if (to !== name && benCats().some((x) => x.name === to)) { toast(`«${to}» موضوع موجود: اختر اسماً آخر.`); return; }
  const c = benCats().find((x) => x.name === name) || benCatCreate(name);
  if (c && to !== name) { tpRename(name, to); S.settings.benCats = benCats().map((x) => (x.id === c.id ? { ...x, name: to } : x)); }
  libShelf.tgRen = ''; libShelf.tag = to;
  save(); render();
  if (to !== name) toast(`صار اسمه «${to}» ✓`);
}
const lbTgNote = ({ b, h, f }) => (f ? wfSrc(benefitBookTitle(f) === 'بلا كتاب' ? '' : benefitBookTitle(f), (getBook(f.bookId) || {}).author, f.page) : wfSrc(b.title, b.author, rdBookPage(b, h.p)));
// the text a topic gives: the highlight's read text, the benefit's text (else what is drawn from it)
const lbTgText = ({ h, f }) => (f ? String(f.text || f.lesson || '').trim() : h.t);
// (v267, his request «في الموضوع اجعل داخل كل موضوع ما اخترت أن أكتب فيه مع الإشارة إلى أنها مقالة أو منشور أو كتاب»):
// what «✍️ اكتب منه» of a topic wrote into is kept on the topic (S.settings.benCats, `wr`: [{ w, ch, k, t }]), so it syncs
const TP_WR_K = { book: '📚 كتاب', article: '📝 مقالة', post: '💬 منشور' };
function tpWrLink(name, w, ch) {
  const c = benCats().find((x) => x.name === name) || benCatCreate(name);
  if (!c) return;
  const t = w.kind === 'book' ? `«${w.title || WR_KINDS.book.none}»، ${wrChName(w, ch)}` : `«${w.title || WR_KINDS[w.kind].none}»`;
  const wr = (c.wr || []).filter((x) => !(x.w === w.id && x.ch === ch.id));
  S.settings.benCats = benCats().map((x) => (x.id === c.id ? { ...x, wr: [{ w: w.id, ch: ch.id, k: w.kind, t }, ...wr] } : x));
  save();
}
const tpWrOf = (name) => { const c = benCats().find((x) => x.name === name); return c && Array.isArray(c.wr) ? c.wr.filter((x) => x && x.w && TP_WR_K[x.k]) : []; };
function tpWrHTML(name) {
  const wr = tpWrOf(name);
  if (!wr.length) return '';
  const v = encodeURIComponent(name);
  return `<div class="lb-tg-wr"><b>✍️ كتبتَ منه</b>${wr.map((x) => `<button type="button" class="ghost sm" data-action="lbt-wr" data-v="${v}|${x.w}|${x.ch}"><span class="lb-tg-k">${TP_WR_K[x.k]}</span>${esc(x.t || '')}</button>`).join('')}</div>`;
}
async function tpWrOpen(v) {
  const [nm, wid, cid] = String(v).split('|'), name = decodeURIComponent(nm);
  const list = await lbSumBooks(), w = list.find((x) => x.id === wid), ch = w && (w.chapters.find((c) => c.id === cid) || w.chapters[0]);
  if (!w || !ch) {
    const c = benCats().find((x) => x.name === name);
    if (c) { S.settings.benCats = benCats().map((x) => (x.id === c.id ? { ...x, wr: (x.wr || []).filter((y) => y.w !== wid || (w && y.ch !== cid)) } : x)); save(); render(); }
    toast('لم أجده في «مؤلفاتي»: لعلك حذفته.');
    return;
  }
  libShelf.tag = name;
  if ($('libSheet').open) closeLib();
  ui.tab = 'writing'; wrUi.tab = w.kind; if (w.kind === 'book') wrUi.book = w.id;
  render();
  wrEdit(w, ch.id);
}
// (v324) the tree: a main topic is a card, its branches inside it, each level its colour; the number is what is in the topic
// and its branches. Writing, copying and the Word or PDF file take the branches too; ▲▼ orders what is in the topic itself.
function tpDeep(name, by) {
  const c = benCats().find((x) => x.name === name);
  if (!c) return by.get(name) || [];
  const seen = new Set(), out = [], ids = [c.id, ...benCatTree(c.id).map((x) => x.c.id)];
  for (const id of ids) for (const it of by.get(benCatName(id)) || []) if (it.f) seen.add(lbTgKey(it));
  // a highlight whose benefit (with a text) is in a branch is shown once, as its benefit
  for (const id of ids) for (const it of by.get(benCatName(id)) || []) {
    const k = lbTgKey(it), f = it.h && it.h.ben && getBenefit(it.h.ben);
    if (seen.has(k) && !it.f) continue;
    if (it.h && f && String(f.text || '').trim() && seen.has(`f:${f.id}`)) continue;
    if (it.f && out.includes(it)) continue;
    if (!it.f) seen.add(k);
    if (it.f && out.some((x) => x.f && x.f.id === it.f.id)) continue;
    out.push(it);
  }
  return out;
}
const lbTagsBy = (tags) => new Map(tags.map((t) => [t.name, t.items]));
function lbTagsHTML(tags) {
  if (!benCats().length) return '<p class="empty">لا شيء في المواضيع بعد. اختر موضوعاً في الفائدة، أو في القارئ «📎 اجمع» ثم «🏷 في موضوع».</p>';
  const by = lbTagsBy(tags), openC = benCats().find((x) => x.name === libShelf.tag);
  const node = (cat, d) => {
    const name = cat.name, items = by.get(name) || [], deep = tpDeep(name, by), kids = benCatKids(cat.id), v = encodeURIComponent(name);
    const nh = deep.filter((x) => x.h).length, nf = deep.length - nh;
    const nb = new Set(deep.map((x) => (x.f ? benefitBookTitle(x.f) : x.b.title))).size;
    // (v326, his words «ما يحتاج الترتيب، يكون في المنتج النهائي»): no ▲▼ on the items; the order he saved stays as it is
    const mv = () => '';
    const ren = libShelf.tgRen === name ? `<div class="lb-tg-ren"><input type="text" id="lbTgName" dir="rtl" value="${esc(name)}" maxlength="40" autocomplete="off" data-novoice aria-label="اسم الموضوع"><button type="button" class="primary sm" data-action="lbt-rensave" data-v="${v}">احفظ الاسم</button><button type="button" class="ghost sm" data-action="lbt-renx" data-v="${v}">إلغاء</button></div>` : '';
    const add = libShelf.tgAdd === name ? `<div class="lb-tg-ren"><input type="text" id="lbTgAdd" dir="rtl" maxlength="40" autocomplete="off" data-novoice placeholder="فرع جديد تحت «${esc(name)}»" aria-label="فرع جديد"><button type="button" class="primary sm" data-action="lbt-addsave" data-v="${v}">أضفه</button><button type="button" class="ghost sm" data-action="lbt-addx" data-v="${v}">إلغاء</button></div>` : '';
    const open = openC && (openC.id === cat.id || benCatIn(openC.id, cat.id));
    const say = [nh ? plural(nh, 'تظليل واحد', 'تظليلان', 'تظليلات', 'تظليلاً') : '', nf ? plural(nf, 'فائدة واحدة', 'فائدتان', 'فوائد', 'فائدة') : '', deep.length ? `من ${plural(nb, 'كتاب واحد', 'كتابين', 'كتب', 'كتاباً')}` : 'لا شيء فيه بعد', kids.length ? plural(kids.length, 'فرع واحد', 'فرعان', 'فروع', 'فرعاً') : ''].filter(Boolean).join(' | ');
    return `<details class="lb-sum lb-node lb-d${Math.min(d, 3)}"${open ? ' open' : ''} data-tg="${esc(name)}">
      <summary><span class="lb-nh"><b>${d ? '' : '🏷 '}${esc(name)}</b><span class="lb-cnt">${digitsOut(String(deep.length))}</span></span><span class="book-line">${say}</span></summary>
      ${ren}${add}${items.length ? `<div class="lb-tg-list">${items.map(({ b, h, f }, i) => f ? `<div class="lb-tg-it lb-tg-ben">
        <small><span class="lb-tg-k">💡 فائدة</span>${esc(lbTgNote({ f }))}</small>
        ${f.title ? `<b>${esc(f.title)}</b>` : ''}${lbTgText({ f }) ? `<p>${esc(lbTgText({ f }))}</p>` : ''}
        <div class="lb-tg-act"><button type="button" class="ghost sm" data-action="lbt-ben" data-v="${f.id}">افتح الفائدة</button>${mv({ f }, i)}</div>
      </div>` : `<div class="lb-tg-it">
        <small>${esc(lbTgNote({ b, h }))}</small>
        ${h.t ? `<p>${esc(h.t)}</p>` : '<p class="note-text">لم يُقرأ نصه بعد. افتحه في القارئ واضغط عليه، ثم «انسخ نصه»، فيُقرأ.</p>'}
        <div class="lb-tg-act"><button type="button" class="ghost sm" data-action="lbt-go" data-v="${b.id}:${h.p}">افتحه في القارئ</button>${mv({ h }, i)}</div>
      </div>`).join('')}</div>` : ''}
      ${kids.length ? `<div class="lb-kids">${kids.map((k) => node(k, d + 1)).join('')}</div>` : ''}
      ${tpWrHTML(name)}
      <div class="btn-row"><button type="button" class="primary" data-action="lbt-wf" data-v="${v}">✍️ اكتب منه في «مؤلفاتي»</button><button type="button" class="ghost" data-action="lbt-add" data-v="${v}">＋ فرع تحته</button><button type="button" class="ghost" data-action="lbt-ren" data-v="${v}">✎ غيّر اسمه</button><button type="button" class="ghost" data-action="lbt-copy" data-v="${v}">انسخ نصوصه</button><button type="button" class="ghost" data-action="lbt-x" data-f="word" data-v="${v}">📄 فوائده وورد</button><button type="button" class="ghost" data-action="lbt-x" data-f="pdf" data-v="${v}">فوائده PDF</button><button type="button" class="ghost danger" data-action="lbt-del" data-v="${v}">احذف الموضوع</button></div>
    </details>`;
  };
  return `<div class="btn-row"><button type="button" class="ghost sm" data-action="ben-cats">🏷 رتّب المواضيع وانقلها</button></div><div class="lb-sums lb-tree">${benCatKids('').map((c) => node(c, 0)).join('')}</div>`;
}
let lbtDelArmed = '';
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-action^="lbt-"]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'lbt-go') { const [bid, p] = el.dataset.v.split(':'); rdOpen(bid, Number(p)); return; }
  if (a === 'lbt-ben') { if (getBenefit(el.dataset.v)) openLib('benefit', el.dataset.v); return; }
  if (a === 'lbt-wr') { tpWrOpen(el.dataset.v); return; }
  const name = decodeURIComponent(el.dataset.v || ''), tags = lbTags(), c0 = benCats().find((x) => x.name === name);
  if (!c0 && !tags.some((x) => x.name === name)) return;
  const tag = { name, items: tpDeep(name, lbTagsBy(tags)) }; // (v324) with its branches
  libShelf.tag = name;
  if (a === 'lbt-add' || a === 'lbt-addx') { libShelf.tgAdd = a === 'lbt-add' ? name : ''; render(); if (a === 'lbt-add') setTimeout(() => { const i = $('lbTgAdd'); if (i) i.focus(); }, 50); return; }
  if (a === 'lbt-addsave') {
    const to = String(($('lbTgAdd') || {}).value || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!to) { toast('اكتب اسم الفرع أولاً.'); return; }
    const had = benCats().find((x) => x.name === to), par = c0 || benCatCreate(name);
    if (had) { toast(`«${to}» موضوع موجود في «${benCatPath(had.id)}». انقله من «رتّب المواضيع وانقلها».`); return; }
    benCatCreate(to, par && par.id);
    libShelf.tgAdd = ''; libShelf.tag = to;
    save(); render(); toast(`أُضيف «${to}» تحت «${name}» ✓`);
    return;
  }
  if (a === 'lbt-x') {
    const c = c0 || benCatCreate(name), list = c ? benCatBens(c.id) : [];
    if (!list.length) { toast('لا فوائد في هذا الموضوع ولا في فروعه بعد.'); return; }
    benExport(list, name, benCatKids(c.id).length ? `tree:${c.id}` : 'flat', el.dataset.f === 'pdf' ? 'pdf' : 'word');
    return;
  }
  if (a === 'lbt-up' || a === 'lbt-dn') { tpMove(name, el.dataset.k, a === 'lbt-up' ? -1 : 1); return; }
  if (a === 'lbt-ren' || a === 'lbt-renx') { libShelf.tgRen = a === 'lbt-ren' ? name : ''; render(); if (a === 'lbt-ren') setTimeout(() => { const i = $('lbTgName'); if (i) { i.focus(); i.select(); } }, 50); return; }
  if (a === 'lbt-rensave') { tpNameSave(name, ($('lbTgName') || {}).value); return; }
  const read = tag.items.filter(lbTgText);
  if (a === 'lbt-wf') {
    if (!read.length) { toast('لا نص في هذا الموضوع بعد.'); return; }
    wfOpen(read.map((x) => ({ t: lbTgText(x), note: lbTgNote(x) })), name, tag.items.length - read.length, name);
    return;
  }
  if (a === 'lbt-copy') {
    if (!read.length) { toast('لا نص في هذا الموضوع بعد.'); return; }
    navigator.clipboard.writeText(`${name}\n\n${read.map((x) => `${lbTgText(x)}\n(${lbTgNote(x)})`).join('\n\n')}`).then(() => toast('نُسخت نصوصه'), () => toast('تعذّر النسخ'));
    return;
  }
  if (a === 'lbt-del') {
    if (lbtDelArmed !== name) { lbtDelArmed = name; el.textContent = 'متأكد؟ تبقى التظليلات والفوائد، وفروعه تصعد مكانه'; el.classList.add('armed'); setTimeout(() => { if (lbtDelArmed === name) lbtDelArmed = ''; if (el.isConnected) { el.textContent = 'احذف الموضوع'; el.classList.remove('armed'); } }, 4000); return; }
    lbtDelArmed = '';
    tpRename(name, '');
    const c = benCats().find((x) => x.name === name);
    if (c) { benCatDrop(c.id); for (const f of S.benefits) if ((f.cats || []).includes(c.id)) f.cats = f.cats.filter((x) => x !== c.id); if (benUi.cat === c.id) benUi.cat = ''; }
    libShelf.tag = '';
    save(); render(); toast(`حُذف الموضوع «${name}»، وبقيت تظليلاته`);
  }
});

// ---------- «🖼 الصفحة صورة» (v305, his words «أضف القدرة على تحويل صفحة من الكتاب كاملة أو جزئية صورة تنشر أعني الورقة
// نفسها» and his choice after the pictures): the page as it is in the file, on white paper whatever the reader's colours,
// with his highlights, pen and text boxes if he keeps them, whole or the part he frames; saved or shared as a picture ----------
const RD_PIM_W = 1600; // the picture's width in pixels (sharp enough to post, light enough for a phone)
function rdPimOpen() {
  const st = rdState, b = rdBook();
  if (!st || !b || !st.doc) return;
  rdBubbleHide(); rdTxDone(); rdPopHide();
  const p = st.cur;
  st.pim = { p, part: false, box: [0.06, 0.2, 0.88, 0.3], hl: true, ink: true, tx: true, base: null, cv: null, gen: 0 };
  $('rdPim').hidden = false;
  rdPimShow();
  rdPimBase(st.pim);
}
function rdPimClose() {
  const el = $('rdPim');
  if (el) { el.hidden = true; el.innerHTML = ''; }
  if (rdState) rdState.pim = null;
}
function rdPimShow() {
  const st = rdState, P = st && st.pim, b = rdBook(), el = $('rdPim');
  if (!P || !b || !el) return;
  const has = { hl: b.hl.some((h) => h.p === P.p), ink: (b.ink || []).some((k) => k.p === P.p), tx: (b.tx || []).some((x) => x.p === P.p && x.t.trim()) };
  const chip = (k, name) => (has[k] ? `<button type="button" class="chip" data-rd="pimt" data-v="${k}" aria-pressed="${P[k]}">${P[k] ? '✓ ' : ''}${name}</button>` : '');
  const chips = chip('hl', 'بتظليلاتي') + chip('ink', 'بكتابة القلم') + chip('tx', 'بمربعات النص');
  if (!el.firstElementChild) {
    el.innerHTML = `<div class="rd-pim-in" role="dialog" aria-label="الصفحة صورة">
      <div class="rd-pim-h"><b>🖼 الصفحة صورة | ${esc(rdPgName(b, P.p))}</b><button type="button" class="icon-btn" data-rd="pimx" aria-label="أغلق">✕</button></div>
      <div class="seg" id="rdPimSeg"></div>
      <div class="rd-pim-pv" id="rdPimPv"><p class="rd-wait"><span class="spin"></span> تُرسم الصفحة…</p></div>
      <p class="note-text rd-pim-tip" id="rdPimTip"></p>
      <div class="rd-pim-cs" id="rdPimCs"></div>
      <div class="rd-pim-bar"><button type="button" class="primary" data-rd="pimout" data-v="save">⬇ احفظ الصورة</button><button type="button" data-rd="pimout" data-v="share">↗ شارك</button></div>
    </div>`;
    rdPimDragOn($('rdPimPv'));
  }
  $('rdPimSeg').innerHTML = `<button type="button" data-rd="pimpart" data-v="0" aria-pressed="${!P.part}">الصفحة كاملة</button><button type="button" data-rd="pimpart" data-v="1" aria-pressed="${P.part}">جزء منها</button>`;
  $('rdPimTip').textContent = P.part ? 'اسحب الإطار أو أطرافه على ما تريد نشره.' : '';
  $('rdPimTip').hidden = !P.part;
  $('rdPimPv').classList.toggle('part', P.part); // (the frame is dragged there; the whole page lets the sheet scroll)
  $('rdPimCs').innerHTML = chips;
  $('rdPimCs').hidden = !chips;
  rdPimFrame();
}
// the frame of «جزء منها» over the preview, with a round handle at each corner
function rdPimFrame() {
  const P = rdState && rdState.pim, pv = $('rdPimPv');
  if (!P || !pv) return;
  let f = pv.querySelector('.rd-pim-fr');
  if (!P.part || !P.cv) { if (f) f.remove(); return; }
  if (!f) {
    f = document.createElement('div');
    f.className = 'rd-pim-fr';
    f.innerHTML = ['tr', 'tl', 'br', 'bl'].map((k) => `<span class="rd-pim-hd" data-h="${k}"></span>`).join('');
    pv.append(f);
  }
  const [x, y, w, h] = P.box, pct = (n) => `${n * 100}%`;
  Object.assign(f.style, { left: pct(x), top: pct(y), width: pct(w), height: pct(h) });
}
function rdPimDragOn(pv) {
  let d = null;
  pv.addEventListener('pointerdown', (e) => {
    const P = rdState && rdState.pim, cv = pv.querySelector('canvas');
    if (!P || !P.part || !cv) return;
    const hd = e.target.closest('.rd-pim-hd'), r = cv.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const [x, y, w, h] = P.box;
    const inside = fx >= x && fx <= x + w && fy >= y && fy <= y + h;
    if (!hd && !inside) return;
    e.preventDefault();
    try { pv.setPointerCapture(e.pointerId); } catch {}
    d = { id: e.pointerId, h: hd ? hd.dataset.h : '', fx, fy, box: P.box.slice(), r };
  });
  pv.addEventListener('pointermove', (e) => {
    const P = rdState && rdState.pim;
    if (!d || !P || e.pointerId !== d.id) return;
    const dx = (e.clientX - d.r.left) / d.r.width - d.fx, dy = (e.clientY - d.r.top) / d.r.height - d.fy;
    let [x, y, w, h] = d.box;
    const MIN = 0.06, cl = (v, a, z) => Math.min(z, Math.max(a, v));
    if (!d.h) { x = cl(x + dx, 0, 1 - w); y = cl(y + dy, 0, 1 - h); }
    else {
      let x1 = x, y1 = y, x2 = x + w, y2 = y + h;
      if (d.h[1] === 'l') x1 = cl(x1 + dx, 0, x2 - MIN); else x2 = cl(x2 + dx, x1 + MIN, 1);
      if (d.h[0] === 't') y1 = cl(y1 + dy, 0, y2 - MIN); else y2 = cl(y2 + dy, y1 + MIN, 1);
      x = x1; y = y1; w = x2 - x1; h = y2 - y1;
    }
    P.box = [x, y, w, h];
    rdPimFrame();
  });
  const up = (e) => { if (d && e.pointerId === d.id) d = null; };
  pv.addEventListener('pointerup', up);
  pv.addEventListener('pointercancel', up);
}
// the page alone, drawn once from the file on white
async function rdPimBase(P) {
  const st = rdState;
  try {
    const page = await st.doc.getPage(P.p);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: RD_PIM_W / vp1.width });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    if (!rdState || rdState.pim !== P) return;
    P.base = cv;
    await rdPimCompose();
  } catch {
    if (rdState && rdState.pim === P) $('rdPimPv').innerHTML = '<p class="note-text">تعذّر رسم الصفحة.</p>';
  }
}
// the page and what he keeps of his own on it, as the reader shows them on white paper
async function rdPimCompose() {
  const st = rdState, P = st && st.pim, b = rdBook();
  if (!P || !P.base || !b) return;
  const my = ++P.gen;
  P.cv = null; // what is saved waits for this drawing (a chip just changed)
  const W = P.base.width, H = P.base.height;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.drawImage(P.base, 0, 0);
  if (P.hl) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.72;
    for (const h of b.hl) {
      if (h.p !== P.p) continue;
      ctx.fillStyle = rdColor(h.c);
      for (const r of rdRowsMeet(h.r)) {
        const x = r[0] * W, y = r[1] * H, w = r[2] * W, hh = r[3] * H, k = Math.min(4 * W / 400, hh / 3);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, w, hh, k); else ctx.rect(x, y, w, hh);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  const ks = (b.ink || []).filter((k) => k.p === P.p);
  if (P.ink && ks.length) {
    const vh = Math.round(10000 * H / W);
    const svg = (list) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10000 ${vh}" width="${W}" height="${H}"><defs><filter id="rdGrain" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.35"/><feComposite in="SourceGraphic" operator="in"/></filter></defs><style>path{fill:none;stroke-linecap:round;stroke-linejoin:round}.ik-h{stroke-linecap:butt;opacity:.38}.ik-c{opacity:.9;filter:url(#rdGrain)}.ik-f{stroke:none}</style>${list.map(rdInkSvg).join('')}</svg>`;
    const lay = async (list, mode) => {
      if (!list.length) return;
      const url = URL.createObjectURL(new Blob([svg(list)], { type: 'image/svg+xml' }));
      try { const im = new Image(); im.src = url; await im.decode(); ctx.save(); ctx.globalCompositeOperation = mode; ctx.drawImage(im, 0, 0, W, H); ctx.restore(); } catch {} finally { URL.revokeObjectURL(url); }
    };
    await lay(ks.filter((k) => k.t === 'h'), 'multiply'); // the highlighter under the rest, as on paper
    await lay(ks.filter((k) => k.t !== 'h'), 'source-over');
  }
  if (P.tx) for (const x of (b.tx || [])) if (x.p === P.p && x.t.trim()) await rdPimTx(ctx, x, W);
  if (!rdState || rdState.pim !== P || my !== P.gen) return;
  P.cv = cv;
  const pv = $('rdPimPv');
  pv.querySelector('canvas')?.remove(); pv.querySelector('.rd-wait')?.remove();
  cv.setAttribute('aria-label', 'الصفحة');
  pv.prepend(cv);
  rdPimFrame();
}
// a text box: its lines as the browser breaks them in its width, written on the canvas, in its frame
async function rdPimTx(ctx, x, W) {
  const fs = W * x.s / 1000, ff = x.f ? `'${x.f}', ` : '';
  const app = getComputedStyle(document.body).fontFamily;
  rdTxFont(x.f);
  try { if (x.f) await document.fonts.load(`${fs}px '${x.f}'`, x.t); await document.fonts.ready; } catch {}
  const div = document.createElement('div');
  div.dir = 'rtl';
  Object.assign(div.style, { position: 'fixed', left: '-99999px', top: '0', visibility: 'hidden', boxSizing: 'border-box', width: `${x.w * W}px`, padding: `${0.25 * fs}px ${0.45 * fs}px`, fontSize: `${fs}px`, fontFamily: `${ff}${app}`, lineHeight: '1.55', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'start', direction: 'rtl' });
  div.textContent = x.t;
  document.body.append(div);
  const box = div.getBoundingClientRect(), node = div.firstChild, lines = [];
  const rg = document.createRange(), re = /\S+/g;
  let m;
  while ((m = re.exec(x.t))) {
    rg.setStart(node, m.index); rg.setEnd(node, m.index + m[0].length);
    const rs = rg.getClientRects();
    for (const r of rs) { // a word the browser broke across two lines gives two boxes
      const top = Math.round(r.top - box.top), L = lines.find((l) => Math.abs(l.top - top) < fs * 0.5);
      if (L) { L.a = Math.min(L.a, m.index); L.z = Math.max(L.z, m.index + m[0].length); L.cy = (r.top + r.bottom) / 2 - box.top; }
      else lines.push({ top, a: m.index, z: m.index + m[0].length, cy: (r.top + r.bottom) / 2 - box.top });
      if (rs.length > 1) break; // (the second part is rare; its words are kept whole on the first line's string)
    }
  }
  const hgt = Math.max(box.height, fs * 1.55 + 0.5 * fs);
  div.remove();
  const col = rdTxColor(x.c), X = x.x * W, Y = x.y * ctx.canvas.height, w = x.w * W;
  const pw = (rdPg(rdState.pim.p) || {}).offsetWidth || 400; // his frame is one screen pixel at the page's width there
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(X, Y, w, hgt);
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, W / pw); ctx.strokeRect(X, Y, w, hgt);
  ctx.fillStyle = col; ctx.font = `${fs}px ${ff}${app}`; ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const l of lines.sort((p, q) => p.top - q.top)) ctx.fillText(x.t.slice(l.a, l.z), X + w - 0.45 * fs, Y + l.cy);
  ctx.restore();
}
async function rdPimOut(share) {
  const st = rdState, P = st && st.pim, b = rdBook();
  if (!P || !P.cv || !b) { rdMsg('انتظر حتى تُرسم الصفحة.'); return; }
  let cv = P.cv;
  if (P.part) {
    const [x, y, w, h] = P.box, W = cv.width, H = cv.height;
    const c = document.createElement('canvas');
    c.width = Math.round(w * W); c.height = Math.round(h * H);
    c.getContext('2d').drawImage(cv, Math.round(x * W), Math.round(y * H), c.width, c.height, 0, 0, c.width, c.height);
    cv = c;
  }
  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  if (!blob) { rdMsg('تعذّر رسم الصورة.'); return; }
  const name = `mahami-page-${P.p}-${today()}.png`;
  if (share) {
    const file = new File([blob], name, { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    rdMsg('المشاركة غير متاحة هنا: احفظ الصورة ثم شاركها.');
    return;
  }
  downloadBlob(blob, name);
  rdMsg('حُفظت الصورة في التنزيلات.');
}
