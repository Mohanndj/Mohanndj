// v212 «صورة المنشور» (his ask: «أريد في ضمن كتاباتي في المنشورات… صناعة مثل هذه الصورة بخطوط جميلة وتحديدات صفرا بهذه
// الطريقة التي تشعر وكأنها تحديد باليد لا كمبيوتر»، then «اجعل قدرة على تغيير الخط لخطوط أنيقة» and «نفذ»): a post of «مؤلفاتي»
// drawn as a picture: three looks, twelve fonts, three sizes, a signature, and marks that look drawn by hand
// (a yellow highlight, a line under, a circle) that he puts on the words in the post's editor.

// ---- the marks in the editor: <span data-mk="hl|ul|cr"> (kept by wrSafe)
const PI_MK = { hl: 'تحديد أصفر', ul: 'خط تحته', cr: 'دائرة' };
function wrMk(kind, body) {
  const sel = getSelection();
  if (!sel.rangeCount || !body.contains(sel.anchorNode) || !body.contains(sel.focusNode)) { toast('حدّد الكلام في المنشور أولاً'); return false; }
  const r = sel.getRangeAt(0);
  const up = (n) => { for (let e = n && (n.nodeType === 1 ? n : n.parentNode); e && e !== body; e = e.parentNode) if (e.dataset && e.dataset.mk) return e; return null; };
  const unwrap = (e) => { const p = e.parentNode; while (e.firstChild) p.insertBefore(e.firstChild, e); e.remove(); p.normalize(); };
  const inside = [...body.querySelectorAll('span[data-mk]')].filter((e) => r.intersectsNode(e));
  if (kind === 'x' || r.collapsed) { // «✕», or the cursor in a mark: the marks there go
    const here = r.collapsed ? [up(r.startContainer)].filter((e) => e && (kind === 'x' || e.dataset.mk === kind)) : inside;
    if (!here.length) { toast(kind === 'x' || !r.collapsed ? 'لا علامة في المحدد' : 'حدّد الكلام أولاً'); return false; }
    here.forEach(unwrap);
    return true;
  }
  const same = up(r.startContainer);
  if (same && same === up(r.endContainer) && same.dataset.mk === kind) { unwrap(same); return true; } // the same mark again takes it off
  // the text in the selection, node by node (so a mark may cross bold, a colour, and lines)
  const texts = [];
  const tw = document.createTreeWalker(r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentNode : r.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  for (let t = tw.nextNode(); t; t = tw.nextNode()) if (r.intersectsNode(t) && t.textContent.trim()) texts.push(t);
  if (!texts.length) { toast('حدّد الكلام أولاً'); return false; }
  const sc = r.startContainer, so = r.startOffset, ec = r.endContainer, eo = r.endOffset;
  const made = [];
  for (let t of texts) {
    if (t === ec && eo < t.length) t.splitText(eo);
    if (t === sc && so > 0) t = t.splitText(so);
    if (!t.textContent.trim()) continue;
    const old = up(t);
    if (old) { // (one mark on a word: the old mark keeps the words outside the selection, and leaves this one)
      if (old.dataset.mk === kind) { if (!made.includes(old)) made.push(old); continue; }
      for (const [a, b] of [[() => { const g = document.createRange(); g.setStart(old, 0); g.setEndBefore(t); return g; }, 'before'], [() => { const g = document.createRange(); g.setStartAfter(t); g.setEnd(old, old.childNodes.length); return g; }, 'after']]) {
        const g = a();
        if (g.collapsed) continue;
        const part = g.extractContents();
        if (!part.textContent.trim()) { old[b](part); continue; }
        const c = old.cloneNode(false); c.append(part); old[b](c);
      }
      while (old.firstChild) old.parentNode.insertBefore(old.firstChild, old);
      old.remove();
    }
    const s = document.createElement('span');
    s.dataset.mk = kind;
    t.parentNode.insertBefore(s, t); s.append(t);
    made.push(s);
  }
  if (!made.length) return false;
  for (const e of [...body.querySelectorAll('span[data-mk]')]) if (!e.textContent) e.remove();
  body.normalize();
  const nr = document.createRange();
  nr.setStartBefore(made[0]); nr.setEndAfter(made[made.length - 1]);
  sel.removeAllRanges(); sel.addRange(nr);
  return true;
}

// ---- the picture
// the looks as he saw them (أ like his example, ب paper, ج night); the twelve fonts of the sheet he saw, each at the size that
// looked like the others there
const PI_LOOKS = {
  a: { name: 'كالمثال', bg: '#FCFAF5', font: 'IBM Plex Sans Arabic', base: 50, lh: 2, align: 'justify' },
  b: { name: 'ورقي', bg: '#F3E8D2', font: 'Amiri', base: 52, lh: 1.9, align: 'right', frame: true },
  c: { name: 'ليلي', bg: '#1F2A2E', font: 'El Messiri', base: 52, lh: 2, align: 'justify' },
};
const PI_LHS = [['s', 'ضيق', 0.8], ['n', 'عادي', 1], ['w', 'واسع', 1.2], ['x', 'أوسع', 1.4]]; // line spacing, against the look's own
const PI_INK = { // the colours, by the background: a light one and a dark one
  a: { fg: '#1d1d1d', hl: '#FFD84D', hlop: [0.55, 0.35, 0.3], mul: true, ul: '#2F6DB5', cr: '#C0392B', sig: '#1d1d1d' },
  b: { fg: '#2b2118', hl: '#FFD84D', hlop: [0.55, 0.35, 0.3], mul: true, ul: '#7F1D1D', cr: '#C0392B', sig: '#6b2a2a' },
  dark: { fg: '#EDE6D6', hl: '#EFD37A', hlop: [0.95, 0.6, 0.5], mul: false, hlfg: '#1F2A2E', yc: 0.5, th: 0.36, ul: '#7FB3E0', cr: '#E8C76A', sig: '#E8C76A' },
};
const PI_BGS = ['#FCFAF5', '#F3E8D2', '#EEF3EC', '#1F2A2E'];
const PI_FONTS = [['Amiri', 'أميري', 1.08], ['Noto Naskh Arabic', 'نسخ', 1], ['Scheherazade New', 'شهرزاد', 1.12], ['Markazi Text', 'مركزي', 1.24],
  ['Lateef', 'لطيف', 1.44], ['Mirza', 'ميرزا', 1.24], ['El Messiri', 'المسيري', 1], ['Reem Kufi', 'ريم كوفي', 1.08],
  ['IBM Plex Sans Arabic', 'بلكس', 1], ['Readex Pro', 'ريدكس', 1], ['Noto Kufi Arabic', 'كوفي', 1], ['Aref Ruqaa', 'رقعة', 1.08]];
const PI_SIZES = [['sq', 'مربع', 1080], ['v', 'عمودي', 1350], ['st', 'قصة', 1920]];
const PI_W = 1080;
let piState = null;
let piGen = 0;
let piFontsOn = null;
function piFontsLink() { // (its promise: the sheet loaded, or failed, or 8 seconds)
  if (piFontsOn) return piFontsOn;
  const l = document.createElement('link');
  piFontsOn = new Promise((res) => { l.onload = l.onerror = res; setTimeout(res, 8000); });
  l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?${PI_FONTS.map(([f]) => `family=${f.replace(/ /g, '+')}:wght@400;700`).join('&')}&display=swap`;
  document.head.append(l);
  return piFontsOn;
}
const piDark = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 128; };
const piInk = (o) => (piDark(o.bg) ? PI_INK.dark : PI_INK[o.look === 'b' ? 'b' : 'a']);
function piRnd(seed) { let s = seed; return () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0), ((s ^ (s >>> 7)) >>> 0) % 10000) / 10000; }

function piSheet() {
  let d = $('piSheet');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'piSheet';
  d.className = 'fullscreen';
  d.setAttribute('aria-label', 'صورة المنشور');
  d.innerHTML = `<div class="me-wrap">
    <div class="me-head"><button type="button" class="icon-btn" data-pi="close" aria-label="رجوع">${wrSvg('close')}</button><b class="pi-title">صورة المنشور</b></div>
    <div class="pi-scroll">
      <div class="pi-prev"><canvas id="piCanvas" aria-label="الصورة"></canvas><div id="piHit" hidden></div><small id="piMsg"></small><div id="piSize" class="pi-size"></div></div>
      <div class="pi-opts" id="piOpts"></div>
    </div>
    <div class="pi-bar"><button type="button" class="ghost" data-pi="save">⬇ احفظ الصورة</button><button type="button" class="primary" data-pi="share">↗ شارك</button></div>
  </div>`;
  document.body.append(d);
  d.addEventListener('close', () => { piState = null; });
  d.addEventListener('cancel', (e) => { e.preventDefault(); piClose(); });
  d.addEventListener('click', piClick);
  const cv = d.querySelector('#piCanvas');
  cv.addEventListener('pointerdown', piDown);
  cv.addEventListener('pointermove', piMove);
  cv.addEventListener('pointerup', piUp);
  cv.addEventListener('pointercancel', piUp);
  d.addEventListener('input', (e) => { if (e.target.id === 'piSig' && piState) { piState.o.sig = e.target.value.slice(0, 40); piSoon(); } });
  return d;
}
function piOpen(b) {
  if (!b || b.kind !== 'post') return;
  piFontsLink();
  const d = piSheet();
  piState = { b, o: { look: 'a', bg: PI_LOOKS.a.bg, font: PI_LOOKS.a.font, size: 'v', sig: 'مهند بن جازي', sigOn: true, seed: 3, lh: 'n', mv: {}, sz: {} }, t: 0, blob: null, ai: [], mkSel: '' };
  piOpts();
  if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  piDraw();
}
function piClose() {
  const d = $('piSheet');
  piState = null;
  if (d && d.open) d.close();
}
function piOpts() {
  const o = piState.o, ch = (k, v, txt) => `<button type="button" class="chip" data-pi="${k}" data-v="${v}" aria-pressed="${o[k] === v}">${txt}</button>`;
  $('piOpts').innerHTML = `${AI.on() ? `
    <div class="pi-row pi-airow"><b>الذكاء</b><button type="button" class="ai-btn" data-pi="ai">${icon('spark')}ضع التحديد واختر العرض بالذكاء</button><small class="pi-hint">يُبقي علاماتك ويضيف ما لا يتداخل معها على الصورة وحدها، ويختار المقاس والتباعد وحجم الفقرات. لا يتغير حرف من منشورك.</small></div>` : ''}
    <div class="pi-row"><b>الشكل</b>${Object.entries(PI_LOOKS).map(([k, l]) => ch('look', k, l.name)).join('')}</div>
    <div class="pi-row"><b>الخلفية</b>${PI_BGS.map((c) => `<button type="button" class="pi-sw" data-pi="bg" data-v="${c}" style="background:${c}" aria-label="خلفية" aria-pressed="${o.bg === c}"></button>`).join('')}</div>
    <div class="pi-row pi-fonts"><b>الخط</b>${PI_FONTS.map(([f, n]) => `<button type="button" class="chip" data-pi="font" data-v="${f}" aria-pressed="${o.font === f}" style="font-family:'${f}'">${n}</button>`).join('')}</div>
    <div class="pi-row"><b>التباعد</b>${PI_LHS.map(([k, n]) => ch('lh', k, n)).join('')}</div>
    <div class="pi-row"><b>المقاس</b>${PI_SIZES.map(([k, n]) => ch('size', k, n)).join('')}</div>
    <div class="pi-row"><b>التوقيع</b><input id="piSig" value="${esc(o.sig)}" placeholder="اسمك" aria-label="التوقيع" autocomplete="off" maxlength="40"${o.sigOn ? '' : ' disabled'}><button type="button" class="chip" data-pi="nosig" aria-pressed="${!o.sigOn}">بلا توقيع</button></div>
    <div class="pi-row"><b>المواضع</b><button type="button" class="chip" data-pi="mvreset">↺ أرجع الكل إلى مكانه</button><small class="pi-hint">اسحب أي فقرة أو التوقيع في الصورة بإصبعك، وكبّره أو صغّره من السطر تحت الصورة</small></div>
    <div class="pi-row"><b>الرسم</b><button type="button" class="chip" data-pi="seed">🎲 ارسمه من جديد</button></div>`;
}
function piClick(e) {
  const t = e.target.closest('[data-pi]');
  if (!t || !piState) return;
  const a = t.dataset.pi, o = piState.o, v = t.dataset.v;
  if (a === 'close') { piClose(); return; }
  if (a === 'save' || a === 'share') { piOut(a === 'share'); return; }
  if (a === 'ai') { piAi(t); return; }
  if (a === 'mkk' || a === 'mkx') { piMkEdit(a === 'mkx' ? '' : v); return; }
  if (a === 'look' && PI_LOOKS[v]) { o.look = v; o.bg = PI_LOOKS[v].bg; o.font = PI_LOOKS[v].font; }
  else if (a === 'bg' && PI_BGS.includes(v)) o.bg = v;
  else if (a === 'font' && PI_FONTS.some((f) => f[0] === v)) o.font = v;
  else if (a === 'size' && PI_SIZES.some((s) => s[0] === v)) o.size = v;
  else if (a === 'lh' && PI_LHS.some((l) => l[0] === v)) o.lh = v;
  else if (a === 'nosig') o.sigOn = !o.sigOn;
  else if (a === 'mvreset') { if (!Object.keys(o.mv).length && !Object.keys(o.sz).length && !Object.keys(o.big || {}).length) { $('piMsg').textContent = 'لم تنقل شيئاً ولم تغيّر حجماً بعد: اسحب فقرة أو التوقيع في الصورة بإصبعك.'; return; } o.mv = {}; o.sz = {}; o.big = {}; piState.mvMsg = 'أُرجع كل شيء إلى مكانه وحجمه.'; }
  else if (a === 'szup' || a === 'szdn') { piStep(a === 'szup'); return; }
  else if (a === 'seed') { o.seed = 1 + Math.floor(Math.random() * 9999); piState.reseed = true; }
  else return;
  const y = $('piOpts').closest('.pi-scroll').scrollTop;
  piOpts();
  $('piOpts').closest('.pi-scroll').scrollTop = y;
  piDraw();
}
function piSoon() { clearTimeout(piState.t); piState.t = setTimeout(() => piState && piDraw(), 350); }

// the post as it will be laid out: footnotes numbered and gathered under it, lists as lines, what is not seen dropped
function piContent(c) {
  const box = document.createElement('div');
  box.innerHTML = wrSafe(c.html || '');
  box.querySelectorAll('.pgbreak').forEach((x) => x.remove());
  box.querySelectorAll('img').forEach((im) => { const p = piState.pics && piState.pics[im.getAttribute('src')]; if (p) { im.width = p.naturalWidth; im.height = p.naturalHeight; } else im.remove(); });
  const notes = [];
  box.querySelectorAll('sup.fn').forEach((s) => {
    const txt = String((c.notes || {})[s.dataset.fn] || '').trim();
    if (!txt) { s.remove(); return; }
    notes.push(txt);
    const m = document.createElement('sup'); m.className = 'pi-fn'; m.textContent = `(${notes.length})`; s.replaceWith(m);
  });
  box.querySelectorAll('ul, ol').forEach((l) => {
    let n = Number(l.getAttribute('start')) || 1;
    for (const li of [...l.children]) {
      const p = document.createElement('p'); p.className = 'pi-li';
      p.append(document.createTextNode(l.nodeName === 'OL' ? `${n++}- ` : '• '), ...li.childNodes);
      l.before(p);
    }
    l.remove();
  });
  // one line spacing for the whole picture (its row «التباعد»), not each paragraph's own; no empty lines
  box.querySelectorAll('[style]').forEach((el) => { el.style.lineHeight = ''; if (!el.getAttribute('style')) el.removeAttribute('style'); });
  [...box.children].forEach((el) => { if (!/^(HR|IMG|TABLE)$/.test(el.nodeName) && !el.textContent.trim() && !el.querySelector('img, table, hr')) el.remove(); });
  if (notes.length) {
    const nb = document.createElement('div'); nb.className = 'pi-notes';
    notes.forEach((t, i) => { const p = document.createElement('p'); p.textContent = `(${i + 1}) ${t}`; nb.append(p); });
    box.append(nb);
  }
  { // numbers as the app shows them (Arabic digits, if that is his setting)
    const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) { const v = digitsOut(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; }
  }
  return box;
}

// the layout is the browser's own (lines, justification, right to left), in a card off the screen at the picture's size;
// the canvas then draws each word where it stands, and the marks around them
const piLh = (o) => +(PI_LOOKS[o.look].lh * (PI_LHS.find((l) => l[0] === o.lh) || PI_LHS[1])[2]).toFixed(2);
function piLab(o, ink, k) {
  const L = PI_LOOKS[o.look], f = PI_FONTS.find((x) => x[0] === o.font) || PI_FONTS[0];
  let lab = $('piLab');
  if (!lab) { lab = document.createElement('div'); lab.id = 'piLab'; lab.setAttribute('aria-hidden', 'true'); document.body.append(lab); }
  const padX = L.frame ? 130 : 110;
  lab.style.cssText = `position:fixed;left:-20000px;top:0;width:${PI_W}px;visibility:hidden;pointer-events:none;`;
  lab.innerHTML = `<div class="pi-card" style="width:${PI_W}px;box-sizing:border-box;padding:0 ${padX}px;font-family:'${o.font}';font-size:${Math.round(L.base * f[2] * k)}px;line-height:${piLh(o)};--pg:${+(piLh(o) * 0.25).toFixed(3)}em;color:${ink.fg};text-align:${L.align};direction:rtl">
    ${L.frame ? '<div class="pi-orn">❁</div>' : ''}<div class="pi-txt"></div>${o.sigOn && o.sig.trim() ? `<div class="pi-sig"><span>${esc(o.sig.trim())}</span></div>` : ''}</div>`;
  lab.querySelector('.pi-txt').append(...piContent(piState.b.chapters[0]).childNodes);
  piAiWrap(lab.querySelector('.pi-txt'));
  const kids = lab.querySelector('.pi-txt').children; // the paragraphs the AI made bigger, in the layout itself (the others make room)
  for (const [id, f] of Object.entries(o.big || {})) { const el = kids[+id.slice(1)]; if (el) { const own = parseFloat(getComputedStyle(el).fontSize) / parseFloat(getComputedStyle(el.parentNode).fontSize) || 1; el.dataset.big = +(f * own).toFixed(3); el.style.fontSize = `${el.dataset.big}em`; } } // (times its own size: a heading stays bigger)
  return lab.querySelector('.pi-card');
}
// two pieces of one word join only between Arabic letters (not before a comma, nor after «ا د ذ ر ز و ة ى ء»)
const PI_MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const piJoins = (a, b) => { const l = a.replace(PI_MARKS, '').slice(-1), f = b.replace(PI_MARKS, '').charAt(0);
  return /[\u0626\u0628\u062A-\u062E\u0633-\u063A\u0640-\u0647\u064A\u066E\u066F\u0678-\u0687\u069A-\u06BF\u06C1\u06CC\u06CE\u06D0\u06D1]/.test(l)
    && /[\u0620-\u064A\u066E-\u06D3\u06FA-\u06FC]/.test(f); };
// each word in its own span (marks the canvas reads back); a word cut by a style keeps its joining (ZWJ)
function piWords(root) {
  const out = [];
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const nodes = [];
  for (let n = tw.nextNode(); n; n = tw.nextNode()) nodes.push(n);
  let prev = null; // the word before, if nothing (space, line, block) stands between
  for (const n of nodes) {
    if (n.nodeType === 1) { if (!/^(B|I|U|S|SPAN)$/.test(n.nodeName)) prev = null; continue; }
    const parts = n.textContent.split(/(\s+)/);
    const frag = document.createDocumentFragment();
    parts.forEach((p, i) => {
      if (!p) return;
      if (/^\s+$/.test(p)) { frag.append(document.createTextNode(p)); prev = null; return; }
      const s = document.createElement('span'); s.className = 'pi-w'; s.textContent = p;
      frag.append(s);
      const w = { el: s, text: p, joinPrev: false, joinNext: false };
      if (i === 0 && prev && piJoins(prev.text, p)) { prev.joinNext = true; w.joinPrev = true; }
      out.push(w);
      prev = i === parts.length - 1 ? w : null;
    });
    n.replaceWith(frag);
  }
  return out;
}

async function piDraw() {
  if (!piState) return;
  const re = piState.reseed; piState.reseed = false;
  const my = ++piGen, o = piState.o, ink = piInk(o), L = PI_LOOKS[o.look];
  piState.blob = null;
  $('piMsg').textContent = 'يُرسم…';
  const sample = (wrPlain(piState.b.chapters[0].html || '') || 'نص').slice(0, 400) + (o.sig || '');
  await piFontsLink();
  if (!piState || my !== piGen) return;
  try {
    await Promise.race([Promise.all([`400 40px "${o.font}"`, `700 40px "${o.font}"`, '700 40px "Aref Ruqaa"'].map((f) => document.fonts.load(f, sample))), new Promise((r) => setTimeout(r, 6000))]);
  } catch {}
  const pics = {};
  for (const m of (piState.b.chapters[0].html || '').matchAll(/src="(data:image\/[^"]+)"/g)) {
    if (pics[m[1]]) continue;
    const im = new Image(); im.src = m[1];
    try { await im.decode(); pics[m[1]] = im; } catch {}
  }
  piState.pics = pics;
  if (!piState || my !== piGen) return;
  const H0 = PI_SIZES.find((s) => s[0] === o.size)[2], padY = L.frame ? 150 : 120;
  // the size that fits the picture (down to 55%); a text longer still makes the picture taller
  let k = 1, card = piLab(o, ink, k), H = H0, long = false;
  if (card.offsetHeight > H0 - 2 * padY) {
    let lo = 0.55, hi = 1;
    card = piLab(o, ink, lo);
    if (card.offsetHeight > H0 - 2 * padY) { k = lo; H = Math.min(card.offsetHeight + 2 * padY, 12000); long = H < 12000 ? 1 : 2; }
    else {
      for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; card = piLab(o, ink, m); if (card.offsetHeight > H0 - 2 * padY) hi = m; else lo = m; }
      k = lo; card = piLab(o, ink, k);
    }
  }
  piState.lay = { card, H, words: piWords(card.querySelector('.pi-txt')) };
  piPaint();
  const nMk = card.querySelectorAll('[data-mk], span[style*="background"]').length;
  const mvMsg = piState.mvMsg || ''; piState.mvMsg = '';
  $('piMsg').textContent = [mvMsg, re ? (nMk ? 'رُسم التحديد والخطوط والدوائر من جديد بيد أخرى.' : 'لا تحديد ولا خط ولا دائرة في هذا المنشور، وهذا الزر يعيد رسمها وحدها. ضعها من أدوات المنشور أولاً.') : '',
    long === 2 ? 'النص أطول مما تسعه صورة واحدة، فقُطع آخره.' : long ? 'النص طويل على هذا المقاس، فطالت الصورة لتسعه.' : ''].filter(Boolean).join(' ');
  piBlob(my);
}

// the picture from the laid-out card
function piPaint() {
  const { card, H, words } = piState.lay, o = piState.o, ink = piInk(o), L = PI_LOOKS[o.look];
  const cv = $('piCanvas'), x = cv.getContext('2d');
  cv.width = PI_W; cv.height = Math.ceil(H);
  // each paragraph and the signature at the size he gave it; the others stay where they were
  const mvs = piMovers(card), sz = o.sz || (o.sz = {});
  for (const [el] of mvs) { el.style.fontSize = el.dataset.big ? `${el.dataset.big}em` : ''; el.style.position = 'relative'; el.style.left = el.style.top = '0px'; }
  const top0 = (H - card.offsetHeight) / 2, box = card.getBoundingClientRect();
  const base = mvs.map(([el]) => el.getBoundingClientRect().top);
  const fs0 = mvs.map(([el]) => parseFloat(getComputedStyle(el).fontSize)); // (its own size: a heading is bigger, the notes smaller)
  mvs.forEach(([el, id], i) => { if (sz[id] && sz[id] !== 1) el.style.fontSize = `${+(fs0[i] * sz[id]).toFixed(2)}px`; });
  const comp = mvs.map(([el], i) => base[i] - el.getBoundingClientRect().top);
  const R = piRnd(o.seed), r = (a, b) => a + (b - a) * R();
  const rel = (q) => ({ l: q.left - box.left, r: q.right - box.left, t: q.top - box.top + top0, b: q.bottom - box.top + top0, w: q.width, h: q.height });
  // where his finger put each paragraph and the signature, kept inside the picture
  piState.lay.rel = rel;
  mvs.forEach(([el, id], i) => {
    const v = (o.mv && o.mv[id]) || [0, 0], c = comp[i];
    el.style.left = `${v[0]}px`; el.style.top = `${v[1] + c}px`;
    if (!v[0] && !v[1] && !(sz[id] && sz[id] !== 1)) return;
    const q = rel(piExt(el));
    const dx = q.l < 0 ? -q.l : q.r > PI_W ? PI_W - q.r : 0, dy = q.t < 0 ? -q.t : q.b > H ? H - q.b : 0;
    if (dx || dy) { o.mv[id] = [v[0] + dx, v[1] + dy]; el.style.left = `${o.mv[id][0]}px`; el.style.top = `${o.mv[id][1] + c}px`; }
  });
  // a mark's boxes, one per line (the browser may give one box per word)
  const lines = (el) => {
    const out = [];
    for (const q0 of el.getClientRects()) {
      if (q0.width < 2) continue;
      const q = rel(q0), cy = (q.t + q.b) / 2, ln = out.find((o) => cy > o.t && cy < o.b);
      if (ln) { ln.l = Math.min(ln.l, q.l); ln.r = Math.max(ln.r, q.r); ln.t = Math.min(ln.t, q.t); ln.b = Math.max(ln.b, q.b); }
      else out.push({ l: q.l, r: q.r, t: q.t, b: q.b });
    }
    return out.map((o) => ({ ...o, w: o.r - o.l, h: o.b - o.t }));
  };
  // the background
  x.fillStyle = o.bg; x.fillRect(0, 0, PI_W, H);
  if (L.frame && !piDark(o.bg)) {
    for (const [cx, cy, c0, rad] of [[0.2, 0.15, 'rgba(255,255,255,.5)', 0.55], [0.85, 0.9, 'rgba(160,120,70,.12)', 0.5]]) {
      const g = x.createRadialGradient(PI_W * cx, H * cy, 0, PI_W * cx, H * cy, Math.max(PI_W, H) * rad);
      g.addColorStop(0, c0); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, PI_W, H);
    }
  }
  if (L.frame) {
    x.strokeStyle = piDark(o.bg) ? 'rgba(232,199,106,.6)' : '#b89b6e'; x.lineWidth = 2; x.strokeRect(45, 45, PI_W - 90, H - 90);
    x.strokeStyle = piDark(o.bg) ? 'rgba(232,199,106,.4)' : '#c9b18a'; x.lineWidth = 1; x.strokeRect(53.5, 53.5, PI_W - 107, H - 107);
  }
  // the highlights, under the words (his yellow, and any highlight colour in the post drawn the same way)
  const marks = (sel) => [...card.querySelectorAll(sel)];
  const hiOf = (el) => { const m = el.closest('[data-mk="hl"]'); if (m) return ink.hl; const s = el.closest('span[style*="background"]'); return s ? s.style.backgroundColor : ''; };
  const hlRects = [];
  for (const el of marks('[data-mk="hl"], span[style*="background"]')) {
    if (el.parentElement.closest('[data-mk="hl"], span[style*="background"]')) continue;
    const col = el.dataset.mk === 'hl' ? ink.hl : el.style.backgroundColor;
    for (const q of lines(el)) hlRects.push([q, col]);
  }
  for (const [q, col] of hlRects) {
    const x0 = q.l - r(2, 14), x1 = q.r + r(2, 14), yc = q.t + q.h * (ink.yc || r(0.55, 0.62)), th = q.h * (ink.th || r(0.3, 0.36));
    const tilt = r(-12, 12), slant = r(4, 18);
    x.save();
    if (ink.mul) x.globalCompositeOperation = 'multiply';
    x.fillStyle = col;
    for (let kk = 0; kk < 3; kk++) {
      const off = r(-3, 3), a = yc - th + off + (kk === 2 ? th * 0.5 : 0), b = yc + th + off - (kk === 1 ? th * 0.4 : 0);
      const n = 10, tp = [], bt = [];
      for (let i = 0; i <= n; i++) { const xx = x0 + ((x1 - x0) * i) / n + (kk ? r(-6, 6) : 0), t = tilt * (i / n - 0.5); tp.push([xx, a + t + r(-2.2, 2.2)]); bt.push([xx, b + t + r(-2.2, 2.2)]); }
      tp[0][0] += slant; bt[n][0] -= slant * 0.6;
      x.globalAlpha = ink.hlop[kk];
      x.beginPath(); tp.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); bt.slice().reverse().forEach(([px, py]) => x.lineTo(px, py)); x.closePath(); x.fill();
    }
    x.restore();
  }
  // tables' lines and the plain line
  x.save();
  x.strokeStyle = ink.fg; x.globalAlpha = 0.35; x.lineWidth = 1.5;
  for (const td of marks('td, th')) { const q = rel(td.getBoundingClientRect()); x.strokeRect(q.l, q.t, q.w, q.h); }
  for (const hr of marks('hr, .pi-notes')) { const q = rel(hr.getBoundingClientRect()); x.beginPath(); x.moveTo(q.r, q.t + (hr.nodeName === 'HR' ? q.h / 2 : 0)); x.lineTo(hr.nodeName === 'HR' ? q.l : q.r - q.w * 0.35, q.t + (hr.nodeName === 'HR' ? q.h / 2 : 0)); x.stroke(); }
  x.globalAlpha = 0.6; x.lineWidth = 4;
  for (const bq of marks('blockquote')) { const q = rel(bq.getBoundingClientRect()); x.beginPath(); x.moveTo(q.r, q.t + 6); x.lineTo(q.r, q.b - 6); x.stroke(); }
  x.restore();
  for (const im of marks('img')) { const q = rel(im.getBoundingClientRect()), p = piState.pics[im.getAttribute('src')]; try { if (p) x.drawImage(p, q.l, q.t, q.w, q.h); } catch {} }
  // the words
  x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  const orn = card.querySelector('.pi-orn');
  if (orn) { const q = rel(orn.getBoundingClientRect()); x.fillStyle = piDark(o.bg) ? '#E8C76A' : '#a0805a'; x.font = `400 40px "Amiri", serif`; x.textAlign = 'center'; x.fillText('❁', PI_W / 2, q.t + q.h * 0.7); x.textAlign = 'right'; }
  for (const w of words) {
    const cs = getComputedStyle(w.el), q0 = w.el.getBoundingClientRect(); // (the whole word: «١٩]،» is two boxes, digits and brackets)
    if (!q0.width) continue;
    const q = rel(q0);
    x.font = `${cs.fontStyle === 'italic' ? 'italic ' : ''}${Number(cs.fontWeight) >= 600 ? 700 : 400} ${cs.fontSize} ${cs.fontFamily}`;
    const hl = hiOf(w.el);
    x.fillStyle = hl && ink.hlfg && hl === ink.hl ? ink.hlfg : cs.color;
    const m = x.measureText('ح'), asc = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.9, des = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.4;
    const base = q.t + (q.h * asc) / (asc + des);
    const txt = `${w.joinPrev ? '‍' : ''}${w.text}${w.joinNext ? '‍' : ''}`;
    x.textAlign = 'center'; x.fillText(txt, (q.l + q.r) / 2, base); x.textAlign = 'right'; // (centred on its place: a word of numbers and brackets stands as the page laid it)
    const deco = `${w.el.closest('u') ? 'underline' : ''} ${w.el.closest('s') ? 'line-through' : ''}`;
    if (/underline|line-through/.test(deco) && !w.el.closest('[data-mk="ul"]')) { // (his own underline and strike, plain)
      x.save(); x.strokeStyle = cs.color; x.lineWidth = Math.max(2, parseFloat(cs.fontSize) / 18);
      for (const yy of [/underline/.test(deco) ? q.b - q.h * 0.12 : null, /line-through/.test(deco) ? q.t + q.h * 0.55 : null]) if (yy !== null) { x.beginPath(); x.moveTo(q.r, yy); x.lineTo(q.l, yy); x.stroke(); }
      x.restore();
    }
  }
  // the lines under and the circles, over the words
  const pen = (col, wd, op) => { x.strokeStyle = col; x.lineWidth = wd; x.globalAlpha = op; x.lineCap = 'round'; x.lineJoin = 'round'; };
  x.save();
  for (const el of marks('[data-mk="ul"]')) {
    for (const q of lines(el)) {
      const x0 = q.l - r(0, 4), x1 = q.r + r(0, 4), y = q.b - q.h * 0.08;
      pen(ink.ul, r(3, 3.8) * Math.max(1, q.h / 90), 0.9);
      x.beginPath(); x.moveTo(x1, y + r(-1, 1));
      const n = 6;
      for (let i = 1; i <= n; i++) { const xx = x1 - ((x1 - x0) * i) / n; x.quadraticCurveTo(xx + (x1 - x0) / n / 2, y + r(-2.5, 2.5), xx, y + r(-1.2, 1.2) + (i / n) * r(-2, 3)); }
      x.stroke();
    }
  }
  for (const el of marks('[data-mk="cr"]')) {
    for (const q of lines(el)) {
      const cx = (q.l + q.r) / 2, cy = (q.t + q.b) / 2 + 2, rx = q.w / 2 + r(8, 16), ry = q.h / 2 + r(2, 9), st = r(0, 6), rot = r(-0.05, 0.05), n = 40;
      pen(ink.cr, 3.2, 0.85);
      x.beginPath();
      for (let i = 0; i <= n * 1.15; i++) { const t = st + (i / n) * Math.PI * 2, s = 1 + r(-0.03, 0.03) + (i / n) * 0.06; const ex = Math.cos(t) * (rx + (s - 1) * Math.min(rx, 60)), ey = Math.sin(t) * ry * s, px = cx + ex * Math.cos(rot) - ey * Math.sin(rot), py = cy + ex * Math.sin(rot) + ey * Math.cos(rot); i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.stroke();
    }
  }
  x.restore();
  // the signature, and its line drawn by hand
  const sig = card.querySelector('.pi-sig span');
  if (sig) {
    const q = rel(sig.getBoundingClientRect());
    x.font = `700 ${getComputedStyle(sig).fontSize} "Aref Ruqaa", serif`; x.fillStyle = ink.sig; x.globalAlpha = 1;
    const m = x.measureText('م'), asc = m.fontBoundingBoxAscent || 58, des = m.fontBoundingBoxDescent || 30;
    x.fillText(sig.textContent, q.r, q.t + (q.h * asc) / (asc + des));
    x.save(); pen(ink.sig, 1.8, 1);
    const x0 = q.l - 14, x1 = q.r + 10, y = q.b + 6;
    x.beginPath(); x.moveTo(x1, y - 4); x.quadraticCurveTo((x0 + x1) / 2, y + 8, x0, y + 2); x.stroke(); x.restore();
  }
  piSel();
}

// what moves: each paragraph (block) of the post, and the signature
// the words' own extent (a short line moves across the whole picture, not only its paragraph's width)
function piExt(el) { const r = document.createRange(); r.selectNodeContents(el); const q = r.getBoundingClientRect(); return q.width && q.height ? q : el.getBoundingClientRect(); }
const piMovers = (card) => [...[...card.querySelectorAll('.pi-txt > *')].map((el, i) => [el, `b${i}`]), ...[...card.querySelectorAll('.pi-sig span')].map((el) => [el, 's'])];
function piBlob(my) {
  piState.blob = null;
  $('piCanvas').toBlob((blob) => { if (piState && my === piGen && !piState.drag && !piState.pinch) { piState.blob = blob; if (!blob) $('piMsg').textContent = 'تعذّر رسم الصورة.'; } }, 'image/png');
}
function piPt(e) { const cv = $('piCanvas'), q = cv.getBoundingClientRect(); return { x: ((e.clientX - q.left) * cv.width) / q.width, y: ((e.clientY - q.top) * cv.height) / q.height }; }
function piOutline(el) { // the dashed frame around what his finger holds (on the screen only, not in the picture)
  const h = $('piHit'), cv = $('piCanvas');
  if (!el) { h.hidden = true; return; }
  const q = piState.lay.rel(piExt(el)), k = cv.clientWidth / cv.width;
  Object.assign(h.style, { left: `${cv.offsetLeft + (q.l - 12) * k}px`, top: `${cv.offsetTop + (q.t - 8) * k}px`, width: `${(q.w + 24) * k}px`, height: `${(q.h + 16) * k}px` });
  h.hidden = false;
}
const piFind = (id) => piState.lay && (piMovers(piState.lay.card).find((m) => m[1] === id) || [])[0];
const piName = (id) => (id === 's' ? 'التوقيع' : 'الفقرة');
const piPct = (id) => Math.round(((piState.o.sz || {})[id] || 1) * 100);
// the frame around the chosen paragraph, and its size row under the picture
function piSel() {
  if (!piState || !piState.lay) return;
  const id = piState.sel, el = id && piFind(id);
  const mk = !el && piState.mkSel && piMkEl(piState.mkSel), m = mk && piState.ai.find((x) => x.id === piState.mkSel);
  if (!piState.drag || piState.pinch) piOutline(el || mk || null);
  const d = $('piSize');
  if (!d) return;
  const f = id === 's' ? 'ه' : 'ها';
  const html = m ? `<b>علامة الذكاء: «${esc(m.t.length > 40 ? `${m.t.slice(0, 40)}…` : m.t)}»</b><span class="pi-mkrow">${Object.entries(PI_MK).map(([k, n]) => `<button type="button" class="chip" data-pi="mkk" data-v="${k}" aria-pressed="${m.k === k}">${n}</button>`).join('')}<button type="button" class="chip" data-pi="mkx">✕ احذفها</button></span>`
    : el ? `<b>${id === 's' ? 'التوقيع' : 'الفقرة المحددة'}:</b><button type="button" class="chip" data-pi="szup">أ+ كبّر${f}</button><button type="button" class="chip" data-pi="szdn">أ− صغّر${f}</button><span class="pi-pct">حجم${f}: ${piPct(id)}٪</span>`
    : '<small class="pi-hint">المس فقرة أو التوقيع في الصورة لتكبّره أو تصغّره، أو ضع عليه إصبعين وباعد بينهما أو قرّبهما.</small>';
  if (piState.szHtml !== html) { piState.szHtml = html; d.innerHTML = html; }
}
const PI_SZ = [0.5, 2.5];
function piStep(up) { // أ+ and أ−: 10% each press
  const id = piState.sel;
  if (!id || !piFind(id)) return;
  const sz = piState.o.sz, f0 = sz[id] || 1, f = Math.min(PI_SZ[1], Math.max(PI_SZ[0], +(f0 * (up ? 1.1 : 1 / 1.1)).toFixed(2)));
  if (f === f0) { $('piMsg').textContent = up ? 'هذا أكبر حجم.' : 'هذا أصغر حجم.'; return; }
  if (Math.abs(f - 1) < 0.02) delete sz[id]; else sz[id] = f;
  piPaint();
  $('piMsg').textContent = `صار حجم ${piName(id)} ${piPct(id)}٪.`;
  piBlob(piGen);
}
const piGap = (P) => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
function piDown(e) {
  if (!piState || !piState.lay || !piState.lay.rel) return;
  const P = piState.ptr || (piState.ptr = new Map()), pt = piPt(e);
  P.set(e.pointerId, pt);
  e.preventDefault();
  try { $('piCanvas').setPointerCapture(e.pointerId); } catch {}
  if (P.size === 2) { // two fingers: the size of what the first one holds (or the chosen one)
    const g = piState.drag, id = (g && g.id) || piState.sel;
    if (g) { cancelAnimationFrame(g.raf); piState.drag = null; }
    if (!id || !piFind(id)) return;
    piState.sel = id; piState.tapOff = false;
    piState.pinch = { id, d0: Math.max(piGap(P), 1), f0: piState.o.sz[id] || 1, raf: 0 };
    piPaint();
    return;
  }
  if (P.size > 2 || piState.pinch) return;
  const hit = piMovers(piState.lay.card).reverse().find(([el]) => { const q = piState.lay.rel(piExt(el)); return pt.x > q.l - 20 && pt.x < q.r + 20 && pt.y > q.t - 14 && pt.y < q.b + 14; });
  piState.mkHit = piMkAt(pt);
  if (!hit) { piState.tapOff = true; return; }
  piState.sel = hit[1]; piState.mkSel = '';
  piState.drag = { el: hit[0], id: hit[1], x0: pt.x, y0: pt.y, v0: (piState.o.mv[hit[1]] || [0, 0]).slice(), moved: false, raf: 0 };
  piOutline(hit[0]); piSel();
}
function piMove(e) {
  if (!piState) return;
  const P = piState.ptr;
  if (P && P.has(e.pointerId)) P.set(e.pointerId, piPt(e));
  const pn = piState.pinch;
  if (pn) {
    e.preventDefault();
    if (!P || P.size < 2) return;
    const f = Math.min(PI_SZ[1], Math.max(PI_SZ[0], +((pn.f0 * piGap(P)) / pn.d0).toFixed(2)));
    if (Math.abs(f - 1) < 0.02) delete piState.o.sz[pn.id]; else piState.o.sz[pn.id] = f;
    if (!pn.raf) pn.raf = requestAnimationFrame(() => { pn.raf = 0; if (piState && piState.pinch === pn) piPaint(); });
    return;
  }
  const g = piState.drag;
  if (!g) return;
  e.preventDefault();
  const pt = piPt(e), dx = pt.x - g.x0, dy = pt.y - g.y0;
  if (!g.moved && Math.hypot(dx, dy) < 6) return;
  g.moved = true;
  piState.o.mv[g.id] = [Math.round(g.v0[0] + dx), Math.round(g.v0[1] + dy)];
  if (!g.raf) g.raf = requestAnimationFrame(() => { g.raf = 0; if (piState && piState.drag === g) { piPaint(); piOutline(piFind(g.id)); } });
}
function piUp(e) {
  if (!piState) return;
  const P = piState.ptr;
  if (P && e) P.delete(e.pointerId);
  const pn = piState.pinch;
  if (pn) {
    if (P && P.size >= 2) return;
    cancelAnimationFrame(pn.raf);
    piState.pinch = null;
    piPaint(); $('piMsg').textContent = `صار حجم ${piName(pn.id)} ${piPct(pn.id)}٪. «أرجع الكل إلى مكانه» يعيده.`; piBlob(piGen);
    return;
  }
  if (piState.tapOff && (!P || !P.size)) { piState.tapOff = false; if (piState.sel || piState.mkSel) { piState.sel = ''; piState.mkSel = ''; piSel(); } }
  const g = piState.drag;
  if (!g) { if (!piState.blob && (!P || !P.size)) piBlob(piGen); return; }
  cancelAnimationFrame(g.raf);
  piState.drag = null;
  if (!g.moved) {
    if (piState.mkHit) { piState.sel = ''; piState.mkSel = piState.mkHit; $('piMsg').textContent = 'اختر لها نوعاً آخر أو احذفها من السطر تحت الصورة.'; } // a tap on the AI's mark: its row, not the paragraph's
    piSel(); if (!piState.blob) piBlob(piGen); return;
  }
  piPaint();
  $('piMsg').textContent = `نُقل ${g.id === 's' ? 'التوقيع' : 'الفقرة'}. «أرجع الكل إلى مكانه» يعيده.`;
  piBlob(piGen);
}

async function piOut(share) {
  if (!piState) return;
  if (!piState.blob) { toast('انتظر حتى تُرسم الصورة'); return; }
  const name = `mahami-post-${today()}.png`;
  if (share) {
    const file = new File([piState.blob], name, { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    toast('المشاركة غير متاحة هنا: احفظ الصورة ثم شاركها');
    return;
  }
  downloadBlob(piState.blob, name);
  toast('حُفظت الصورة في التنزيلات');
}

// ---- the AI's marks (his ask, 26 Dec 2026: «قدرة الذكاء الاصطناعي على وضع التحديد الأصفر والخط الأزرق السفلي والدائرة الحمراء
// على ما يجدر التركيز عليه… ويراعي حجم النص وأفضل طريقة مثلى لعرض النص في صورة», and «أقدر أعدل على ما يختار الذكاء»; his
// choices: in the picture alone (not the post), his own marks stay and the AI adds what does not overlap them, and it chooses
// the size, the spacing and the paragraphs' sizes). piState.ai = [{id, p (paragraph), k, t (the words)}], not saved.
const PI_NOMK = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;
// the paragraphs the AI reads: their index among the picture's blocks (as «b0»…), the text without footnote numbers
function piParas() {
  const box = piContent(piState.b.chapters[0]);
  return [...box.children].map((el, i) => {
    if (el.classList.contains('pi-notes') || /^(IMG|TABLE|HR)$/.test(el.nodeName)) return null;
    const c = el.cloneNode(true); c.querySelectorAll('sup').forEach((x) => x.remove());
    const t = c.textContent.replace(/\s+/g, ' ').trim();
    if (!t) return null;
    const own = [...c.querySelectorAll('[data-mk], span[style*="background"]')].map((x) => [x.dataset.mk || 'hl', x.textContent.replace(/\s+/g, ' ').trim()]).filter((x) => x[1]);
    return { i, t, own };
  }).filter(Boolean);
}
// each mark around its words, where they are found and touch none of his marks (nor another of the AI's)
function piAiWrap(txt) {
  const ai = piState && piState.ai;
  if (!ai || !ai.length) return;
  const kids = [...txt.children];
  for (const m of ai) {
    m.ok = false;
    const el = kids[m.p];
    if (!el || el.classList.contains('pi-notes')) continue;
    let s = ''; const at = [];
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) {
      if (t.parentNode.closest('sup')) continue;
      for (let i = 0; i < t.length; i++) {
        let c = t.data[i];
        if (PI_NOMK.test(c)) continue;
        if (/\s/.test(c)) { if (!s || s.endsWith(' ')) continue; c = ' '; }
        s += c; at.push([t, i]);
      }
    }
    const want = [...digitsOut(m.t)].filter((c) => !PI_NOMK.test(c)).join('').replace(/\s+/g, ' ').trim();
    if (!want) continue;
    for (let from = s.indexOf(want); from >= 0; from = s.indexOf(want, from + 1)) {
      if (/[\p{L}\p{N}]/u.test(s[from - 1] || '') || /[\p{L}\p{N}]/u.test(s[from + want.length] || '')) continue; // (whole words: «علم» not inside «تعلم»)
      const span = at.slice(from, from + want.length);
      if (span.some(([t]) => t.parentNode.closest('[data-mk], span[style*="background"]'))) continue;
      const seg = new Map(); // node → [first, last+1]
      for (const [t, i] of span) { const g = seg.get(t); if (g) g[1] = i + 1; else seg.set(t, [i, i + 1]); }
      { const [t, i] = span[span.length - 1], g = seg.get(t); let e = i + 1; while (e < t.length && PI_NOMK.test(t.data[e])) e++; g[1] = e; } // (its last letter's tashkeel too: «كافياً»)
      for (const [t, [a, b]] of [...seg].reverse()) {
        if (!t.data.slice(a, b).trim()) continue;
        if (b < t.length) t.splitText(b);
        const mid = a > 0 ? t.splitText(a) : t;
        const w = document.createElement('span'); w.dataset.mk = m.k; w.dataset.ai = m.id;
        mid.parentNode.insertBefore(w, mid); w.append(mid);
      }
      m.ok = true;
      break;
    }
  }
}
const piMkEl = (id) => piState.lay && piState.lay.card.querySelector(`[data-ai="${id}"]`);
function piMkAt(pt) { // the AI's mark under his finger
  if (!piState.lay || !piState.ai.length) return '';
  for (const el of piState.lay.card.querySelectorAll('[data-ai]')) {
    for (const q0 of el.getClientRects()) { const q = piState.lay.rel(q0); if (pt.x > q.l - 10 && pt.x < q.r + 10 && pt.y > q.t - 6 && pt.y < q.b + 6) return el.dataset.ai; }
  }
  return '';
}
function piMkEdit(k) {
  const m = piState.ai.find((x) => x.id === piState.mkSel);
  if (!m) return;
  if (k && PI_MK[k]) { if (m.k === k) return; m.k = k; piState.mvMsg = `صارت العلامة ${PI_MK[k]}.`; }
  else { piState.ai = piState.ai.filter((x) => x !== m); piState.mkSel = ''; piState.mvMsg = 'حُذفت العلامة.'; }
  piDraw();
}
const PI_AI_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['size', 'lh', 'big', 'marks'],
  properties: {
    size: { type: 'string', enum: PI_SIZES.map((x) => x[0]) },
    lh: { type: 'string', enum: PI_LHS.map((x) => x[0]) },
    big: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['p', 'f'], properties: { p: { type: 'integer' }, f: { type: 'number' } } } },
    marks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['p', 'k', 't'], properties: { p: { type: 'integer' }, k: { type: 'string', enum: ['hl', 'ul', 'cr'] }, t: { type: 'string' } } } },
  },
};
async function piAi(btn) {
  if (!piState || piState.aiBusy) return;
  const me = piState, b = me.b, paras = piParas();
  if (!paras.length) { $('piMsg').textContent = 'لا نص في المنشور يضع عليه الذكاء علامات.'; return; }
  const words = paras.reduce((n, x) => n + x.t.split(' ').length, 0);
  const prompt = `هذا منشور سيُنشر صورةً (عدد كلماته ${words}). فقراته مرقمة:\n${paras.map((x) => `[${x.i}] ${x.t}`).join('\n')}\n`
    + (paras.some((x) => x.own.length) ? `\nعلامات وضعها الكاتب بيده (لا تضع علامة على شيء من كلماتها ولا تكررها):\n${paras.flatMap((x) => x.own.map(([k, t]) => `[${x.i}] ${PI_MK[k] || 'تحديد'}: ${t}`)).join('\n')}\n` : '')
    + `\nالمطلوب:
١- marks: علامات تشبه علامات القارئ المتأمل بيده على ما يجدر التركيز عليه حقاً، لا عشوائياً:
- hl تحديد أصفر: الفكرة المحورية، عبارة من كلمتين إلى ثماني كلمات، ولا تحدد فقرة كاملة ولا سطراً طويلاً.
- ul خط تحته: عبارة داعمة مهمة، من كلمتين إلى سبع كلمات.
- cr دائرة: كلمة واحدة إلى ثلاث كلمات قصيرة محورية، دائرتان على الأكثر.
- العدد بقدر طول النص: علامة لكل ثلاثين كلمة تقريباً، وعلامة واحدة على الأقل، وثماني علامات على الأكثر، ولا تتداخل العلامات ولا تتجاور حتى تزدحم.
- t تُنسخ من نص الفقرة p حرفاً بحرف بلا زيادة ولا نقص ولا تغيير، ولا تتجاوز فقرتها.
- لا تضع علامة على إحالة مثل «[النور: ١٩]» ولا على الأرقام وحدها.
٢- size مقاس الصورة: sq مربع للنص القصير، v عمودي للمتوسط، st قصة للطويل؛ اختر ما يُقرأ فيه النص بحجم مريح.
٣- lh تباعد الأسطر: s ضيق، n عادي، w واسع، x أوسع؛ الأوسع للنص القصير، والأضيق للطويل.
٤- big: الفقرة القصيرة الأهم التي تستحق أن تكبر (رقمها p ونسبة تكبيرها f بين 1.1 و1.4)، فقرة واحدة أو اثنتان على الأكثر، أو لا شيء.`;
  me.aiBusy = true;
  const r = await withAI(btn, 'يقرأ الذكاء المنشور…', () => AI.ask({ system: 'أنت مصمم منشورات عربية يعرف أين تقع العين. أجب بالبيانات المطلوبة وحدها.', prompt, schema: PI_AI_SCHEMA, effort: 'medium', maxTokens: 4000 }));
  me.aiBusy = false;
  if (!r || piState !== me || me.b !== b) return; // (closed, or another post since)
  const ok = new Set(paras.map((x) => x.i)), o = me.o;
  if (PI_SIZES.some((x) => x[0] === r.size)) o.size = r.size;
  if (PI_LHS.some((x) => x[0] === r.lh)) o.lh = r.lh;
  o.big = {};
  for (const g of (r.big || []).slice(0, 2)) if (ok.has(g.p) && g.f > 1) o.big[`b${g.p}`] = +Math.min(1.4, Math.max(1.1, g.f)).toFixed(2);
  const seen = new Set();
  me.ai = (r.marks || []).filter((m) => ok.has(m.p) && PI_MK[m.k] && String(m.t || '').trim() && !seen.has(`${m.p}|${m.t}`) && seen.add(`${m.p}|${m.t}`))
    .slice(0, 8).map((m, n) => ({ id: `a${Date.now().toString(36)}${n}`, p: m.p, k: m.k, t: String(m.t).trim().slice(0, 200) }));
  me.mkSel = ''; me.sel = '';
  piOpts();
  await piDraw();
  if (piState !== me) return;
  if (me.ai.every((m) => m.ok !== undefined)) me.ai = me.ai.filter((m) => m.ok); // (a newer drawing may not have placed them yet)
  const own = paras.reduce((n, x) => n + x.own.length, 0), n = me.ai.length;
  const big = Object.keys(o.big).map((id) => `الفقرة ${paras.findIndex((x) => `b${x.i}` === id) + 1}`);
  $('piMsg').textContent = `اختار الذكاء: ${PI_SIZES.find((x) => x[0] === o.size)[1]} | تباعد ${PI_LHS.find((x) => x[0] === o.lh)[1]} | ${big.length ? `${big.join(' و')} أكبر` : 'الفقرات بأحجامها'} | ${n ? `العلامات: ${n}` : 'لم يضع علامة'}${own ? ` (وأبقى علاماتك: ${own})` : ''}.${n ? ' اضغط أي علامة منها في الصورة لتعدّلها.' : ''}`;
}
