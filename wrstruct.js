// «هيكل الكتاب» (v281): his words «إذا كنت تقدر تجمعها كلها كصفحة أدخل عليها في كل كتاب، وأستطيع من الكتاب أظهرها
// كفقاعة»، his choice «أ: هيكل واحد بأرقامه» (📑 in the editor opens it, its pages beside each part, in place of the
// table of contents' window), «من الهيكل أبدأ تخطيط الكتاب، وفي كل عنوان خيار صفحة جديدة أو لا فتظهر مرة واحدة في كتاب»,
// and «إمكان نقل باب أو فصل أو مبحث بطريقة السحب والإفلات وليس الأسهم واجعلها دقيقة».
// The tree is the book's own headings (the chapters apart from the merged book, then the typed headings in each), each
// under the one it falls under as `wrToc` places it (the printed table of contents is the same tree, its hidden ones
// folded away); what is written under a heading is what stands after it in the text up to the next heading.
const wsUi = { add: null, undo: null, open: {}, del: null, armed: '', pano: (() => { try { return localStorage.getItem('mahami-wspano') !== '0'; } catch { return true; } })() };
let wsLayJob = 0;
const wsLayMemo = { id: '', sig: '', lay: null };
const wsSig = (b) => `${b.chapters.map((c) => `${c.id}:${c.updated}:${c.html.length}`).join('|')}|${b.pst}|${b.fns}`;

// the words of a block, its footnotes' marks left aside
function wsBlockWords(el) {
  let n = wrWords(el.textContent);
  for (const s of el.querySelectorAll('sup.fn')) n -= wrWords(s.textContent);
  return Math.max(0, n);
}
// the tree: { roots (the merged book's), chs (each chapter's own node), all (in order), byKey }
function wsTree(b) {
  const all = [], byKey = {}, byHid = {};
  const node = (o) => { o.kids = []; o.own = 0; all.push(o); byKey[o.key] = o; return o; };
  const roots = [], chs = [];
  b.chapters.forEach((c, ci) => {
    const t = document.createElement('template'); t.innerHTML = c.html;
    let root = null;
    if (!c.main) { root = node({ key: `c:${c.id}`, k: 'ch', lv: 1, ch: c.id, ci, t: wrChName(b, c), hid: '', toc: true, up: null }); chs.push(root); }
    let cur = root; const before = [];
    for (const el of t.content.children) {
      if (!wrHkOn(el)) { if (cur) cur.own += wsBlockWords(el); continue; }
      const hid = el.dataset.hid || '';
      const h = node({ key: hid || `x:${all.length}`, k: el.dataset.hk, lv: WR_HK[el.dataset.hk][1], ch: c.id, ci, t: el.textContent.replace(/\s+/g, ' ').trim(), hid, hp: el.dataset.hp || '', toc: el.dataset.toc !== '0', np: wrBrkHead(el), npOwn: /^[01]$/.test(el.dataset.np || ''), main: !!c.main });
      if (hid && !byHid[hid]) byHid[hid] = h;
      h.el = el;
      before.push(h);
      cur = h;
    }
    // (the one each falls under, as `wrToc` has it: the one picked, in this chapter and larger; else, one picked and gone,
    // the nearest larger before it; else the chapter's own node, or none in the merged book)
    for (const h of before) {
      let p = h.hp && byHid[h.hp] && byHid[h.hp].lv < h.lv && byHid[h.hp].ch === h.ch ? byHid[h.hp] : null;
      if (!p && h.hp) { const i = before.indexOf(h); p = before.slice(0, i).reverse().find((x) => x.lv < h.lv) || null; }
      if (!p && root) p = root;
      h.up = p;
      if (p) p.kids.push(h); else roots.push(h);
    }
  });
  // (a heading picked by one later in the text stays in the text's order under it)
  const leaves = (n) => (n.kids.length ? n.kids.reduce((s, k) => s + leaves(k), 0) : 1);
  const done = (n) => (n.kids.length ? n.kids.reduce((s, k) => s + done(k), 0) : n.own > 0 ? 1 : 0);
  const words = (n) => n.own + n.kids.reduce((s, k) => s + words(k), 0);
  for (const n of all) { n.leaves = leaves(n); n.done = done(n); n.words = words(n); n.sib = n.up ? n.up.kids : n.k === 'ch' ? chs : roots; }
  const tops = [...roots, ...chs];
  return { roots, chs, all, byKey, leaves: tops.reduce((s, n) => s + n.leaves, 0), done: tops.reduce((s, n) => s + n.done, 0) };
}
// the rows in order, each with its depth
function wsRows(list, d = 0, out = []) { for (const n of list) { n.d = d; out.push(n); wsRows(n.kids, d + 1, out); } return out; }
const wsAim = (b, key) => (key === 'book' ? b.aim || '' : (b.aims && b.aims[key]) || '');
const wsPg = (n, L) => (!L ? 0 : n.hid ? L.hp[n.hid] || 0 : n.k === 'ch' && L.starts[n.ci] != null ? L.starts[n.ci] + 1 : 0);
const wsState = (n) => (n.kids.length ? (n.done === n.leaves ? ['ok', `✓ كُتب كله`] : n.done ? ['half', `◐ بدأته: ${wrNum(n.done)} من ${wrNum(n.leaves)}`] : ['none', '○ فارغ']) : n.own ? ['ok', '✓ مكتوب'] : ['none', '○ فارغ']);
const wsKind = (n) => (n.k === 'ch' ? 'فصل منفرد' : wrHkName(n.k));
const wsMarkKey = (b, T) => { // (the part his bookmark is in)
  const m = b.mark, c = m && b.chapters.find((x) => x.id === m.ch);
  if (!c) return '';
  const t = document.createElement('template'); t.innerHTML = c.html;
  let at = 0, key = c.main ? '' : `c:${c.id}`;
  for (const el of t.content.children) { if (at > m.at) break; if (wrHkOn(el) && el.dataset.hid && T.byKey[el.dataset.hid]) key = el.dataset.hid; at += el.textContent.length; }
  return key;
};

// the book's page: its line, «كُتب N من M أجزاء»
function wsLineHTML(b) {
  const T = wsTree(b);
  return `<button type="button" class="ws-line" data-action="ws-open-page"><span aria-hidden="true">🧭</span><span><b>هيكل الكتاب</b>${T.all.length ? ` | كُتب ${wrNum(T.done)} من ${wrNum(T.leaves)} ${T.leaves === 1 ? 'جزء' : 'أجزاء'}` : ' | خطّط كتابك من هنا'}</span><small>افتحه</small></button>`;
}

// ---------- the page ----------
function wsHTML(b) {
  const T = wsTree(b), L = wsLayMemo.id === b.id && wsLayMemo.sig === wsSig(b) ? wsLayMemo.lay : null;
  if (!L) setTimeout(() => wsLaySoon(b), 30);
  setTimeout(() => { for (const x of document.querySelectorAll('textarea[data-wsaim]')) wsFit(x); }, 0); // (each aim box as tall as its whole text)
  const mk = wsMarkKey(b, T);
  const pct = T.leaves ? Math.round((T.done / T.leaves) * 100) : 0;
  const rows = (list) => wsRows(list).map((n) => wsRowHTML(b, n, L, mk)).join('');
  const main = wrMainOf(b);
  const und = wsUi.undo && wsUi.undo.book === b.id && wsUi.undo.after === b.updated ? wsUi.undo : null;
  return `${moreCrumb()}
  <div class="crumbs"><button type="button" class="back" data-action="ws-back">${icon('back')} ${esc(b.title || 'كتاب بلا عنوان')}</button></div>
  <section class="panel ws-page">
    <div class="section-head"><h2>🧭 هيكل الكتاب</h2></div>
    ${T.all.length ? wsPanoHTML(b, T) : wsBookAimHTML(b)}
    <p class="book-line">كُتب ${wrNum(T.done)} من ${wrNum(T.leaves)} ${T.leaves === 1 ? 'جزء' : 'أجزاء'} | الكلمات: ${wrNum(wrBookWords(b))}</p>
    <div class="ws-prog" aria-hidden="true"><i style="width:${pct}%"></i></div>
    <p class="explain">الجزء: أصغر عنوان ليس تحته عنوان. «✓ مكتوب» إن كان تحته كلام. الشريط يقارن كلام الجزء بإخوته، والبرتقالي أقل من نصف أطولهم.</p>
    ${und ? `<button type="button" class="ghost sm ws-undo" data-action="ws-undo">↶ تراجع عن ${und.del ? 'حذف' : 'نقل'} «${esc(und.name)}»</button>` : ''}
    <div class="ws-tree" id="wsTree">
      <div class="ws-grp" data-wsdrop="main"><b>📚 ${WR_MAIN}</b>${main ? `<button type="button" class="ghost sm" data-action="ws-go" data-v="main">افتحه</button>` : ''}</div>
      ${T.roots.length ? rows(T.roots) : `<p class="ws-empty">${main && main.html ? 'لا عناوين فيه بعد.' : 'فارغ: أضف إليه عنواناً من «＋ عنوان في الهيكل»، أو ادمج فيه فصلاً.'}</p>`}
      ${T.chs.length ? `<div class="ws-grp ws-grp2"><b>فصول منفردة لم تُدمج بعد</b></div>${rows(T.chs)}` : ''}
      <div class="ws-ind" id="wsInd" hidden></div>
    </div>
    ${T.all.length > 1 ? '<p class="ws-tip">اسحب ⠿ لتنقل العنوان بكل ما تحته من كلام وعناوين وحواشٍ. الفصل المنفرد يتحرك بين الفصول المنفردة.</p>' : ''}
    ${wsAddHTML(b, T)}
    ${L ? '' : '<p class="ws-tip" id="wsPgWait">أرقام الصفحات تظهر بعد لحظات.</p>'}
  </section>${wsDelHTML(b, T)}`;
}
function wsRowHTML(b, n, L, mk) {
  const [sc, st] = wsState(n);
  const sib = n.sib, max = sib && sib.length > 1 ? Math.max(...sib.map((x) => x.words)) : 0;
  const bar = max ? `<span class="ws-bar${n.words < max / 2 ? ' low' : ''}" title="الكلمات: ${wrNum(n.words)}"><i style="width:${Math.max(3, Math.round((n.words / max) * 100))}%"></i></span>` : '';
  const pg = wsPg(n, L), aim = wsAim(b, n.key), open = wsUi.open[n.key];
  const head = n.k !== 'ch';
  return `<div class="ws-row lv${n.k === 'ch' ? 'c' : n.lv}" data-wsk="${esc(n.key)}" style="--d:${n.d}">
    <span class="ws-grip" data-wsgrip="${esc(n.key)}" role="button" aria-label="اسحب لتنقل «${esc(n.t)}»">⠿</span>
    <div class="ws-body">
      <div class="ws-l1"><span class="ws-k">${wsKind(n)}</span><button type="button" class="ws-t" data-action="ws-go" data-v="${esc(n.key)}">${mk === n.key ? '<span aria-label="فيه علامتك">🔖</span> ' : ''}${esc(n.t || wsKind(n))}</button><small class="ws-pg" data-wspg="${esc(n.key)}">${pg ? `ص ${wrNum(pg)}` : ''}</small><button type="button" class="ws-delb${wsUi.armed === n.key ? ' on' : ''}" data-action="ws-del" data-v="${esc(n.key)}" aria-label="احذف «${esc(n.t || wsKind(n))}»">${wsUi.armed === n.key ? 'متأكد؟' : '🗑'}</button></div>
      <div class="ws-l2"><span class="ws-st ${sc}">${st}</span>${bar}${head && !n.toc ? '<span class="ws-tag">مخفي من الفهرس</span>' : ''}${head ? `<button type="button" class="chip ws-np" data-action="ws-np" data-v="${esc(n.key)}" aria-pressed="${n.np}">${n.np ? '📄 يبدأ صفحة جديدة' : '↧ في الصفحة نفسها'}</button>` : ''}${aim || open || !(n.hid || n.k === 'ch') ? '' : `<button type="button" class="chip ws-aimb" data-action="ws-aim" data-v="${esc(n.key)}">🧭 مقصده</button>`}</div>
      ${aim || open ? `<label class="ws-aimrow"><span>🧭 مقصده</span><textarea class="ws-aim" data-wsaim="${esc(n.key)}" rows="1" placeholder="ما الذي يقوله هذا الجزء؟">${esc(aim)}</textarea></label>` : ''}
    </div>
  </div>`;
}
// (v282) «الكتاب بنظرة واحدة»: his words «أهدف في النظرة البانورامية أن أرى العناوين فقط ولماذا هذا الباب أو الفصل
// أو المبحث»: the book's aim, then each heading with its kind and its aim, nothing else
// (v283) the book's aim is written in one box only, inside the overview (his «لماذا تقود له خانتين!» and «أ»)
const wsBookAimHTML = (b) => `<label class="field ws-aimf"><span>مقصد الكتاب</span><textarea class="ws-aim" data-wsaim="book" rows="2" placeholder="لماذا تكتب هذا الكتاب؟ ولمن؟">${esc(wsAim(b, 'book'))}</textarea></label>`;
function wsPanoHTML(b, T) {
  if (!T.all.length) return '';
  const one = (n) => { const a = wsAim(b, n.key); return `<div class="ws-po" style="--d:${n.d}"><button type="button" class="ws-poh lv${n.k === 'ch' ? 'c' : n.lv}" data-action="ws-pgo" data-v="${esc(n.key)}"><span class="ws-k">${wsKind(n)}</span>${esc(n.t || wsKind(n))}</button>${a ? `<div class="ws-poa" data-wspa="${esc(n.key)}">🎯 ${esc(a)}</div>` : n.hid || n.k === 'ch' ? `<div class="ws-poa no" data-wspa="${esc(n.key)}">لم تكتب مقصده بعد</div>` : ''}</div>`; };
  return `<div class="ws-pano${wsUi.pano ? '' : ' shut'}">
    <button type="button" class="ws-pot" data-action="ws-pano" aria-expanded="${wsUi.pano}"><b>🗺 الكتاب بنظرة واحدة</b><small>${wsUi.pano ? '▲ اطوِها' : '▼ افتحها'}</small></button>
    ${wsBookAimHTML(b)}
    ${wsUi.pano ? `${wsRows(T.roots).map(one).join('')}${T.chs.length ? `<div class="ws-pogrp">فصول منفردة لم تُدمج بعد</div>${wsRows(T.chs).map(one).join('')}` : ''}` : ''}
  </div>`;
}
// (v282) deleting from the structure: his words «لم أجد القدرة على الحذف». A chapter: two taps. A heading: the heading
// alone (what is under it stays where it is) or the heading with all under it («متأكد؟» first); each can be taken back.
function wsDelHTML(b, T) {
  const d = wsUi.del, n = d && d.book === b.id && T.byKey[d.key];
  if (!n || n.t !== d.t) { if (d) wsUi.del = null; return ''; }
  const kids = T.all.filter((x) => x !== n && wsUnder(n, x)).length, more = kids || n.words;
  const wd = n.words ? plural(n.words, 'كلمة واحدة', 'كلمتان', 'كلمات', 'كلمة') : '';
  const what = [kids ? plural(kids, 'عنوان واحد', 'عنوانان', 'عناوين', 'عنواناً') : '', wd].filter(Boolean).join(' و');
  return `<div class="ws-dim" data-action="ws-del-x"></div><div class="ws-sheet" role="dialog" aria-label="حذف">
    <b class="ws-sht">🗑 حذف «${esc(n.t || wsKind(n))}»</b>
    <p class="ws-shs">${wsKind(n)}${more ? `، وتحته ${what}. ماذا تحذف؟` : '، وليس تحته شيء.'}</p>
    <button type="button" class="ws-opt" data-action="ws-del-one"><b>${more ? 'العنوان وحده' : 'احذفه'}</b><span>${more ? 'يزول سطر العنوان، ويبقى كل ما تحته من عناوين ونص في مكانه.' : 'يزول سطر العنوان من الكتاب.'}</span></button>
    ${more ? `<button type="button" class="ws-opt red" data-action="ws-del-all"><b>${d.armed ? 'متأكد؟ اضغط مرة ثانية' : 'العنوان وكل ما تحته'}</b><span>يُحذف ال${wsKind(n)} وما تحته من عناوين ونص وحواشٍ${wd ? ` (${wd})` : ''}. تستطيع التراجع بعده.</span></button>` : ''}
    <button type="button" class="chip ws-cancel" data-action="ws-del-x">إلغاء</button>
  </div>`;
}
function wsDelDo(b, key, all) {
  const T = wsTree(b), n = T.byKey[key];
  if (!n || n.k === 'ch') return false;
  const c = b.chapters.find((x) => x.id === n.ch); if (!c) return false;
  const t = wsTpl(c), own = wsOwned(T, t, c.id, n), h = own[0];
  if (!h || !wrHkOn(h)) return false;
  const gone = all ? own : [h];
  const mk = wsMarkIn(b, [c], [t]);
  // its footnotes go with it
  for (const s of gone.flatMap((x) => (x.matches('sup.fn') ? [x] : [...x.querySelectorAll('sup.fn')]))) {
    const f = s.dataset.fn; if (!f) continue;
    delete c.notes[f]; if (c.nhtml) delete c.nhtml[f];
  }
  // the ones that fell under it (heading alone): under the one it fell under
  if (!all) {
    const hs = T.all.filter((x) => x.ch === c.id && x.k !== 'ch'); let i = 0;
    for (const el of t.content.children) {
      if (!wrHkOn(el)) continue;
      const x = hs[i++];
      if (!x || x.up !== n) continue;
      if (n.up && n.up.hid) el.dataset.hp = n.up.hid; else delete el.dataset.hp;
    }
  }
  // the aims of what went
  const dead = all ? T.all.filter((x) => wsUnder(n, x)) : [n];
  if (b.aims) { for (const x of dead) delete b.aims[x.key]; if (!Object.keys(b.aims).length) delete b.aims; }
  if (!all && mk && h.contains(mk)) h.before(mk); // (his bookmark on the heading's line stays, before what was under it)
  const markGone = mk && gone.some((x) => x === mk || x.contains(mk));
  for (const x of gone) x.remove();
  if (markGone) b.mark = null; else wsMarkOut(b, mk, [c], [t]);
  wsWrite(c, t);
  return true;
}

// «＋ عنوان في الهيكل»: its kind, its title, what it falls under, a new page or not
function wsAddHTML(b, T) {
  const a = wsUi.add;
  if (!a || a.book !== b.id) return '<button type="button" class="primary ws-addb" data-action="ws-add">＋ عنوان في الهيكل</button>';
  const lv = WR_HK[a.k][1];
  const ups = wsRows([...T.roots, ...T.chs]).filter((n) => (n.k === 'ch' && lv >= 2) || (n.hid && n.lv < lv));
  const def = (() => { const h = [...wsRows(T.roots)].reverse().find((n) => n.hid && n.lv < lv); return h ? h.key : 'main'; })();
  const pick = a.up && (a.up === 'main' || ups.some((n) => n.key === a.up)) ? a.up : def;
  const np = a.np === '' ? wrNpDef(a.k) : a.np === '1';
  return `<form class="ws-add" data-wsform="add">
    <h3>＋ عنوان في الهيكل</h3>
    <div class="wr-hd-row"><span class="wr-ayc-l">نوعه:</span>${Object.entries(WR_HK).map(([k, [nm]]) => `<button type="button" class="wr-thb${k === a.k ? ' on' : ''}" data-action="ws-add-k" data-v="${k}">${nm}</button>`).join('')}</div>
    <label class="field"><span>العنوان</span><input name="t" value="${esc(a.t)}" autocomplete="off" placeholder="اكتب العنوان" data-novoice></label>
    <label class="field"><span>يندرج تحت</span><select name="up"><option value="main"${pick === 'main' ? ' selected' : ''}>«${WR_MAIN}»: في آخره${lv ? '، لا يندرج تحت عنوان' : ''}</option>${ups.map((n) => `<option value="${esc(n.key)}"${n.key === pick ? ' selected' : ''}>${'— '.repeat(n.d)}${wsKind(n)}: ${esc((n.t || '').slice(0, 60))}</option>`).join('')}</select></label>
    <label class="wr-hd-toc"><input type="checkbox" name="np"${np ? ' checked' : ''}><span>يبدأ صفحة جديدة (في «الورق» وPDF ووورد)</span></label>
    <p class="ws-tip">يُكتب العنوان مرة واحدة في مكانه من الكتاب: في آخر ما يندرج تحته، وبعده سطر فارغ تكتب فيه.</p>
    <div class="btn-row"><button type="submit" class="primary">أضفه</button><button type="button" class="chip" data-action="ws-add-x">إلغاء</button></div>
  </form>`;
}

// ---------- the pages: the book laid out as its PDF, out of sight (as the editor does), once for this text ----------
function wsLaySoon(b) {
  if (!(ui.tab === 'writing' && wrUi.struct && wrUi.book === b.id)) return;
  const sig = wsSig(b);
  if (wsLayMemo.id === b.id && wsLayMemo.sig === sig) return;
  const job = ++wsLayJob;
  const box = document.createElement('div'); box.className = 'wp-hold'; document.body.append(box);
  const alive = () => job === wsLayJob && ui.tab === 'writing' && wrUi.struct && wrUi.book === b.id && !wrState;
  wrPgLay(b, box, alive).then((r) => {
    if (!r || !alive()) return;
    Object.assign(wsLayMemo, { id: b.id, sig, lay: { n: r.pages.length, hp: r.hp, starts: r.starts } });
    const T = wsTree(b);
    for (const el of document.querySelectorAll('[data-wspg]')) { const n = T.byKey[el.dataset.wspg]; const p = n ? wsPg(n, wsLayMemo.lay) : 0; el.textContent = p ? `ص ${wrNum(p)}` : ''; }
    const w = $('wsPgWait'); if (w) w.remove();
  }).catch(() => {}).finally(() => box.remove());
}

// ---------- in the editor (📑): the same tree, short, each part going to its place ----------
function wsPalHTML(b, L) {
  const T = wsTree(b);
  if (!T.all.length) return `<p class="wr-hd-note">لا عناوين في الكتاب بعد. ضعها من أداة «باب/فصل…» أو من صفحة الهيكل.</p><button type="button" class="chip" data-wr="struct">🧭 افتح صفحة الهيكل</button>`;
  // (the aim of the part the cursor is in: its heading's, or its chapter's, or the book's)
  let here = '', hereT = '';
  const body = $('wrBody'), sel = getSelection();
  if (wrState && body) {
    let top = sel.rangeCount && body.contains(sel.anchorNode) ? sel.anchorNode : null;
    while (top && top.parentNode !== body) top = top.parentNode;
    const hs = [...body.querySelectorAll('h2[data-hk][data-hid], h3[data-hk][data-hid]')].filter((h) => wrHkOn(h) && (!top || h === top || (h.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING)));
    for (let n = hs.length && T.byKey[hs[hs.length - 1].dataset.hid]; n; n = n.up) if (wsAim(b, n.key)) { here = wsAim(b, n.key); hereT = n.t; break; }
    if (!here && !wrState.ch.main && wsAim(b, `c:${wrState.ch.id}`)) { here = wsAim(b, `c:${wrState.ch.id}`); hereT = wrChName(b, wrState.ch); }
  }
  if (!here && b.aim) { here = b.aim; hereT = 'الكتاب'; }
  const row = (n) => { const [sc, st] = wsState(n), p = wsPg(n, L); return `<button type="button" class="wr-toc-e ws-pe${n.d ? '' : ' top'}" data-wtoc="${n.ch}" data-hid="${esc(n.hid)}" style="padding-inline-start:${10 + 16 * n.d}px"><span><i class="ws-dot ${sc}" title="${st}"></i>${esc(n.t || wsKind(n))}${n.k !== 'ch' && !n.toc ? ' <em class="ws-tag">مخفي من الفهرس</em>' : ''}</span><small>${p ? wrNum(p) : ''}</small></button>`; };
  return `${here ? `<div class="ws-here"><b>🧭 مقصد «${esc(hereT)}»</b><p>${esc(here)}</p></div>` : ''}
  <p class="ws-sum">كُتب ${wrNum(T.done)} من ${wrNum(T.leaves)} ${T.leaves === 1 ? 'جزء' : 'أجزاء'}${L ? ` | الصفحات: ${wrNum(L.n)}` : ''}</p>
  <div class="wr-toc">${T.roots.length ? `<div class="ws-pgrp">📚 ${WR_MAIN}</div>${wsRows(T.roots).map(row).join('')}` : ''}${T.chs.length ? `<div class="ws-pgrp">فصول منفردة</div>${wsRows(T.chs).map(row).join('')}` : ''}</div>
  ${L ? '' : '<p class="wr-hd-note">أرقام الصفحات تظهر بعد لحظات.</p>'}
  <button type="button" class="chip ws-full" data-wr="struct">🧭 افتح صفحة الهيكل كاملة</button>`;
}

// ---------- changing the text: a chapter's blocks, a heading's block (it and what stands after it up to the next heading
// as large as it or larger), written back through `wrSafe` ----------
const wsLv = (el) => (wrHkOn(el) ? WR_HK[el.dataset.hk][1] : 99);
// what belongs to a part, as the tree has it: its heading, the headings under it in the tree, and what is written after
// each of them up to the next heading (in the text's order; the tree is `wrToc`'s, by what each heading falls under)
const wsUnder = (n, x) => { for (; x; x = x.up) if (x === n) return true; return false; };
function wsOwned(T, t, chId, n) {
  const hs = T.all.filter((x) => x.ch === chId && x.k !== 'ch');
  const out = []; let i = 0, cur = null;
  for (const el of t.content.children) {
    if (wrHkOn(el)) cur = hs[i++] || null;
    if (cur && wsUnder(n, cur)) out.push(el);
  }
  return out;
}
// the place after a part: after the last of what belongs to it
const wsAfter = (T, t, chId, n) => { const o = wsOwned(T, t, chId, n); return o.length ? o[o.length - 1].nextElementSibling : null; };
const wsTpl = (c) => { const t = document.createElement('template'); t.innerHTML = c.html || ''; return t; };
const wsFind = (t, hid) => [...t.content.children].find((x) => wrHkOn(x) && x.dataset.hid === hid) || null;
function wsWrite(c, t) { c.html = wrSafe(t.innerHTML); c.updated = Date.now(); }

// a new page or not, for one heading
function wsNp(b, key) {
  const T = wsTree(b), n = T.byKey[key];
  if (!n || !n.hid) return;
  const c = b.chapters.find((x) => x.id === n.ch), t = wsTpl(c), h = wsFind(t, n.hid);
  if (!h) return;
  const want = !wrBrkHead(h);
  if (want === wrNpDef(h.dataset.hk)) delete h.dataset.np; else h.dataset.np = want ? '1' : '0';
  wsWrite(c, t);
  wrSave(b, 3000);
  render();
  toast(want ? `«${n.t}» يبدأ صفحة جديدة` : `«${n.t}» في الصفحة نفسها بعد ما قبله`);
}

// «＋ عنوان في الهيكل»: written once, in its place
function wsAddPut(b, k, title, up, np) {
  const T = wsTree(b), lv = WR_HK[k][1];
  let c, t, at = null, hp = '';
  const p = up !== 'main' ? T.byKey[up] : null;
  if (p && p.k === 'ch') { c = b.chapters.find((x) => x.id === p.ch); t = wsTpl(c); }
  else if (p && p.hid && p.lv < lv) {
    c = b.chapters.find((x) => x.id === p.ch); t = wsTpl(c);
    if (!wsFind(t, p.hid)) return false;
    at = wsAfter(T, t, p.ch, p); hp = p.hid;
  } else {
    c = wrMainOf(b);
    if (!c) { c = normalizeWChapter({ title: '', main: true }); b.chapters.unshift(c); }
    t = wsTpl(c);
  }
  const h = document.createElement(lv < 2 ? 'h2' : 'h3');
  h.dataset.hk = k; h.dataset.hid = uid();
  if (hp) h.dataset.hp = hp;
  if (np !== wrNpDef(k)) h.dataset.np = np ? '1' : '0';
  h.textContent = title;
  const e = document.createElement('p'); e.append(document.createElement('br'));
  if (at) { at.before(h); h.after(e); } else t.content.append(h, e);
  wsWrite(c, t);
  wrSave(b, 3000);
  return true;
}

// ---------- moving (drag and drop): a heading with all under it, or a chapter among the chapters ----------
// where a dragged one would go, over a row (or the merged book's label): { ok, how: before|after|in|end, to (node), tell }
function wsWhere(T, src, el, y) {
  const row = el && el.closest('.ws-row, [data-wsdrop]');
  if (!row) return null;
  if (row.dataset.wsdrop === 'main') return src.k === 'ch' ? { ok: false, tell: 'الفصل المنفرد يُدمج بزر «ادمجه» في صفحة الكتاب' } : { ok: true, how: 'end', to: null, row };
  const n = T.byKey[row.dataset.wsk];
  if (!n) return null;
  if (n === src) return { ok: false, tell: '', row };
  const r = row.getBoundingClientRect(), top = y < r.top + r.height / 2;
  if (src.k === 'ch') { // a chapter among the chapters
    let x = n; while (x.up) x = x.up;
    if (x.k !== 'ch') return { ok: false, tell: 'الفصل المنفرد يُدمج بزر «ادمجه» في صفحة الكتاب', row };
    if (x === src) return { ok: false, tell: '', row };
    return { ok: true, how: x === n && top ? 'before' : 'after', to: x, row };
  }
  for (let x = n; x; x = x.up) if (x === src) return { ok: false, tell: 'لا يُنقل إلى داخل نفسه', row };
  // (a chapter apart is itself a «فصل»: a «باب» or a «فصل» does not go inside it)
  const noCh = { ok: false, tell: 'الفصل المنفرد فصلٌ: يدخل فيه المبحث والمسألة، لا الباب ولا الفصل', row };
  if (n.k === 'ch') return src.lv >= 2 ? { ok: true, how: 'in', to: n, row } : noCh;
  if (n.lv < src.lv) return { ok: true, how: 'in', to: n, row };
  if (n.lv === src.lv) return { ok: true, how: top ? 'before' : 'after', to: n, row };
  // (over a smaller one: beside its larger of the same size, or into the larger it is in)
  let a = n.up; while (a && a.k !== 'ch' && a.lv > src.lv) a = a.up;
  if (!a) return { ok: true, how: 'end', to: null, row };
  if (a === src) return { ok: false, tell: 'لا يُنقل إلى داخل نفسه', row };
  if (a.k === 'ch') return src.lv >= 2 ? { ok: true, how: 'in', to: a, row } : noCh;
  if (a.lv < src.lv) return { ok: true, how: 'in', to: a, row };
  return { ok: true, how: 'after', to: a, row };
}
// the words of where it goes, for the line under the finger
function wsWhereText(src, w) {
  if (!w) return '';
  if (!w.ok) return w.tell || '';
  const nm = (n) => `«${n.t || wsKind(n)}»`;
  return w.how === 'end' ? `في آخر «${WR_MAIN}»` : w.how === 'in' ? `في آخر ${nm(w.to)}` : w.how === 'before' ? `قبل ${nm(w.to)}` : `بعد ${nm(w.to)}`;
}
// the snapshot to take a move back
const wsSnap = (b, name, del) => ({ book: b.id, name, del: !!del, chapters: JSON.parse(JSON.stringify(b.chapters)), mark: b.mark ? { ...b.mark } : null, aims: b.aims ? { ...b.aims } : null });
function wsMove(b, T, src, w) {
  if (!w || !w.ok) return false;
  if (src.k === 'ch') {
    const i = b.chapters.findIndex((c) => c.id === src.ch);
    const c = b.chapters.splice(i, 1)[0];
    let j = b.chapters.findIndex((x) => x.id === w.to.ch);
    if (j < 0) { b.chapters.splice(i, 0, c); return false; }
    if (w.how === 'after') j++;
    b.chapters.splice(j, 0, c);
    return true;
  }
  const sc = b.chapters.find((x) => x.id === src.ch);
  const dc = w.how === 'end' ? wrMainOf(b) || (() => { const m = normalizeWChapter({ title: '', main: true }); b.chapters.unshift(m); return m; })() : b.chapters.find((x) => x.id === w.to.ch);
  if (!sc || !dc) return false;
  const st = wsTpl(sc), dt = sc === dc ? st : wsTpl(dc);
  const h = wsFind(st, src.hid);
  if (!h) return false;
  const blk = wsOwned(T, st, sc.id, src);
  if (blk[0] !== h) return false;
  // where it goes, and what it falls under there
  let ref = null, hp = '';
  if (w.how === 'in' && w.to.k !== 'ch') { if (!wsFind(dt, w.to.hid)) return false; ref = wsAfter(T, dt, dc.id, w.to); hp = w.to.hid; }
  else if (w.how === 'before' || w.how === 'after') {
    const y = wsFind(dt, w.to.hid); if (!y) return false;
    ref = w.how === 'before' ? y : wsAfter(T, dt, dc.id, w.to);
    hp = w.to.up && w.to.up.hid ? w.to.up.hid : '';
  }
  // (a place inside what moves is none)
  while (ref && blk.includes(ref)) ref = ref.nextElementSibling;
  // his bookmark, held by a mark in the text while it moves
  const mk = wsMarkIn(b, [sc, dc], sc === dc ? [st] : [st, dt]);
  // its footnotes, to the other chapter, each id new if taken there
  if (sc !== dc) {
    for (const s of blk.flatMap((x) => (x.matches('sup.fn') ? [x] : [...x.querySelectorAll('sup.fn')]))) {
      const fid = s.dataset.fn;
      if (!fid || !(fid in sc.notes)) continue;
      let nid = fid;
      if (fid in dc.notes) { nid = uid(); s.dataset.fn = nid; }
      dc.notes[nid] = sc.notes[fid]; if (sc.nhtml && sc.nhtml[fid]) { if (!dc.nhtml) dc.nhtml = {}; dc.nhtml[nid] = sc.nhtml[fid]; }
      delete sc.notes[fid]; if (sc.nhtml) delete sc.nhtml[fid];
    }
  }
  // what falls under what: the heading under its new place; each one under it under the same one as before, by name
  if (hp) h.dataset.hp = hp; else delete h.dataset.hp;
  const hs = T.all.filter((x) => x.ch === sc.id && x.k !== 'ch');
  let i = 0;
  for (const el of st.content.children) {
    if (!wrHkOn(el)) continue;
    const n = hs[i++];
    if (!n || n === src || !blk.includes(el) || !n.up || !n.up.hid) continue;
    el.dataset.hp = n.up.hid;
  }
  for (const x of blk) { if (ref) ref.before(x); else dt.content.append(x); }
  wsMarkOut(b, mk, [sc, dc], sc === dc ? [st] : [st, dt]);
  if (sc !== dc) wsWrite(sc, st);
  wsWrite(dc, dt);
  return true;
}
// his bookmark through a move: an empty mark put where it stands (counted in the chapter's letters), found after
const wsMarkIn = (b, chs, ts) => {
  const m = b.mark, k = m ? chs.findIndex((c) => c.id === m.ch) : -1;
  if (k < 0) return null;
  const t = ts[Math.min(k, ts.length - 1)], w = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT);
  let left = m.at;
  while (w.nextNode()) {
    const n = w.currentNode;
    if (left <= n.textContent.length) { const x = document.createElement('i'); x.dataset.wsmk = '1'; n.splitText(left).before(x); return x; }
    left -= n.textContent.length;
  }
  return null;
};
function wsMarkOut(b, x, chs, ts) {
  if (!x) return;
  const k = ts.findIndex((t) => t.content.contains(x));
  if (k >= 0) {
    const r = document.createRange(); r.setStart(ts[k].content, 0); r.setEndBefore(x);
    const at = r.toString().length, c = chs[Math.min(k, chs.length - 1)];
    const target = ts.length === 1 ? chs.find((y) => y.id === b.mark.ch) : c;
    b.mark = { ch: target.id, at, snip: b.mark.snip };
  }
  x.remove();
}
// the drag: the grip held, a ghost of the row under the finger, a line where it would go, the page scrolling at its edges
let wsDrag = null;
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('[data-wsgrip]');
  if (!g || wsDrag || (e.button && e.pointerType === 'mouse')) return;
  const b = wrUi.book && wrBook(wrUi.book);
  if (!b) return;
  const T = wsTree(b), src = T.byKey[g.dataset.wsgrip];
  if (!src || (src.k !== 'ch' && !src.hid)) return;
  e.preventDefault();
  const row = g.closest('.ws-row'), r = row.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'ws-ghost'; ghost.textContent = `${wsKind(src)}: ${src.t}`;
  ghost.style.width = `${Math.min(r.width, 320)}px`;
  document.body.append(ghost);
  const tip = document.createElement('div'); tip.className = 'ws-dtip'; document.body.append(tip);
  const fam = new Set(); (function add(n) { fam.add(n.key); n.kids.forEach(add); })(src);
  for (const x of document.querySelectorAll('.ws-row')) if (fam.has(x.dataset.wsk)) x.classList.add('ws-moving');
  try { g.setPointerCapture(e.pointerId); } catch {}
  wsDrag = { b, T, src, g, id: e.pointerId, ghost, tip, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, w: null, raf: 0 };
  wsDragAt(e.clientX, e.clientY);
  wsDrag.raf = requestAnimationFrame(wsAutoScroll);
}, { passive: false });
function wsDragAt(x, y) {
  const d = wsDrag; if (!d) return;
  d.x = x; d.y = y;
  d.ghost.style.top = `${Math.max(56, y - 70)}px`; // (above the finger, the rows under it in sight)
  d.ghost.style.left = `${Math.max(6, Math.min(innerWidth - d.ghost.offsetWidth - 6, x - d.ghost.offsetWidth + 40))}px`;
  const el = document.elementFromPoint(Math.min(innerWidth - 2, Math.max(2, innerWidth / 2)), y);
  const w = wsWhere(d.T, d.src, el, y);
  d.w = w;
  for (const x2 of document.querySelectorAll('.ws-row.ws-into, .ws-grp.ws-into')) x2.classList.remove('ws-into');
  const ind = $('wsInd'), tree = $('wsTree');
  d.tip.textContent = wsWhereText(d.src, w) || 'حرّكه إلى مكانه ثم ارفع إصبعك';
  d.tip.classList.toggle('bad', !!w && !w.ok);
  if (!ind || !tree) return;
  if (!w || !w.ok) { ind.hidden = true; return; }
  // the line: before a row, after a row's last one under it, or at the end of what it goes into
  const rowOf = (n) => tree.querySelector(`.ws-row[data-wsk="${CSS.escape(n.key)}"]`);
  const lastOf = (n) => { let x = n; while (x.kids.length) x = x.kids[x.kids.length - 1]; return rowOf(x); };
  const tr = tree.getBoundingClientRect();
  let at = null, depth = 0;
  if (w.how === 'before') { at = rowOf(w.to).getBoundingClientRect().top; depth = w.to.d; }
  else if (w.how === 'after') { at = lastOf(w.to).getBoundingClientRect().bottom; depth = w.to.d; }
  else if (w.how === 'in') { at = lastOf(w.to).getBoundingClientRect().bottom; depth = w.to.d + 1; rowOf(w.to).classList.add('ws-into'); }
  else { const rs = d.T.roots.length ? lastOf(d.T.roots[d.T.roots.length - 1]) : tree.querySelector('[data-wsdrop="main"]'); at = rs.getBoundingClientRect().bottom; tree.querySelector('[data-wsdrop="main"]').classList.add('ws-into'); }
  ind.hidden = false;
  ind.style.top = `${at - tr.top - 2}px`;
  ind.style.insetInlineStart = `${8 + 18 * depth}px`;
}
function wsAutoScroll() {
  const d = wsDrag; if (!d) return;
  const edge = 80, sp = d.y < edge ? -Math.ceil((edge - d.y) / 6) : d.y > innerHeight - edge ? Math.ceil((d.y - innerHeight + edge) / 6) : 0;
  if (sp) { window.scrollBy(0, sp); wsDragAt(d.x, d.y); }
  d.raf = requestAnimationFrame(wsAutoScroll);
}
document.addEventListener('pointermove', (e) => { if (wsDrag && e.pointerId === wsDrag.id) { e.preventDefault(); wsDragAt(e.clientX, e.clientY); } }, { passive: false });
function wsDragEnd(e, cancel) {
  const d = wsDrag;
  if (!d || e.pointerId !== d.id) return;
  wsDrag = null;
  cancelAnimationFrame(d.raf);
  d.ghost.remove(); d.tip.remove();
  const ind = $('wsInd'); if (ind) ind.hidden = true;
  for (const x of document.querySelectorAll('.ws-moving, .ws-into')) x.classList.remove('ws-moving', 'ws-into');
  if (cancel || !d.w || !d.w.ok) { if (d.w && !d.w.ok && d.w.tell) toast(d.w.tell); return; }
  const snap = wsSnap(d.b, d.src.t || wsKind(d.src));
  const tell = wsWhereText(d.src, d.w);
  if (!wsMove(d.b, d.T, d.src, d.w)) { toast('لم يُنقل: تعذّر إيجاد مكانه في النص'); return; }
  wrSave(d.b, 3000);
  snap.after = d.b.updated; wsUi.undo = snap; // (good only while the book is as the move left it)
  render();
  const r = document.querySelector(`.ws-row[data-wsk="${CSS.escape(d.src.key)}"]`);
  if (r && typeof wrFlash === 'function') wrFlash(r);
  toast(`نُقل «${d.src.t || wsKind(d.src)}» ${tell}`);
}
document.addEventListener('pointerup', (e) => wsDragEnd(e, false));
document.addEventListener('pointercancel', (e) => wsDragEnd(e, true));

// ---------- the page's buttons, fields and form ----------
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-action^="ws-"]');
  if (!t) return;
  const a = t.dataset.action, v = t.dataset.v;
  const b = wrUi.book && wrBook(wrUi.book);
  if (!b) return;
  if (a === 'ws-open-page') { wrUi.struct = true; wsUi.add = null; wsUi.del = null; render(); window.scrollTo(0, 0); return; }
  if (a === 'ws-back') { wrUi.struct = false; wsUi.add = null; wsUi.del = null; render(); window.scrollTo(0, 0); return; }
  if (a !== 'ws-del') wsUi.armed = '';
  if (a === 'ws-np') { wsNp(b, v); return; }
  if (a === 'ws-pano') { wsUi.pano = !wsUi.pano; try { localStorage.setItem('mahami-wspano', wsUi.pano ? '1' : '0'); } catch {} render(); return; }
  if (a === 'ws-pgo') { // from the overview to its row (its aim box open)
    const pn = wsTree(b).byKey[v];
    if (pn && (pn.hid || pn.k === 'ch') && !wsAim(b, v)) wsUi.open[v] = true;
    render();
    const r = document.querySelector(`.ws-row[data-wsk="${CSS.escape(v)}"]`);
    if (r) { r.scrollIntoView({ block: 'center' }); if (typeof wrFlash === 'function') wrFlash(r); }
    return;
  }
  if (a === 'ws-del') {
    const n = wsTree(b).byKey[v]; if (!n) return;
    if (n.k !== 'ch') { wsAimNow(b); wsUi.del = { book: b.id, key: v, t: n.t, armed: false }; render(); return; }
    if (wsUi.armed !== v) { wsUi.armed = v; render(); setTimeout(() => { if (wsUi.armed === v) { wsUi.armed = ''; if (wrUi.struct) render(); } }, 4000); return; }
    wsUi.armed = '';
    wsAimNow(b);
    const snap = wsSnap(b, n.t || wsKind(n), true);
    b.chapters = b.chapters.filter((c) => c.id !== n.ch);
    if (b.mark && b.mark.ch === n.ch) b.mark = null;
    if (b.aims && b.aims[v]) { delete b.aims[v]; if (!Object.keys(b.aims).length) delete b.aims; }
    wrSave(b, 3000); snap.after = b.updated; wsUi.undo = snap; render(); toast(`حُذف «${snap.name}»`); return;
  }
  if (a === 'ws-del-x') { wsUi.del = null; render(); return; }
  if ((a === 'ws-del-one' || a === 'ws-del-all') && wsUi.del && wsUi.del.book === b.id) {
    const d = wsUi.del, n = wsTree(b).byKey[d.key];
    if (!n || n.t !== d.t) { wsUi.del = null; render(); return; }
    if (a === 'ws-del-all' && !d.armed) { d.armed = true; render(); return; }
    wsAimNow(b);
    const snap = wsSnap(b, n.t || wsKind(n), true);
    wsUi.del = null;
    if (!wsDelDo(b, d.key, a === 'ws-del-all')) { render(); toast('تعذّر إيجاده في النص'); return; }
    wrSave(b, 3000); snap.after = b.updated; wsUi.undo = snap; render();
    toast(a === 'ws-del-all' ? `حُذف «${snap.name}» وما تحته` : `حُذف عنوان «${snap.name}»، وبقي ما تحته`); return;
  }
  if (a === 'ws-aim') { wsUi.open[v] = true; render(); const x = document.querySelector(`[data-wsaim="${CSS.escape(v)}"]`); if (x) x.focus(); return; }
  if (a === 'ws-add') { wsUi.add = { book: b.id, k: 'bab', t: '', up: '', np: '' }; render(); const i = document.querySelector('.ws-add input[name="t"]'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } return; }
  if (a === 'ws-add-x') { wsUi.add = null; render(); return; }
  if (a === 'ws-add-k' && wsUi.add && WR_HK[v]) {
    const f = t.closest('form'), A = wsUi.add;
    A.t = f.elements.t.value;
    if (f.elements.up.dataset.picked) A.up = f.elements.up.value;
    const on = f.elements.np.checked;
    A.np = on === wrNpDef(A.k) ? '' : on ? '1' : '0'; // (what he chose stays; the new kind's own way otherwise)
    if (A.np && (A.np === '1') === wrNpDef(v)) A.np = '';
    A.k = v; render(); return;
  }
  if (a === 'ws-undo' && wsUi.undo && wsUi.undo.book === b.id && wsUi.undo.after === b.updated) {
    const u = wsUi.undo; wsUi.undo = null;
    b.chapters = u.chapters.map((c) => normalizeWChapter({ ...c, updated: Date.now() }));
    b.mark = u.mark;
    if (u.aims) b.aims = u.aims; else delete b.aims;
    wrSave(b, 3000); render(); toast(u.del ? `رجع «${u.name}»` : `رجع «${u.name}» إلى مكانه`); return;
  }
  if (a === 'ws-go') { // in the editor, at this part
    wsUi.del = null;
    if (v === 'main') { const m = wrMainOf(b); if (m) wrEdit(b, m.id); return; }
    const n = wsTree(b).byKey[v];
    if (!n) return;
    wrEdit(b, n.ch);
    if (n.hid) setTimeout(() => { if (wrState && wrState.ch.id === n.ch) wrTocGo(n.ch, n.hid); }, 350);
  }
});
document.addEventListener('change', (e) => { if (e.target.matches('.ws-add select[name="up"]')) e.target.dataset.picked = '1'; });
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-wsform="add"]');
  if (!f) return;
  e.preventDefault();
  const b = wrUi.book && wrBook(wrUi.book), A = wsUi.add;
  if (!b || !A) return;
  const title = f.elements.t.value.replace(/\s+/g, ' ').trim();
  if (!title) { toast('اكتب العنوان أولاً'); f.elements.t.focus(); return; }
  if (!wsAddPut(b, A.k, title, f.elements.up.value, f.elements.np.checked)) { toast('تعذّر إيجاد مكانه'); return; }
  wsUi.add = null; render();
  toast(`أُضيف ${wrHkName(A.k)}: «${title}»`);
});
// the aims: kept as he writes, each box as tall as its words
const wsFit = (x) => { x.style.height = 'auto'; x.style.height = `${x.scrollHeight + 2}px`; };
let wsAimT = 0;
function wsAimNow(b) { if (wsAimT) { clearTimeout(wsAimT); wsAimT = 0; wrSave(b, 3000); } } // (an aim just typed, kept before a delete)
document.addEventListener('input', (e) => {
  const x = e.target.closest('[data-wsaim]');
  if (!x) return;
  wsFit(x);
  const b = wrUi.book && wrBook(wrUi.book);
  if (!b) return;
  const k = x.dataset.wsaim, v = x.value;
  if (k === 'book') { if (v.trim()) b.aim = v; else delete b.aim; }
  else { if (!b.aims) b.aims = {}; if (v.trim()) b.aims[k] = v; else delete b.aims[k]; if (!Object.keys(b.aims).length) delete b.aims; }
  // (the overview above, as he writes: his «لاحظ الخلل في مقصد الكتاب»)
  const pv = document.querySelector(`[data-wspa="${CSS.escape(k)}"]`);
  if (pv) { const has = !!v.trim(); pv.classList.toggle('no', !has); pv.innerHTML = has ? `🎯 ${esc(v)}` : 'لم تكتب مقصده بعد'; }
  clearTimeout(wsAimT); wsAimT = setTimeout(() => wrSave(b, 3000), 600);
});
