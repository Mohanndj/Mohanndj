'use strict';
// Benefits extras (v93): categories the user names (S.settings.benCats, each benefit's `cats`), many benefits
// pasted at once (each book name or page number starts a new one, shown in a preview before saving), the apps
// a benefit goes to with its text copied (S.settings.benApps, e.g. NotebookLM; S.settings.benGo opens one after
// a new benefit is saved) and a Word file of the benefits, all of them or one category.

const benUi = { cat: '' }; // '' every category | '-' none | a category id

const benCats = () => (Array.isArray(S.settings.benCats) ? S.settings.benCats.filter((c) => c && c.id && c.name) : []);
const benApps = () => (Array.isArray(S.settings.benApps) ? S.settings.benApps.filter((a) => a && a.id && a.url && benAppUrl(String(a.url))) : []);
const benCatName = (id) => (benCats().find((c) => c.id === id) || {}).name || '';
const benCatList = (f) => (f.cats || []).map(benCatName).filter(Boolean);
const benCatNames = (f) => benCatList(f).join(' | ');
const benCatOk = (f) => !benUi.cat || (benUi.cat === '-' ? !benCatList(f).length : (f.cats || []).some((x) => benCatIn(x, benUi.cat)));
// ---------- the topics as a tree (v324, his words «أن يكون كل موضوع يندرج تحته موضوع، وأستطيع أن أفرع تحته كذلك… من خلال
// الفائدة أو نافذة الفائدة وأنا أقرأ الكتاب» and his choice «أ»): a topic's `parent` is the topic it is under ('' or missing:
// a main topic). A parent that is gone, or a loop (two devices), makes it a main topic. The order is the list's order.
// one index for each list of topics (the list is replaced, never changed in place, when a topic changes)
let benCatIx = { of: null };
function benCatIdx() {
  const raw = S.settings.benCats;
  if (benCatIx.of === raw && raw) return benCatIx;
  const all = benCats(), by = new Map(all.map((c) => [c.id, c])), par = new Map(), kids = new Map();
  const up = (x) => { const c = by.get(x); return c && c.parent && by.has(c.parent) ? c.parent : ''; };
  for (const c of all) {
    let p = up(c.id); const seen = new Set();
    for (let x = p; x && !seen.has(x); x = up(x)) { if (x === c.id) { p = ''; break; } seen.add(x); } // in a loop: a main topic
    par.set(c.id, p);
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(c);
  }
  benCatIx = { of: raw, by, par, kids };
  return benCatIx;
}
const benCatGet = (id) => benCatIdx().by.get(id) || null;
const benCatPar = (id) => benCatIdx().par.get(id) || '';
const benCatKids = (id) => benCatIdx().kids.get(id || '') || [];
// the topics from the main one down to this one
function benCatUp(id) { const out = []; for (let x = id; x && benCatGet(x); x = benCatPar(x)) out.unshift(benCatGet(x)); return out; }
const benCatPath = (id) => benCatUp(id).map((c) => c.name).join(' ← ');
// this topic and every topic under it
function benCatDesc(id) { const out = new Set([id]); for (const c of benCatKids(id)) for (const x of benCatDesc(c.id)) out.add(x); return out; }
const benCatIn = (x, id) => x === id || benCatUp(x).some((c) => c.id === id);
// every topic in the tree's order, with its depth (0 for a main topic)
function benCatTree(id = '', d = 0) { return benCatKids(id).flatMap((c) => [{ c, d }, ...benCatTree(c.id, d + 1)]); }
// a topic that goes away: what was under it goes up to its parent
function benCatDrop(id) {
  const up = benCatPar(id);
  S.settings.benCats = benCats().filter((c) => c.id !== id).map((c) => (c.parent === id ? { ...c, parent: up } : c));
}
// a new benefit takes the category being shown
const benNewCats = () => (benUi.cat && benUi.cat !== '-' && benCatName(benUi.cat) ? [benUi.cat] : []);
// (v266, his choice «أ: يتوحدان في «الموضوع»»): one list of topics. S.settings.benCats keeps them (id, name), the
// benefit its `cats` ids, a highlight in «القارئ» its `tg` names; a name only on a highlight joins the list, and one
// name twice (two devices) is made one.
function tpSync() {
  const cats = benCats(), seen = new Map(), drop = new Map();
  for (const c of cats) { if (seen.has(c.name)) drop.set(c.id, seen.get(c.name).id); else seen.set(c.name, c); }
  const add = [];
  for (const b of S.books || []) for (const h of b.hl || []) for (const t of h.tg || []) if (!seen.has(t)) { const c = { id: uid(), name: t }; seen.set(t, c); add.push(c); }
  if (!drop.size && !add.length) return;
  // (v267) what was written from the dropped twin stays with the one kept
  for (const [id, keep] of drop) { const c = cats.find((x) => x.id === id), k = cats.find((x) => x.id === keep); if (c && k && Array.isArray(c.wr) && c.wr.length) k.wr = [...(k.wr || []), ...c.wr.filter((x) => !(k.wr || []).some((y) => y.w === x.w && y.ch === x.ch))]; }
  S.settings.benCats = [...cats.filter((c) => !drop.has(c.id)).map((c) => (drop.has(c.parent) ? { ...c, parent: drop.get(c.parent) } : c)), ...add];
  if (drop.size) for (const f of S.benefits) if ((f.cats || []).some((x) => drop.has(x))) f.cats = [...new Set(f.cats.map((x) => drop.get(x) || x))];
  save();
}
// a topic's name on the highlights, when it is renamed or deleted
function tpRename(from, to) {
  for (const b of S.books || []) for (const h of b.hl || []) {
    if (!(h.tg || []).includes(from)) continue;
    const a = [...new Set(h.tg.map((t) => (t === from ? to : t)).filter(Boolean))];
    if (a.length) h.tg = a; else delete h.tg;
  }
}
const benCatsLine = (f) => (benCatList(f).length ? `<span class="book-line">🏷 ${esc(benCatNames(f))}</span>` : '');

function benCatSelectHTML() {
  tpSync();
  const cats = benCats();
  if (!cats.length) return '';
  if (benUi.cat && benUi.cat !== '-' && !benCatName(benUi.cat)) benUi.cat = '';
  return `<select id="benefitCat" aria-label="الموضوع"><option value="">كل المواضيع</option>${benCatTree().map(({ c, d }) => `<option value="${c.id}"${benUi.cat === c.id ? ' selected' : ''}>${'\u00A0\u00A0'.repeat(d * 2)}${d ? '└ ' : ''}${esc(c.name)}</option>`).join('')}<option value="-"${benUi.cat === '-' ? ' selected' : ''}>بلا موضوع</option></select>`;
}
const benToolsHTML = () => `<button type="button" class="chip" data-action="ben-imp">📥 عدة فوائد مرة واحدة</button><button type="button" class="chip" data-action="ben-cats">🏷 المواضيع</button><button type="button" class="chip" data-action="ben-apps">🔗 تطبيقاتي</button>`;

// ---------- choosing categories (the benefit's editor and the paste sheet) ----------
// (v324) the tree: the topics he chose (each with its path, ✕ takes it off), then the topics of where he stands (main ones
// first), «▸» goes into a topic's branches and «↩ ارجع خطوة» back; a new topic goes under where he stands
function benCatPickHTML(sel) {
  tpSync();
  if (ldraft && ldraft.catAt === undefined) ldraft.catAt = '';
  return `<div class="field"><span>🏷 الموضوع (اختياري)</span><div id="benCatPick">${benCatPickInner(sel)}</div></div>`;
}
function benCatPickInner(sel) {
  sel = (sel || []).filter((x) => benCatGet(x));
  let at = ldraft && ldraft.catAt && benCatGet(ldraft.catAt) ? ldraft.catAt : '';
  if (ldraft) ldraft.catAt = at;
  const kids = benCatKids(at), here = at ? benCatGet(at).name : '';
  const chip = (c) => { const on = sel.includes(c.id), n = benCatKids(c.id).length;
    return `<span class="bc-chip"><button type="button" class="chip" data-action="ben-cat-pick" data-v="${c.id}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(c.name)}</button>${n ? `<button type="button" class="chip bc-in" data-action="ben-cat-at" data-v="${c.id}" aria-label="فروع «${esc(c.name)}»">▸ ${digitsOut(String(n))}</button>` : ''}</span>`; };
  return `${sel.length ? `<div class="bc-sel"><small>المختار لها:</small>${sel.map((x) => `<button type="button" class="chip" aria-pressed="true" data-action="ben-cat-pick" data-v="${x}" aria-label="أزل «${esc(benCatPath(x))}»">${esc(benCatPath(x))} ✕</button>`).join('')}</div>` : ''}
    ${at ? `<div class="bc-crumb">أنت في: <b>${esc(benCatPath(at))}</b></div><button type="button" class="ghost sm" data-action="ben-cat-at" data-v="${benCatPar(at)}">↩ ارجع خطوة</button>` : benCats().length ? '<div class="bc-crumb">المواضيع الرئيسية:</div>' : ''}
    ${kids.length ? `<div class="chips wrap">${kids.map(chip).join('')}</div>` : at ? '<p class="note-text">لا فروع تحته بعد.</p>' : ''}
    <div class="ben-cat-new"><input type="text" id="benCatNew" placeholder="${at ? `فرع جديد تحت «${esc(here)}»` : 'موضوع جديد'}" autocomplete="off" data-novoice aria-label="موضوع جديد"><button type="button" class="ghost sm" data-action="ben-cat-quick">أضف</button></div>`;
}
const benCatPickPaint = () => { const el = $('benCatPick'); if (el && ldraft && ldraft.cats) el.innerHTML = benCatPickInner(ldraft.cats); };
function benCatCreate(name, parent) {
  name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) return null;
  const same = benCats().find((c) => c.name === name);
  if (same) return same;
  const c = { id: uid(), name };
  if (parent && benCatGet(parent)) c.parent = parent;
  S.settings.benCats = [...benCats(), c];
  save();
  return c;
}

// ---------- managing the categories ----------
function openBenCats() {
  tpSync();
  ldraft = { kind: 'bencats', id: '', isNew: false };
  const cats = benCats();
  // (v324) with its branches, as «المكتبة ← المواضيع» counts
  const cnt = (c) => { const all = benCatDesc(c.id), names = new Set([...all].map(benCatName)); return [benCatBens(c.id).length, (S.books || []).reduce((k, b) => k + (b.hl || []).filter((h) => (h.tg || []).some((t) => names.has(t))).length, 0)]; };
  const say = (c) => { const [a, t] = cnt(c); return [a ? plural(a, 'فائدة واحدة', 'فائدتان', 'فوائد', 'فائدة') : '', t ? plural(t, 'تظليل واحد', 'تظليلان', 'تظليلات', 'تظليلاً') : ''].filter(Boolean).join(' | ') || 'لا شيء فيه'; };
  const tree = benCatTree(), paths = new Map(tree.map(({ c }) => [c.id, benCatPath(c.id)]));
  $('libForm').innerHTML = `${sheetHead('🏷 المواضيع')}
    <p class="note-text explain">الموضوع نفسه في الفوائد وفي تظليل القارئ، ويجمعهما في «المكتبة ← المواضيع». حذف الموضوع لا يحذف فوائده ولا تظليلاته.</p>
    ${cats.length ? `<div class="bc-list">${tree.map(({ c, d }) => { const no = benCatDesc(c.id), par = benCatPar(c.id);
      return `<div class="bc-row" style="margin-inline-start:${Math.min(d, 4) * 16}px"><input type="text" data-bcat="${c.id}" value="${esc(c.name)}" aria-label="اسم الموضوع" autocomplete="off" data-novoice><label class="bc-par"><span>تحت:</span><select data-bpar="${c.id}" aria-label="تحت أي موضوع"><option value="">موضوع رئيسي</option>${tree.filter((x) => !no.has(x.c.id)).map((x) => `<option value="${x.c.id}"${x.c.id === par ? ' selected' : ''}>${esc(paths.get(x.c.id))}</option>`).join('')}</select></label><small class="dbox">${esc(say(c))}</small><button type="button" class="ghost sm" data-action="ben-cat-del" data-v="${c.id}">حذف</button></div>`; }).join('')}</div>
      <p class="note-text explain">تغيير «تحت» ينقل الموضوع بفروعه وفوائده. وحذف موضوع يرفع فروعه إلى ما فوقه.</p>` : '<p class="note-text">لا مواضيع بعد.</p>'}
    <div class="ben-cat-new"><input type="text" id="bcNew" placeholder="موضوع جديد، مثل: الصبر" autocomplete="off" data-novoice aria-label="موضوع جديد"><button type="button" class="ghost" data-action="ben-cat-add">أضف</button></div>
    <div class="sheet-actions"><button type="submit" class="primary">حفظ</button></div>`;
  showLib();
}
// names typed in the list are kept before the list is drawn again
function benCatsRenames() {
  const cats = benCats().map((c) => ({ ...c }));
  for (const el of document.querySelectorAll('[data-bcat]')) {
    const c = cats.find((x) => x.id === el.dataset.bcat); let name = el.value.replace(/\s+/g, ' ').trim();
    if (c && name && !cats.some((x) => x !== c && x.name === name)) { name = name.slice(0, 40); if (c.name !== name) tpRename(c.name, name); c.name = name; }
  }
  // (v324) «تحت:»: never under itself or a topic under it (the list offers none, this keeps it so)
  const parOf = (id) => (cats.find((x) => x.id === id) || {}).parent || '';
  for (const el of document.querySelectorAll('[data-bpar]')) {
    const c = cats.find((x) => x.id === el.dataset.bpar), to = el.value;
    if (!c || !cats.some((x) => x.id === to)) { if (c && !to && c.parent) c.parent = ''; continue; }
    let loop = false;
    for (let x = to, n = 0; x && n < 99; x = parOf(x), n++) if (x === c.id) { loop = true; break; }
    if (!loop) c.parent = to;
  }
  S.settings.benCats = cats;
}
function saveBenCats() {
  benCatsRenames();
  if ($('bcNew').value.trim()) benCatCreate($('bcNew').value);
  save();
  setTimeout(() => toast('حُفظت المواضيع'), 300);
  return true;
}

// ---------- apps a benefit goes to ----------
function benAppsRowHTML() {
  const apps = benApps();
  return apps.length ? `<div class="ben-apps"><small>انسخها وانتقل إلى:</small><div class="btn-row">${apps.map((a) => `<button type="button" class="chip" data-action="ben-app-go" data-v="${a.id}">↗ ${esc(a.name)}</button>`).join('')}</div></div>` : '';
}
// only web links and app links; never a script
function benAppUrl(u) {
  u = u.trim();
  if (!u) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u}`;
  return /^(javascript|data|vbscript|file):/i.test(u) ? '' : u;
}
function openBenApps() {
  const apps = benApps(), go = S.settings.benGo || '';
  // with no app listed yet the choice below is not a choice: the first app added becomes it
  ldraft = { kind: 'benapps', id: '', isNew: false, hadApps: apps.length > 0 };
  $('libForm').innerHTML = `${sheetHead('🔗 تطبيقاتي للفوائد')}
    <p class="note-text explain">من محرر الفائدة تنتقل إلى التطبيق مباشرة، ويُنسخ نص الفائدة لتلصقه هناك. ويمكن أن ينقلك التطبيق إليه وحده بعد حفظ كل فائدة جديدة.</p>
    ${apps.length ? `<div class="bc-list">${apps.map((a) => `<div class="ba-row"><input type="text" data-bapp="${a.id}" data-k="name" value="${esc(a.name)}" aria-label="اسم التطبيق" autocomplete="off" data-novoice><input type="url" dir="ltr" data-bapp="${a.id}" data-k="url" value="${esc(a.url)}" aria-label="رابطه" autocomplete="off" data-novoice><button type="button" class="ghost sm" data-action="ben-app-del" data-v="${a.id}">حذف</button></div>`).join('')}</div>` : ''}
    <div class="field"><span>أضف تطبيقاً</span>
      <div class="ba-row"><input type="text" id="baName" placeholder="الاسم، مثل: NotebookLM" autocomplete="off" aria-label="اسم التطبيق" data-novoice><input type="url" dir="ltr" id="baUrl" placeholder="https://notebooklm.google.com" autocomplete="off" aria-label="رابطه" data-novoice><button type="button" class="ghost sm" data-action="ben-app-add">أضف</button></div>
      ${apps.some((a) => /notebooklm/i.test(a.url)) ? '' : '<div class="btn-row"><button type="button" class="chip" data-action="ben-app-nlm">＋ NotebookLM</button></div>'}
    </div>
    <label class="field"><span>بعد حفظ فائدة جديدة</span><select id="baGo"><option value="">ابقَ في التطبيق</option>${apps.map((a) => `<option value="${a.id}"${go === a.id ? ' selected' : ''}>انسخها وانقلني إلى ${esc(a.name)}</option>`).join('')}</select></label>
    <label class="switch"><input type="checkbox" id="baRecShare"${S.settings.benRecShare !== false ? ' checked' : ''}><span>بعد انتهاء التسجيل الصوتي افتح قائمة الإرسال فوراً</span></label>
    <p class="note-text explain">الجوال لا يسمح بإرسال ملف إلى تطبيق بعينه دون قائمته، فتُفتح القائمة وحدها بعد التسجيل. وإن ضغطت مطولاً على التطبيق فيها واخترت «تثبيت» صار أولها دائماً.</p>
    <div class="sheet-actions"><button type="submit" class="primary">حفظ</button></div>`;
  showLib();
}
function benAppsEdits() {
  const apps = benApps().map((a) => ({ ...a }));
  for (const el of document.querySelectorAll('[data-bapp]')) {
    const a = apps.find((x) => x.id === el.dataset.bapp);
    if (!a) continue;
    if (el.dataset.k === 'name' && el.value.trim()) a.name = el.value.trim();
    if (el.dataset.k === 'url' && benAppUrl(el.value)) a.url = benAppUrl(el.value);
  }
  S.settings.benApps = apps;
  if ($('baGo') && ldraft && ldraft.hadApps) S.settings.benGo = $('baGo').value;
  if ($('baRecShare')) S.settings.benRecShare = $('baRecShare').checked;
}
function benAppAdd() {
  const url = benAppUrl($('baUrl').value);
  if (!url) { toast('اكتب رابط التطبيق.'); $('baUrl').focus(); return false; }
  let name = $('baName').value.trim();
  if (!name) { try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { name = 'تطبيق'; } }
  const id = uid(), first = !benApps().length;
  S.settings.benApps = [...benApps(), { id, name, url }];
  if (first && !S.settings.benGo) S.settings.benGo = id;
  return true;
}
function saveBenApps() {
  benAppsEdits();
  if ($('baUrl').value.trim() && !benAppAdd()) return false;
  if (!benApps().some((a) => a.id === S.settings.benGo)) S.settings.benGo = '';
  save();
  setTimeout(() => toast('حُفظت تطبيقاتك'), 300);
  return true;
}
const benCopyText = (f) => [f.title, [f.book, f.page !== '' && f.page != null ? `صفحة ${f.page}` : ''].filter(Boolean).join(' | '), f.text, f.lesson ? `يُستفاد منها: ${f.lesson}` : ''].filter(Boolean).join('\n');
// «📋» on a benefit as it is read: its title, its book and page, and its text, ready to paste;
// written inside the tap itself (a phone refuses it later)
const benCpBtn = (id) => `<button type="button" class="ben-cp" data-action="lib-ben-copy" data-v="${id}" aria-label="انسخ الفائدة" title="انسخ الفائدة">📋</button>`;
function benCopyOne(f) {
  const bk = benefitBookTitle(f);
  const where = [bk !== 'بلا كتاب' ? `الكتاب: ${bk}` : '', f.page !== '' ? `صفحة ${digitsOut(f.page)}` : ''].filter(Boolean).join(' | ');
  return [f.title, where, f.text, ...bvTexts(f)].filter(Boolean).join('\n');
}
function benCopy(id) {
  const f = getBenefit(id);
  if (!f) return;
  const txt = benCopyOne(f);
  if (!navigator.clipboard) { toast('تعذّر النسخ في هذا الجهاز.'); return; }
  navigator.clipboard.writeText(txt).then(() => toast('نُسخت الفائدة'), () => toast('تعذّر النسخ، حاول مرة أخرى.'));
}

// ---------- the book box: a search box whose list shows every book holding the letters typed ----------
// (the benefits page's filter, and «اسم الكتاب» in a benefit): each word typed is found anywhere in the name,
// spaces, tashkeel and hamza forms aside («كل لنا» and «كلنا» both find «كلنا مرضى نفسيون»)
const bkKey = (s) => benKey(s).replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const bkHas = (title, typed) => { const t = bkKey(title).replace(/\s+/g, ''); return bkKey(typed).split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };
const bookBoxHTML = (id, value, ph, label) => `<span class="bk-box"><input type="${id === 'benefitBook' ? 'search' : 'text'}" id="${id}" value="${esc(value)}" placeholder="${esc(ph)}" aria-label="${esc(label)}" autocomplete="off" data-bkbox><span class="bk-sug" id="${id}Sug" hidden></span></span>`;
const bookBoxTitles = (id) => (id === 'benefitBook' ? benBookTitles() : [...new Set(S.books.map((b) => b.title).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar')));
function bookBoxShow(inp) {
  const sug = $(inp.id + 'Sug');
  if (!sug) return;
  const k = bkKey(inp.value).trim();
  const list = k ? bookBoxTitles(inp.id).filter((t) => bkHas(t, k)) : [];
  const filter = inp.id === 'benefitBook';
  sug.innerHTML = list.slice(0, 30).map((t) => `<button type="button" data-bkpick="${esc(t)}">${esc(t)}</button>`).join('') ||
    (filter && k ? '<small>لا كتاب له فوائد بهذه الحروف</small>' : '');
  sug.hidden = !sug.innerHTML;
}
function bookBoxPick(inp, t) {
  inp.value = t;
  $(inp.id + 'Sug').hidden = true;
  if (inp.id === 'benefitBook') { libUi.benefitBook = t; render(); }
}
document.addEventListener('input', (e) => {
  const inp = e.target;
  if (!inp.matches || !inp.matches('[data-bkbox]')) return;
  bookBoxShow(inp);
  // the filter changes only when a book is chosen, or when the box is emptied (all books again)
  if (inp.id === 'benefitBook' && !inp.value.trim() && libUi.benefitBook) { libUi.benefitBook = ''; render(); }
});
document.addEventListener('keydown', (e) => {
  const inp = e.target;
  if (e.key !== 'Enter' || !inp.matches || !inp.matches('[data-bkbox]')) return;
  const first = $(inp.id + 'Sug') && $(inp.id + 'Sug').querySelector('[data-bkpick]');
  if (first) { e.preventDefault(); bookBoxPick(inp, first.dataset.bkpick); }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-bkpick]');
  if (b) { const inp = b.closest('.bk-box').querySelector('[data-bkbox]'); bookBoxPick(inp, b.dataset.bkpick); return; }
  // a tap anywhere else closes the lists
  document.querySelectorAll('.bk-sug:not([hidden])').forEach((s) => { if (!s.parentNode.contains(e.target)) s.hidden = true; });
});

// the copy is written inside the tap itself (a phone refuses it later), then the app opens
function benGoTo(app, f) {
  const txt = benCopyText(f);
  if (txt && navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
  window.open(app.url, '_blank', 'noopener');
  toast(txt ? `نُسخت الفائدة، الصقها في ${app.name}` : `فُتح ${app.name}`);
}
function benGoAfterSave(id) {
  const app = benApps().find((a) => a.id === S.settings.benGo), f = getBenefit(id);
  if (app && f) benGoTo(app, { ...f, book: benefitBookTitle(f) === 'بلا كتاب' ? '' : benefitBookTitle(f) });
}

// ---------- many benefits pasted at once ----------
const BEN_NUM = (s) => parseInt(String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), 10);
const benKey = (s) => String(s || '').replace(/[ً-ْـ«»"'“”()[\]]/g, '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
const benBookOf = (name) => { const k = benKey(name); return k ? S.books.find((b) => benKey(b.title) === k) : null; };
// «الموافقات» or «كتاب: الموافقات» (a label, quotes and brackets are not part of the name)
const benBookName = (s) => String(s || '').replace(/^\s*(?:[-•*–]|[0-9٠-٩]+\s*[-.):])\s*/, '').replace(/^(?:اسم\s+)?(?:ال)?كتاب\s*[:：]\s*/, '').replace(/[«»"“”()[\]]/g, '').replace(/[\s،,:：\-–|]+$/, '').trim();
const BEN_PAGE = /(^|[\s(\[،,:：\-–|])(?:ال)?(?:صفحة|ص)\s*[:：.\-]?\s*([0-9٠-٩۰-۹]+)(?:\s*(?:[-–—]|إلى)\s*[0-9٠-٩۰-۹]+)?\s*[)\]]?/;
const benShort = (s) => s.length <= 60 && !/[.!؟?]\s*$/.test(s) && !/[.!؟?]\s/.test(s);

function benParse(text, defBook) {
  const out = [], dropped = [];
  let cur = null, carry = benBookName(defBook || ''), field = 'text', prevBlank = true, lastLine = -1;
  const fresh = () => ({ book: carry, page: '', title: '', text: [], lesson: [], ownBook: false });
  const has = (b) => b && (b.title || b.text.some((x) => x.trim()) || b.lesson.some((x) => x.trim()));
  const close = () => { if (cur && (has(cur) || cur.page !== '' || cur.ownBook)) out.push(cur); cur = null; field = 'text'; };
  const start = (book, page) => {
    close();
    cur = fresh();
    if (book) { cur.book = book; cur.ownBook = true; carry = book; }
    if (page !== undefined) cur.page = page;
  };
  const push = (s) => { if (!cur) cur = fresh(); cur[field].push(s); lastLine = cur[field].length - 1; };
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const L = raw.trim();
    if (!L) { if (cur && cur[field].length) cur[field].push(''); prevBlank = true; continue; }
    let m;
    // a line of dashes or stars ends a benefit
    if (/^(?![.\s]+$)[-–—_*=~•.\s]{3,}$/.test(L)) { close(); prevBlank = true; continue; }
    if ((m = L.match(/^(?:اسم\s+)?(?:ال)?كتاب\s*[:：]\s*(.+)$/))) {
      const pm = m[1].match(BEN_PAGE);
      const book = benBookName(pm ? m[1].slice(0, pm.index + pm[1].length) : m[1]);
      if (cur && !has(cur) && !cur.ownBook) { cur.book = book; cur.ownBook = true; carry = book; if (pm) cur.page = BEN_NUM(pm[2]); } else start(book, pm ? BEN_NUM(pm[2]) : undefined);
      const after = pm ? m[1].slice(pm.index + pm[0].length).replace(/^[\s:：\-–،,)]+/, '') : '';
      if (after) push(after);
      prevBlank = false; continue;
    }
    if ((m = L.match(/^(?:عنوان\s+الفائدة|العنوان)\s*[:：]\s*(.*)$/))) { if (cur && (cur.title || cur.text.some((x) => x.trim()))) start(); if (!cur) cur = fresh(); cur.title = m[1].trim(); prevBlank = false; continue; }
    if ((m = L.match(/^(?:نص\s+الفائدة|الفائدة)\s*[:：]\s*(.*)$/))) { if (cur && cur.text.some((x) => x.trim())) start(); field = 'text'; if (m[1].trim()) push(m[1].trim()); prevBlank = false; continue; }
    if ((m = L.match(/^(?:ما\s+)?(?:يمكن\s+أن\s+)?(?:يُ?ستفاد|يستفاد)(?:\s+منها)?\s*[:：]\s*(.*)$/))) { field = 'lesson'; if (m[1].trim()) push(m[1].trim()); prevBlank = false; continue; }
    const pm = L.replace(/^\s*(?:[-•*–]|[0-9٠-٩]+\s*[-.)])\s+/, '').match(BEN_PAGE);
    if (pm) {
      const line = L.replace(/^\s*(?:[-•*–]|[0-9٠-٩]+\s*[-.)])\s+/, '');
      const before = benBookName(line.slice(0, pm.index + pm[1].length));
      const after = line.slice(pm.index + pm[0].length).replace(/^[\s:：\-–،,)]+/, '');
      // a page heads a benefit when it opens the line, or follows a book's name at the start of a block
      const known = before && benBookOf(before);
      if (!before || known || ((prevBlank || !cur) && benShort(before))) {
        const page = BEN_NUM(pm[2]);
        if (!before && cur && cur.page === '' && !has(cur)) cur.page = page;
        else if (!before && cur && cur.page === '' && field === 'text' && !cur.title && !cur.lesson.length && cur.text.filter((x) => x.trim()).length === 1 && benShort(cur.text.find((x) => x.trim()).trim()) && !cur.ownBook) {
          // «الموافقات» alone on a line, then «ص ٢٣»: that line was the book's name
          cur.book = benBookName(cur.text.find((x) => x.trim())); cur.ownBook = true; carry = cur.book; cur.text = []; cur.page = page;
        } else if (!before && cur && has(cur) && lastLine >= 0 && cur[field].length && cur[field][cur[field].length - 1].trim() && benShort(cur[field][cur[field].length - 1].trim()) && cur[field].length >= 2 && !cur[field][cur[field].length - 2].trim()) {
          // the name of the next book closes the benefit before it: «…نص الفائدة» blank «الاعتصام» «ص ٤٠»
          const name = benBookName(cur[field].pop());
          while (cur[field].length && !cur[field][cur[field].length - 1].trim()) cur[field].pop();
          start(name, page);
        } else start(before, page);
        if (after) push(after);
        prevBlank = false; continue;
      }
    }
    // a book of the library alone on its line
    if ((prevBlank || !cur) && benBookOf(benBookName(L)) && benKey(benBookName(L)) === benKey(L.replace(/^(?:اسم\s+)?(?:ال)?كتاب\s*[:：]\s*/, ''))) {
      const book = benBookOf(benBookName(L)).title;
      if (cur && !has(cur) && !cur.ownBook) { cur.book = book; cur.ownBook = true; carry = book; } else start(book);
      prevBlank = false; continue;
    }
    push(L);
    prevBlank = false;
  }
  close();
  const list = [];
  for (const b of out) {
    const txt = b.text.join('\n').replace(/\n{3,}/g, '\n\n').trim(), lesson = b.lesson.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const bk = benBookOf(b.book);
    const item = { book: bk ? bk.title : b.book, bookId: bk ? bk.id : '', page: b.page, title: b.title, text: txt, lesson };
    if (!txt && !b.title && !lesson) dropped.push(item); else list.push(item);
  }
  return { list, dropped };
}
function openBenImport() {
  ldraft = { kind: 'benimp', id: '', isNew: true, cats: benNewCats(), seen: null, voices: [] };
  benImpDraft = ldraft;
  $('libForm').innerHTML = `${sheetHead('📥 عدة فوائد مرة واحدة')}
    <p class="note-text">الصق النص كما هو: كلما جاء اسم كتاب أو رقم صفحة بدأت فائدة جديدة، وتُعرض عليك قبل الحفظ.</p>
    <button type="button" class="ghost bc-open" data-action="bc-open">📷 صوّر صفحات كتاب</button>
    <details class="bv-fold"><summary>أشكال يفهمها</summary><div class="bi-help">
      <pre>الموافقات
ص ٢٣
نص الفائدة…

الموافقات ص ٤٠
نص فائدة أخرى…

كتاب: الاعتصام | صفحة: ١٥
العنوان: عنوان الفائدة (اختياري)
الفائدة: نصها…
يُستفاد منها: … (اختياري)</pre>
      <p class="note-text">إن لم يُذكر الكتاب فالفائدة من الكتاب الذي قبلها. وسطر من الشرطات «---» يفصل بين فائدتين.</p></div></details>
    <label class="field"><span>النص</span><textarea id="biText" rows="10" placeholder="الصق الفوائد هنا"></textarea></label>
    <details class="bv-fold"><summary>🎙 تسجيل صوتي (اختياري)</summary><p class="note-text">للتفريغ فقط: أرسله إلى تطبيق التفريغ، ثم الصق نصه في «النص». لا يُحفظ التسجيل بعد الحفظ أو الإغلاق.</p><div id="bvBox"></div></details>
    <label class="field"><span>الكتاب إن لم يُذكر في أول النص (اختياري)</span><input type="text" id="biBook" list="biBooks" autocomplete="off" placeholder="اختر من كتبك أو اكتب اسماً"></label>
    <datalist id="biBooks">${S.books.map((b) => `<option value="${esc(b.title)}">`).join('')}</datalist>
    ${benCats().length ? benCatPickHTML(ldraft.cats) : ''}
    <div id="biPrev"></div>
    <div class="sheet-actions"><button type="button" class="ghost" data-action="ben-imp-prev">اعرض المعاينة</button><button type="submit" class="primary">احفظها</button></div>`;
  showLib();
  bvRender();
  setTimeout(() => $('biText') && $('biText').focus(), 50);
}
// a recording made here is only for writing it out: it leaves the phone when the sheet closes
let benImpDraft = null;
document.addEventListener('close', (e) => {
  if (!e.target || e.target.id !== 'libSheet' || !benImpDraft || ldraft === benImpDraft) return;
  for (const v of benImpDraft.voices || []) Media.del(v.mediaId).catch(() => {});
  benImpDraft = null;
}, true);
const benImpKey = () => `${$('biText').value}\u0001${$('biBook').value}`;
function benImpPreview() {
  const r = benParse($('biText').value, $('biBook').value);
  ldraft.seen = benImpKey();
  ldraft.parsed = r;
  const fresh = [...new Set(r.list.filter((f) => f.book && !f.bookId).map((f) => f.book))];
  const nobook = r.list.filter((f) => !f.book).length;
  $('biPrev').innerHTML = !r.list.length && !r.dropped.length ? '<p class="note-text">لا شيء لعرضه. الصق الفوائد أولاً.</p>' : `<div class="bi-sum">
      <b>${r.list.length ? `ستُحفظ ${plural(r.list.length, 'فائدة واحدة', 'فائدتان', 'فوائد', 'فائدة')}` : 'لن تُحفظ أي فائدة'}</b>
      ${fresh.length ? `<span class="dbox">كتب ليست في كتبك: ${fresh.map((x) => `«${esc(x)}»`).join('، ')}</span>` : ''}
      ${nobook ? `<span class="dbox warn">بلا كتاب: ${nobook}</span>` : ''}
      ${r.dropped.length ? `<span class="dbox warn">لن يُحفظ ${plural(r.dropped.length, 'موضع واحد', 'موضعان', 'مواضع', 'موضعاً')} بلا نص: ${r.dropped.map((f) => esc([f.book, f.page !== '' ? `صفحة ${f.page}` : ''].filter(Boolean).join(' ') || 'بلا كتاب')).join('، ')}</span>` : ''}
    </div>
    <div class="ben-reads">${r.list.map((f, i) => `<div class="ben-read"><span class="ben-head"><b>${i + 1}) ${esc(f.title || 'فائدة')}</b><span class="ben-tags">${[f.book ? `📖 ${esc(f.book)}${f.bookId ? '' : ' (ليس في كتبك)'}` : 'بلا كتاب', f.page !== '' ? `صفحة ${f.page}` : ''].filter(Boolean).map((x) => `<small class="dbox">${x}</small>`).join('')}</span></span>${benBody(f)}</div>`).join('')}</div>`;
  $('biPrev').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function saveBenImport() {
  // the preview is shown before anything is saved, and again if the text changed since
  if (ldraft.seen !== benImpKey()) { benImpPreview(); return false; }
  const list = ldraft.parsed.list;
  if (!list.length) { toast('لا فوائد لحفظها.'); return false; }
  const now = Date.now();
  S.benefits.push(...list.map((f, i) => normalizeBenefit({ ...f, cats: ldraft.cats || [], created: now + list.length - i })));
  save();
  setTimeout(() => toast(`أُضيفت ${plural(list.length, 'فائدة واحدة', 'فائدتان', 'فوائد', 'فائدة')}`), 300);
  return true;
}

// ---------- the benefits in Word or PDF (v180: one book too, and PDF; his words: «اجعل الفوائد يمكن تصديرها مرتبطة بكتاب واحدٍ فقط» then «تصدير pdf وورد ومعهما صفحة الكتاب») ----------
const benBookTitles = () => [...new Set(S.benefits.map(benefitBookTitle))].sort((a, b) => a.localeCompare(b, 'ar'));
function openBenWord() {
  tpSync();
  ldraft = { kind: 'benword', id: '', isNew: false, fmt: 'word' };
  const cats = benCats(), n = (id) => benCatBens(id).length;
  const none = S.benefits.filter((f) => !benCatList(f).length).length;
  const books = benBookTitles(), nb = (t) => S.benefits.filter((f) => benefitBookTitle(f) === t).length;
  // what the page shows first: its book, else its category
  const pre = libUi.benefitBook && books.includes(libUi.benefitBook) ? `b:${libUi.benefitBook}` : benUi.cat && (benUi.cat === '-' || benCatName(benUi.cat)) ? benUi.cat : '';
  $('libForm').innerHTML = `${sheetHead(`تصدير ${esc(pageName('benefits'))}`)}
    <label class="field"><span>ما الذي تصدّره؟</span><select id="bwWhat">
      <option value="">كل ${esc(pageName('benefits'))} (${S.benefits.length})</option>
      ${benCatTree().map(({ c }) => `<option value="${c.id}"${pre === c.id ? ' selected' : ''}>موضوع: ${esc(benCatPath(c.id))} (${n(c.id)})</option>`).join('')}
      ${cats.length ? `<option value="-"${pre === '-' ? ' selected' : ''}>بلا موضوع (${none})</option>` : ''}
      ${books.map((t) => `<option value="b:${esc(t)}"${pre === `b:${t}` ? ' selected' : ''}>كتاب: ${esc(t)} (${nb(t)})</option>`).join('')}
    </select></label>
    <div class="field"><span>الصيغة</span><div class="seg" id="bwFmt" role="group"><button type="button" data-action="ben-fmt" data-v="word" aria-pressed="true">وورد</button><button type="button" data-action="ben-fmt" data-v="pdf" aria-pressed="false">PDF</button></div></div>
    <label class="field" id="bwGroupF"${pre.startsWith('b:') ? ' hidden' : ''}><span>رتّبها</span><select id="bwGroup">
      ${cats.length ? '<option value="cat">بالمواضيع</option>' : ''}<option value="book">بالكتب</option>
    </select></label>
    <div class="sheet-actions"><button type="submit" class="primary">${icon('note')} نزّل الملف</button></div>`;
  showLib();
}
function runBenWord() {
  const what = $('bwWhat').value, group = $('bwGroup').value;
  const book = what.startsWith('b:') ? what.slice(2) : '';
  const cat = !book && what && what !== '-' && benCatGet(what) ? what : '';
  const list = cat ? benCatBens(cat) : S.benefits.filter((f) => book ? benefitBookTitle(f) === book : !what || (what === '-' && !benCatList(f).length));
  if (!list.length) { toast('لا فوائد في هذا الاختيار.'); return false; }
  const name = book || (what === '-' ? 'بلا موضوع' : cat ? benCatName(cat) : '');
  // (v324) a topic: by its branches when it has some, as before (by books) when it has none
  return benExport(list, name, book ? 'one' : what === '' ? group : cat && group === 'cat' && benCatKids(cat).length ? `tree:${cat}` : group === 'cat' ? 'flat' : 'book', ldraft.fmt);
}
// (v324) the benefits of a topic and of every topic under it, each once
const benCatBens = (id) => { const all = benCatDesc(id); return S.benefits.filter((f) => (f.cats || []).some((x) => all.has(x))); };
// group: 'cat' (by categories), 'book' (by books), 'flat' (one category, by books, the book under each title), 'one' (one book, by its pages)
function benExport(list, name, group, fmt) {
  const ar = (s) => digitsOut(String(s));
  const pg = (f) => (f.page === '' ? 1e9 : f.page);
  const byBook = (a, b) => benefitBookTitle(a).localeCompare(benefitBookTitle(b), 'ar') || pg(a) - pg(b);
  const groups = [];
  if (group === 'one') groups.push(['', list.slice().sort((a, b) => pg(a) - pg(b))]);
  else if (group.startsWith('tree:')) { // (v324) one topic by its branches, the path under it as the heading, each benefit once
    const top = group.slice(5), left = new Set(list.map((f) => f.id)), up = benCatUp(top).length - 1;
    for (const { c } of [{ c: benCatGet(top) }, ...benCatTree(top)]) {
      const g = list.filter((f) => left.has(f.id) && (f.cats || []).includes(c.id));
      g.forEach((f) => left.delete(f.id));
      if (g.length) groups.push([c.id === top ? c.name : benCatUp(c.id).slice(up).map((x) => x.name).join(' ← '), g.slice().sort(byBook)]);
    }
  } else if (group === 'cat') {
    for (const { c } of benCatTree()) { const g = list.filter((f) => (f.cats || []).includes(c.id)); if (g.length) groups.push([benCatPath(c.id), g.slice().sort(byBook)]); }
    const rest = list.filter((f) => !benCatList(f).length);
    if (rest.length) groups.push(['بلا موضوع', rest.slice().sort(byBook)]);
  } else for (const t of [...new Set(list.map(benefitBookTitle))].sort((a, b) => a.localeCompare(b, 'ar'))) groups.push([t, list.filter((f) => benefitBookTitle(f) === t).sort(byBook)]);
  const head = `${pageName('benefits')}${name ? `: ${name}` : ''}`;
  const meta = `${plural(list.length, 'فائدة واحدة', 'فائدتان', 'فوائد', 'فائدة')} | ${dateBoth(today(), true)}`;
  // under each title: its book (when the groups are not books), its page, its categories (when grouped by books)
  const where = (f) => [group === 'cat' || group === 'flat' || group.startsWith('tree:') ? benefitBookTitle(f) : '', f.page !== '' ? `صفحة ${f.page}` : '', group === 'book' || group === 'one' ? benCatNames(f) : ''].filter(Boolean).join(' | ');
  const body = (f) => [f.text, ...bvTexts(f)].filter(Boolean).join('\n');
  if (fmt === 'pdf') { benPdf(head, meta, groups, where, body); return true; }
  const P = [{ style: 'Title', text: head }, { style: 'Meta', text: ar(meta), center: true }];
  const lines = (s, last) => { const xs = String(s).split('\n').map((x) => x.trim()).filter(Boolean); xs.forEach((t, j) => P.push({ style: j === xs.length - 1 && last ? 'Normal' : 'Tight', text: ar(t) })); };
  groups.forEach(([g, fs], gi) => {
    if (gi) P.push({ style: 'Sep', text: '✦   ✦   ✦' });
    if (g) P.push({ style: 'Heading1', text: ar(g) });
    for (const f of fs) {
      P.push({ style: 'Question', text: ar(f.title || 'فائدة') });
      if (where(f)) P.push({ style: 'Meta', text: ar(where(f)) });
      if (body(f)) lines(body(f), !f.lesson);
      if (f.lesson) lines(`يُستفاد منها: ${f.lesson}`, true);
    }
  });
  const blob = Docx.build(P, { title: head });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mahami-benefits-${today()}.docx`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  setTimeout(() => toast('جُهّز ملف الوورد. تجده في التنزيلات.'), 300);
  return true;
}
// the same in a page printed or saved as PDF from the print window (as the plan is, planprint.js), on as many A4 pages as it takes
function benPdf(head, meta, groups, where, body) {
  let box = document.getElementById('print');
  if (!box) { box = document.createElement('div'); box.id = 'print'; document.body.appendChild(box); }
  let pg = document.getElementById('pageSize');
  if (!pg) { pg = document.createElement('style'); pg.id = 'pageSize'; document.head.appendChild(pg); }
  pg.textContent = '@page{size:A4 portrait;margin:15mm}';
  const lines = (s) => String(s).split('\n').map((x) => x.trim()).filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join('');
  box.className = '';
  box.innerHTML = `<div class="bpd" dir="rtl"><h1>${esc(head)}</h1><p class="bpd-meta">${esc(meta)}</p>
    ${groups.map(([g, fs]) => `${g ? `<h2>${esc(g)}</h2>` : ''}${fs.map((f) => `<article class="bpd-ben"><h3>${esc(f.title || 'فائدة')}</h3>${where(f) ? `<p class="bpd-meta">${esc(where(f))}</p>` : ''}${body(f) ? `<div class="bpd-text">${lines(body(f))}</div>` : ''}${f.lesson ? `<div class="bpd-lesson"><b>يُستفاد منها:</b>${lines(f.lesson)}</div>` : ''}</article>`).join('')}`).join('')}</div>`;
  toast('اختر «حفظ PDF» أو «حفظ في الملفات» من نافذة الطباعة');
  setTimeout(() => window.print(), 300);
}

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action^="ben-"]');
  if (!el) return;
  const { action, v } = el.dataset;
  switch (action) {
    case 'ben-imp': openBenImport(); break;
    case 'ben-imp-prev': benImpPreview(); break;
    case 'ben-cats': openBenCats(); break;
    case 'ben-apps': openBenApps(); break;
    case 'ben-word': openBenWord(); break;
    case 'ben-fmt':
      ldraft.fmt = v === 'pdf' ? 'pdf' : 'word';
      for (const b of $('bwFmt').children) b.setAttribute('aria-pressed', String(b.dataset.v === ldraft.fmt));
      break;
    case 'ben-book-x': { // the book's page, its benefits tab: this book's benefits alone (v180)
      const b = ldraft && ldraft.kind === 'book' && getBook(ldraft.id);
      const list = b ? benefitsOf(b.id) : [];
      if (!list.length) { toast('لا فوائد من هذا الكتاب.'); break; }
      benExport(list, b.title || 'كتاب بلا عنوان', 'one', v === 'pdf' ? 'pdf' : 'word');
      break;
    }
    case 'ben-cat-pick': {
      if (!ldraft || !ldraft.cats) break;
      ldraft.cats = ldraft.cats.includes(v) ? ldraft.cats.filter((x) => x !== v) : [...ldraft.cats, v];
      benCatPickPaint();
      break;
    }
    case 'ben-cat-at': { // (v324) into a topic's branches, or one step back
      if (!ldraft || !ldraft.cats) break;
      ldraft.catAt = v && benCatGet(v) ? v : '';
      benCatPickPaint();
      break;
    }
    // a category made from the benefit's editor is chosen for it at once
    case 'ben-cat-quick': {
      if (!ldraft || !ldraft.cats) break;
      const nm = $('benCatNew').value.replace(/\s+/g, ' ').trim(), had = benCats().find((x) => x.name === nm.slice(0, 40));
      const c = benCatCreate(nm, ldraft.catAt);
      if (!c) { $('benCatNew').focus(); break; }
      if (!ldraft.cats.includes(c.id)) ldraft.cats.push(c.id);
      benCatPickPaint();
      if (had) toast(`«${c.name}» موجود في «${benCatPath(c.id)}»، فاخترته.`);
      break;
    }
    case 'ben-cat-add': {
      const name = $('bcNew').value.trim();
      if (!name) { $('bcNew').focus(); break; }
      benCatsRenames();
      benCatCreate(name);
      openBenCats();
      render();
      setTimeout(() => $('bcNew') && $('bcNew').focus(), 50);
      break;
    }
    case 'ben-cat-del': {
      if (!selArmed(el)) break;
      benCatsRenames();
      tpRename(benCatName(v), '');
      benCatDrop(v);
      for (const f of S.benefits) if ((f.cats || []).includes(v)) f.cats = f.cats.filter((x) => x !== v);
      if (benUi.cat === v) benUi.cat = '';
      save(); openBenCats(); render();
      break;
    }
    case 'ben-app-nlm': $('baName').value = 'NotebookLM'; $('baUrl').value = 'https://notebooklm.google.com'; break;
    case 'ben-app-add': {
      benAppsEdits();
      if (!benAppAdd()) break;
      save(); openBenApps();
      break;
    }
    case 'ben-app-del': {
      if (!selArmed(el)) break;
      benAppsEdits();
      S.settings.benApps = benApps().filter((a) => a.id !== v);
      if (S.settings.benGo === v) S.settings.benGo = '';
      save(); openBenApps();
      break;
    }
    // from the benefit's editor: what is written in it now goes with it
    case 'ben-app-go': {
      const app = benApps().find((a) => a.id === v);
      if (!app) break;
      const val = (x) => ($(x) ? $(x).value.trim() : '');
      benGoTo(app, { title: val('lTitle'), book: val('lBook'), page: val('lPage'), text: val('lText'), lesson: val('lLesson') });
      break;
    }
  }
});
// one book chosen: «رتّبها» means nothing, its benefits go by their pages (v180)
document.addEventListener('change', (e) => {
  if (e.target.id === 'bwWhat' && $('bwGroupF')) $('bwGroupF').hidden = e.target.value.startsWith('b:');
});
