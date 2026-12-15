'use strict';
// «أفكار عاجلة» in «مؤلفاتي» (v179, his request: «أضع فيها أفكار عاجلة كيلا أنساها تعتمد على الشطب
// إذا انتهيت منها» then «أريدها في مساحة يمكنني أن أكتب فيها بتفصيل يعني صفحة أدخلها»): each tab
// (books, articles, posts) has a page of its own ideas, each a title and details, ticked off when done.
// Their own collection: S.wrIdeas (synced and in the backup, unlike the works themselves).
// v181 (his words: «عدل الخطأ الموجود في قلب التفصيل، وأضف خانة أستطيع من خلالها وضع اسم الكتاب، واقتصر على أفكار بدلا من
// أفكار عاجلة، واجعل ارتباطها بالكتاب يجعل تظهر في أيقونة منبثقة عائمة داخل الكتاب الذي يخصها بحيث أحرر وهي معي وعلامتها ضوء
// أصفر» and «كذلك أضف القدر على وضع نقاط»): «أفكار»; an idea of the books tab may name one of his books (`book`), and in
// that book's editor a yellow light floats, opening its ideas beside the text; the details are written right to left,
// with a button for points «• ».

// v272 (his words: «أريد أن تضع لي خيار اكتب في قلب القراءة اسمها أفكار كتابية العنوان والتفاصيل ونصوص منقطة وأجعلني أقدر
// أختار مقالة أو كتاب أو منشور واجعل الأفكار الكتابية في تبويب داخل كتاباتي كما لي القدرة على فتحها سريعا وأنا أكتب والاطلاع
// على العناوين» then «كونها مقالة أو كتاب أو منشور فهذا يبقى داخل المربع يعني أعرف ما منتهى المادة وليس بالضرورة أن ترتبط»):
// all the ideas in one tab «💡 أفكار كتابية» (in place of each tab's own page); an idea's kind is a label of where it is
// headed, chosen in the idea itself; a book may still be named. In every editor the light opens their titles.
wrUi.ideas = (() => { try { return localStorage.getItem('mahami-wrtab') === 'ideas'; } catch { return false; } })();
wrUi.ik = ''; // the tab's filter: '' all | a kind
const WRI_KIND = { book: 'كتاب', article: 'مقالة', post: 'منشور' };

function normalizeWrIdea(x) {
  return {
    id: x.id || uid(), kind: WR_KINDS[x.kind] ? x.kind : 'book', title: String(x.title || ''), text: String(x.text || ''), book: String(x.book || ''), ...(x.ben ? { ben: String(x.ben) } : {}), // (v256) a benefit's own idea
    ...(x.ben && x.own ? { own: String(x.own) } : {}), ...(Array.isArray(x.bens) && x.bens.length ? { bens: x.bens.map(String) } : {}), // (v273) his own lines in a benefit's idea; the benefits added to it
    done: /^\d{4}-\d{2}-\d{2}$/.test(x.done || '') ? x.done : '', created: x.created || Date.now(), updated: x.updated || x.created || Date.now(),
  };
}
const getWrIdea = (id) => S.wrIdeas.find((x) => x.id === id);
const wrIdeasOf = (k) => S.wrIdeas.filter((x) => !k || x.kind === k);

// the fourth tab of «مؤلفاتي»
function wrIdeasTab() {
  const left = S.wrIdeas.filter((x) => !x.done).length;
  return `<button type="button" class="wr-itab" data-action="wri-page" aria-pressed="${!!wrUi.ideas}">💡 أفكار كتابية${left ? ` (${left})` : ''}</button>`;
}
// «مقالة» or «كتاب: عنوانه» on an idea
const wrIdeaTag = (x) => { const b = wrIdeaBook(x); return `<span class="wri-kind">${WRI_KIND[x.kind]}${b ? `: ${esc(wrWorkTitle(b))}` : ''}</span>`; };
// a kind chosen with buttons (the idea's window and the reader's)
const wrIdeaKinds = (k, attr) => `<div class="seg wri-kinds" role="group" aria-label="اكتب في">${Object.entries(WRI_KIND).map(([v, t]) => `<button type="button" ${attr}="${v}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>`;

// the tab
function wrIdeasHTML() {
  const f = wrUi.ik, l = wrIdeasOf(f);
  const open = l.filter((x) => !x.done).sort((a, b) => b.created - a.created);
  const done = l.filter((x) => x.done).sort((a, b) => b.done.localeCompare(a.done) || b.updated - a.updated);
  const card = (x) => `<div class="wri-card${x.done ? ' done' : ''}">
      <button type="button" class="wri-tick" data-action="wri-tick" data-v="${x.id}" aria-pressed="${!!x.done}" aria-label="${esc(x.done ? `أعد «${x.title || 'الفكرة'}»` : `انتهيت من «${x.title || 'الفكرة'}»`)}">${x.done ? '✓' : ''}</button>
      <button type="button" class="wri-body" data-action="wri-open" data-v="${x.id}"><b>${esc(x.title || excerpt(x.text.split('\n')[0], 60) || 'فكرة بلا عنوان')} ${wrIdeaTag(x)}</b>
        ${x.text && x.title ? `<span class="wri-text">${esc(x.text)}</span>` : ''}
        <small>${esc(x.done ? `انتهيت منها: ${relDate(x.done)}` : relDate(iso(new Date(x.created))))}</small></button>
    </div>`;
  const all = S.wrIdeas.length;
  return `${moreCrumb()}
  <section class="panel">
    <div class="section-head"><h2>${esc(pageName('writing'))}</h2></div>
    ${wrTabsHTML()}
    <div class="seg wri-filter" role="group" aria-label="اعرض">${[['', 'الكل'], ...Object.entries(WRI_KIND)].map(([v, t]) => `<button type="button" data-action="wri-f" data-v="${v}" aria-pressed="${f === v}">${t}</button>`).join('')}</div>
    <button type="button" class="primary wri-new" data-action="wri-new">${icon('plus')} فكرة جديدة</button>
    ${open.length ? `<div class="wri-list">${open.map(card).join('')}</div>` : `<p class="note-text">${!all ? 'لا أفكار بعد. اضغط «فكرة جديدة» واكتبها قبل أن تنساها.' : l.length ? 'انتهيت من كل أفكارك ✓' : 'لا أفكار من هذا النوع.'}</p>`}
    ${done.length ? `<details class="shop-done"><summary>تم (${done.length}) | اضغط الدائرة لتعيد الفكرة</summary><div class="wri-list">${done.map(card).join('')}</div></details>` : ''}
    ${wrRestoreHTML()}
  </section>`;
}

// v211 (his ideas were lost: his sync key expired, then the app was reinstalled; his choice «أ: زر في التطبيق»): ideas found
// in the sync file's older versions (GitHub keeps each one) and not on this device are shown first, then added; nothing else changes
wrUi.restore = null; // null | 'busy' | [ideas found]
function wrRestoreHTML() {
  const r = wrUi.restore;
  if (Array.isArray(r)) {
    return `<div class="wri-restore"><b>${r.length ? `وجدت في سجل المزامنة ${plural(r.length, 'فكرة', 'فكرتين', 'أفكار', 'فكرة')} ليست في هذا الجهاز:` : 'لم أجد في سجل المزامنة أفكاراً ليست في هذا الجهاز.'}</b>
      ${r.length ? `<ul>${r.map((x) => `<li><label><input type="checkbox" class="wri-rs-pick" value="${esc(x.id)}" checked> ${esc(x.title || excerpt(String(x.text || '').split('\n')[0], 60) || 'فكرة بلا عنوان')}<small> | ${esc(WR_KINDS[x.kind] ? WR_KINDS[x.kind].tab : WR_KINDS.book.tab)}${x.done ? ' | تم' : ''}</small></label></li>`).join('')}</ul>` : ''}
      <div class="btn-row">${r.length ? `<button type="button" class="primary" data-action="wri-rs-add">أضف المعلَّمة إلى أفكاري</button>` : ''}<button type="button" class="ghost" data-action="wri-rs-close">${r.length ? 'لا تضفها' : 'حسناً'}</button></div></div>`;
  }
  if (typeof Sync === 'undefined' || !Sync.linked()) return '';
  return `<button type="button" class="ghost sm wri-rs" data-action="wri-rs"${r === 'busy' ? ' disabled' : ''}>${r === 'busy' ? 'أبحث في سجل المزامنة…' : '↺ ابحث عن أفكار ضاعت في سجل المزامنة'}</button>`;
}
const WR_IDEAS_FROM = Date.parse('2026-11-19'); // «أفكار» came in v179 that day: no older version has any
async function wrRestoreScan() {
  wrUi.restore = 'busy'; render();
  const have = new Set(S.wrIdeas.map((x) => x.id)), found = new Map();
  try {
    const gid = Sync.gist(), vers = [];
    for (let p = 1; p <= 10; p++) {
      const l = await Sync.api(`/gists/${gid}/commits?per_page=100&page=${p}`);
      vers.push(...l.filter((c) => Date.parse(c.committed_at) >= WR_IDEAS_FROM));
      if (l.length < 100 || Date.parse((l[l.length - 1] || {}).committed_at) < WR_IDEAS_FROM) break;
    }
    let i = 0;
    for (const c of vers) { // newest first: an idea's latest version is the one kept
      i++;
      const b = document.querySelector('.wri-rs');
      if (b) b.textContent = `أبحث في سجل المزامنة: النسخة ${i} من ${vers.length}…`;
      const g = await Sync.api(`/gists/${gid}/${c.version}`);
      const f = g.files && g.files[Sync.file];
      if (!f) continue;
      let text = f.content;
      if (f.truncated) {
        try { const res = await fetch(f.raw_url, { cache: 'no-store' }); text = res.ok ? await res.text() : ''; } catch { continue; } // (one version unread: the others still are)
      }
      let d;
      try { d = JSON.parse(text); } catch { continue; }
      for (const x of (d && d.wrIdeas) || []) if (x && x.id && !have.has(x.id) && !found.has(x.id)) found.set(x.id, x);
    }
    wrUi.restore = [...found.values()].map(normalizeWrIdea);
  } catch (err) {
    wrUi.restore = null;
    toast(err.message === 'auth' ? 'رمز GitHub لم يعد صالحاً. أعد الربط من الإعدادات.' : err.message === 'offline' || !navigator.onLine ? 'لا يوجد اتصال بالإنترنت.' : 'تعذّر الوصول إلى سجل المزامنة. حاول بعد قليل.');
  }
  render();
}

// one idea, to write in detail
function openWrIdea(id) {
  const x = id ? getWrIdea(id) : normalizeWrIdea({ kind: wrUi.ik || 'book' });
  if (!x) return;
  ldraft = { kind: 'wridea', id: x.id, isNew: !id, wk: x.kind };
  $('libForm').innerHTML = `${sheetHead(id ? 'فكرة كتابية' : 'فكرة كتابية جديدة')}
    <div class="field"><span>اكتب في</span>${wrIdeaKinds(x.kind, 'data-wri-k')}</div>
    <label class="field"><span>العنوان</span><input type="text" id="wriTitle" value="${esc(x.title)}" autocomplete="off" placeholder="الفكرة في سطر" dir="rtl"></label>
    <label class="field" id="wriBookF"><span>اربطها بعمل قائم في «مؤلفاتي» (اختياري)</span><select id="wriBook">${wrWorkOpts(wrUi.list, x.kind, x.book)}</select></label>
    <div class="field"><span class="row-between"><span>التفاصيل</span><button type="button" class="ghost sm" data-action="wri-dot" data-v="wriText" aria-label="نقطة جديدة">• نقطة</button></span><textarea id="wriText" rows="14" dir="rtl" placeholder="اكتب ما تشاء…">${esc(x.text)}</textarea></div>
    <div class="sheet-actions"><button type="submit" class="primary">حفظ</button>${id ? `<button type="button" class="ghost" data-action="wri-done">${x.done ? '↩ أعدها' : '✓ انتهيت منها'}</button><button type="button" class="danger" data-action="wri-del">حذف</button>` : ''}</div>`;
  showLib();
  $('libForm').scrollTop = 0;
  if (!id) setTimeout(() => { if ($('wriTitle') && lsheet().open) $('wriTitle').focus(); }, 50);
  wrWorks((l) => { const sel = $('wriBook'); if (sel && ldraft && ldraft.kind === 'wridea' && ldraft.id === x.id) sel.innerHTML = wrWorkOpts(l, ldraft.wk, sel.value || (ldraft.wk === x.kind ? x.book : '')); });
}
function wrIdeaKeep() { // what is in the window, into the idea (false: nothing written)
  const title = $('wriTitle').value.trim(), text = $('wriText').value.replace(/\n[ \t]*•[ \t]*$/, '').trim();
  if (!title && !text) return false;
  const old = getWrIdea(ldraft.id), kind = ldraft.wk;
  const x = normalizeWrIdea({ ...(old || {}), id: ldraft.id, kind, title, text, book: $('wriBook') ? $('wriBook').value : '', updated: Date.now() });
  if (old) Object.assign(old, x); else S.wrIdeas.push(x);
  return old || x;
}
function saveWrIdea() {
  if (!wrIdeaKeep()) { toast('اكتب عنواناً أو تفاصيل.'); return false; }
  save();
  return true;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action^="wri-"]');
  if (!el) return;
  const a = el.dataset.action, v = el.dataset.v;
  if (a === 'wri-page') { wrUi.ideas = true; try { localStorage.setItem('mahami-wrtab', 'ideas'); } catch {} render(); return; }
  if (a === 'wri-f') { wrUi.ik = WRI_KIND[v] ? v : ''; render(); return; }
  if (a === 'wri-pf') { wrUi.pk = WRI_KIND[v] ? v : ''; wrUi.popOpen = ''; wrIdeasPop(true); return; }
  if (a === 'wri-pt') { wrUi.popOpen = wrUi.popOpen === v ? '' : v; wrIdeasPop(true); return; }
  if (a === 'wri-put') { wrIdeaPut(v); return; }
  if (a === 'wri-pnew') { const w = wrState && wrState.book; wrUi.popNew = { k: wrUi.pk || (w ? w.kind : 'book'), link: true }; wrIdeasPop(true); setTimeout(() => { const t = $('wriPTitle'); if (t) t.focus(); }, 30); return; }
  if (a === 'wri-pcancel') { wrUi.popNew = null; wrIdeasPop(true); return; }
  if (a === 'wri-psave') {
    const f = wrUi.popNew, w = wrState && wrState.book;
    const title = $('wriPTitle').value.trim(), text = $('wriPText').value.replace(/\n[ \t]*•[ \t]*$/, '').trim();
    if (!f || (!title && !text)) { toast('اكتب عنواناً أو تفاصيل.'); return; }
    const link = $('wriPLink') && $('wriPLink').checked && w && w.kind === f.k;
    S.wrIdeas.push(normalizeWrIdea({ kind: f.k, title, text, book: link ? w.id : '' }));
    wrUi.popNew = null; wrUi.pk = f.k; wrUi.popOpen = '';
    save(); wrIdeaLight(); wrIdeasPop(true);
    toast('حُفظت الفكرة ✓');
    return;
  }
  if (a === 'wri-back') { wrUi.ideas = false; wrUi.restore = null; render(); return; }
  if (a === 'wri-rs') { if (wrUi.restore !== 'busy') wrRestoreScan(); return; }
  if (a === 'wri-rs-close') { wrUi.restore = null; render(); return; }
  if (a === 'wri-rs-add') {
    const r = Array.isArray(wrUi.restore) ? wrUi.restore : [];
    const have = new Set(S.wrIdeas.map((x) => x.id));
    const pick = new Set([...document.querySelectorAll('.wri-rs-pick:checked')].map((c) => c.value)); // (one he deleted on purpose: untick it)
    const add = r.filter((x) => pick.has(x.id) && !have.has(x.id));
    S.wrIdeas.push(...add);
    wrUi.restore = null; save(); render();
    toast(add.length ? `أُعيدت ${plural(add.length, 'فكرة', 'فكرتان', 'أفكار', 'فكرة')} إلى أفكارك ✓` : 'لم تُضف شيئاً');
    return;
  }
  if (a === 'wri-new') { openWrIdea(null); return; }
  if (a === 'wri-open') { openWrIdea(v); return; }
  if (a === 'wri-tick') {
    const x = getWrIdea(v);
    if (!x) return;
    x.done = x.done ? '' : today(); x.updated = Date.now();
    if (x.done) haptic();
    save(); render();
    return;
  }
  if (a === 'wri-done') { // what is written is kept, then ticked or brought back
    const x = wrIdeaKeep();
    if (!x) { toast('اكتب عنواناً أو تفاصيل.'); return; }
    x.done = x.done ? '' : today(); x.updated = Date.now();
    save(); closeLib(); render();
    toast(x.done ? 'انتهيت منها ✓' : 'أُعيدت إلى أفكارك');
    return;
  }
  if (a === 'wri-dot') { wrIdeaDot(v); return; }
  if (a === 'wri-light') { wrIdeasPop(!$('wrIdeasPop') || $('wrIdeasPop').hidden); return; }
  if (a === 'wri-ltick') {
    const x = getWrIdea(v);
    if (!x) return;
    x.done = today(); x.updated = Date.now();
    haptic(); save();
    wrIdeaLight();
    toast('انتهيت منها ✓');
    return;
  }
  if (a === 'wri-del') {
    if (!selArmed(el)) return;
    S.wrIdeas = S.wrIdeas.filter((x) => x.id !== ldraft.id);
    save(); closeLib(); render(); toast('حُذفت');
  }
});

// the work it names (v273: a book, an article or a post, of its own kind)
const wrIdeaBook = (x) => (x.book && wrUi.list ? wrUi.list.find((b) => b.id === x.book && b.kind === x.kind) : null);

// «• نقطة»: a point at the start of the line (a new line first, when the line has text); the idea's window and the reader's (v272)
const WRI_DOTS = ['wriText', 'wriPText', 'lIX', 'lIA', 'rdIX', 'rdIA'];
function wrIdeaDot(id) {
  const t = $(WRI_DOTS.includes(id) ? id : 'wriText');
  if (!t) return;
  const v = t.value, at = t.selectionStart ?? v.length, start = v.lastIndexOf('\n', at - 1) + 1;
  const line = v.slice(start, at);
  t.focus();
  if (/^\s*•\s*$/.test(line)) return; // (a point already, waiting for its words)
  if (line.trim()) t.setRangeText('\n• ', at, at, 'end');
  else t.setRangeText('• ', start, at, 'end');
}
// Enter after a point: the next line starts with a point; Enter on an empty point ends the points
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !WRI_DOTS.includes(e.target.id) || e.shiftKey) return;
  const t = e.target, v = t.value, at = t.selectionStart;
  if (at !== t.selectionEnd) return;
  const start = v.lastIndexOf('\n', at - 1) + 1, line = v.slice(start, at);
  if (!/^\s*•/.test(line)) return;
  e.preventDefault();
  if (/^\s*•\s*$/.test(line)) t.setRangeText('', start, at, 'end');
  else t.setRangeText('\n• ', at, at, 'end');
});
// on a phone the keyboard may not send «Enter» as a key: the new line is read after it is written
document.addEventListener('input', (e) => {
  if (!WRI_DOTS.includes(e.target.id) || e.inputType !== 'insertLineBreak' && !(e.inputType === 'insertText' && e.data === null)) return;
  const t = e.target, v = t.value, at = t.selectionStart;
  if (v[at - 1] !== '\n') return;
  const prev = v.lastIndexOf('\n', at - 2) + 1, line = v.slice(prev, at - 1);
  if (!/^\s*•/.test(line)) return;
  if (/^\s*•\s*$/.test(line)) t.setRangeText('', prev, at, 'end');
  else t.setRangeText('• ', at, at, 'end');
});
// the kind buttons in the light's window (v280)
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-wri-pk]');
  if (!el || !wrUi.popNew || !WRI_KIND[el.dataset.wriPk]) return;
  wrUi.popNew.k = el.dataset.wriPk;
  wrIdeasPop(true);
});
// the kind buttons in the idea's window: the works of that kind to link (v273; was the book field only for «كتاب»)
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-wri-k]');
  if (!el || !ldraft || ldraft.kind !== 'wridea') return;
  ldraft.wk = el.dataset.wriK;
  el.parentNode.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
  const sel = $('wriBook'); if (sel) sel.innerHTML = wrWorkOpts(wrUi.list, ldraft.wk, '');
});

// the yellow light in every editor (v272; was a book's own ideas, v181): it opens the titles of the ideas not done, of this
// work's kind first (a book's own ideas at the top), a title opens its details, and «انقلها إلى النص» puts them where he writes
wrUi.pk = null; wrUi.popOpen = '';
const wrOpenIdeas = (k) => S.wrIdeas.filter((x) => !x.done && (!k || x.kind === k)).sort((a, b) => b.created - a.created);
function wrIdeaLight() {
  const d = $('wrEditor');
  if (!d) return;
  if (!$('wrIdeasBtn')) d.insertAdjacentHTML('beforeend', `<button type="button" class="wr-light" id="wrIdeasBtn" data-action="wri-light" aria-label="أفكار كتابية" hidden>💡<span id="wrIdeasN"></span></button><div class="wr-ideas" id="wrIdeasPop" hidden></div>`);
  const all = S.wrIdeas.filter((x) => !x.done).length, k = wrState && wrState.book ? wrState.book.kind : '';
  const n = k ? wrOpenIdeas(k).length : all;
  wrLightDrag($('wrIdeasBtn'));
  $('wrIdeasBtn').hidden = !all;
  $('wrIdeasN').textContent = n ? digitsOut(String(n)) : '';
  if (!all) { $('wrIdeasPop').hidden = true; return; }
  if (!$('wrIdeasPop').hidden) wrIdeasPop(true);
}
// (v274, his words «اجعل لي القدرة بنقل أيقونة الأفكار واجعلها أصغر قليلًا»): a finger moves the light anywhere, and it
// stays there on this device (mahami-wrlight: its middle, as a share of the screen); a tap still opens the ideas
function wrLightAt(el, x, y) {
  const h = el.offsetWidth / 2 || 19;
  x = Math.min(Math.max(x, h + 8), innerWidth - h - 8);
  y = Math.min(Math.max(y, h + 8), innerHeight - h - 8);
  el.style.left = (x - h) + 'px'; el.style.top = (y - h) + 'px'; el.style.right = 'auto';
}
function wrLightDrag(el) {
  if (!el || el.dataset.wired) return;
  el.dataset.wired = '1';
  let at = null;
  try { at = JSON.parse(localStorage.getItem('mahami-wrlight') || 'null'); } catch {}
  if (Array.isArray(at) && at.length === 2 && at.every((v) => v >= 0 && v <= 1)) requestAnimationFrame(() => wrLightAt(el, at[0] * innerWidth, at[1] * innerHeight));
  el.addEventListener('pointerdown', (e) => {
    try { el.setPointerCapture(e.pointerId); } catch {}
    const r = el.getBoundingClientRect();
    el.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2), moved: false };
  });
  el.addEventListener('pointermove', (e) => {
    const d = el.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
    d.moved = true; e.preventDefault();
    wrLightAt(el, e.clientX - d.dx, e.clientY - d.dy);
  });
  const up = (e) => {
    const d = el.drag;
    if (!d || d.id !== e.pointerId) return;
    el.drag = null;
    if (!d.moved) return;
    el.swallow = Date.now();
    const r = el.getBoundingClientRect();
    try { localStorage.setItem('mahami-wrlight', JSON.stringify([(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight].map((v) => Math.round(v * 1000) / 1000))); } catch {}
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  // a drag is not a tap: the click after it does not open the ideas
  el.addEventListener('click', (e) => { if (el.swallow && Date.now() - el.swallow < 600) { el.swallow = 0; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  addEventListener('resize', () => { if (el.style.left) { const r = el.getBoundingClientRect(); wrLightAt(el, r.left + r.width / 2, r.top + r.height / 2); } });
}
function wrIdeasPop(open) {
  const pop = $('wrIdeasPop');
  if (!pop) return;
  if (!open) { pop.hidden = true; return; }
  const w = wrState && wrState.book;
  if (wrUi.pk === null || pop.hidden) { wrUi.pk = w ? w.kind : ''; if (pop.hidden) { wrUi.popOpen = ''; wrUi.popNew = null; } }
  if (wrUi.popNew && $('wriPTitle')) Object.assign(wrUi.popNew, { t: $('wriPTitle').value, x: $('wriPText').value, link: $('wriPLink') ? $('wriPLink').checked : wrUi.popNew.link }); // (kept when the window is drawn again)
  const mine = (x) => !!(w && x.book === w.id && x.kind === w.kind);
  const l = wrOpenIdeas(wrUi.pk).sort((a, b) => mine(b) - mine(a));
  const row = (x) => {
    const on = wrUi.popOpen === x.id;
    return `<div class="wri-card wri-pcard"><button type="button" class="wri-tick" data-action="wri-ltick" data-v="${x.id}" aria-label="${esc(`انتهيت من «${x.title || 'الفكرة'}»`)}"></button>
      <div class="wri-body"><button type="button" class="wri-ptitle" data-action="wri-pt" data-v="${x.id}" aria-expanded="${on}"><b>${esc(x.title || excerpt(x.text.split('\n')[0], 60) || 'فكرة بلا عنوان')}</b> ${mine(x) ? `<span class="wri-kind">${WRI_FOR[w.kind]}</span>` : wrUi.pk ? '' : wrIdeaTag(x)} <span aria-hidden="true">${on ? '▴' : '▾'}</span></button>
      ${on ? `${x.text ? `<span class="wr-ideas-text">${esc(x.text)}</span>` : ''}<button type="button" class="ghost sm wri-put" data-action="wri-put" data-v="${x.id}">↧ انقلها إلى النص</button>` : ''}</div></div>`;
  };
  pop.innerHTML = `<div class="wr-ideas-head"><b>${wrUi.popNew ? '💡 فكرة كتابية جديدة' : '💡 أفكار كتابية'}</b><button type="button" class="icon-btn" data-action="wri-light" aria-label="إغلاق">✕</button></div>
    ${wrUi.popNew ? wrIdeaPopForm(w) : `<div class="seg wri-filter wri-pfilter" role="group" aria-label="اعرض">${[['', 'الكل'], ...Object.entries(WRI_KIND)].map(([v, t]) => `<button type="button" data-action="wri-pf" data-v="${v}" aria-pressed="${wrUi.pk === v}">${t}</button>`).join('')}</div>
    ${wrIdeaPopForm(w)}
    <div class="wr-ideas-list">${l.length ? l.map(row).join('') : '<p class="note-text">لا أفكار من هذا النوع.</p>'}</div>`}`;
  pop.hidden = false;
}
// (v280, his words «في الأفكار الكتابية هنا أضف القدرة على الإدخال من النافذة»): a new idea written in the light's window,
// the editor still open: its kind, title and details (with points), and, if he wants, linked to the work he is writing
wrUi.popNew = null; // null | { k, link }
function wrIdeaPopForm(w) {
  const f = wrUi.popNew;
  if (!f) return '<button type="button" class="ghost sm wri-pnew" data-action="wri-pnew">＋ فكرة جديدة</button>';
  return `<div class="wri-pform">
    <div class="field"><span>اكتب في</span>${wrIdeaKinds(f.k, 'data-wri-pk')}</div>
    <input type="text" id="wriPTitle" value="${esc(f.t || '')}" autocomplete="off" placeholder="العنوان: الفكرة في سطر" dir="rtl" aria-label="العنوان">
    <div class="row-between"><span class="muted">التفاصيل</span><button type="button" class="ghost sm" data-action="wri-dot" data-v="wriPText" aria-label="نقطة جديدة">• نقطة</button></div>
    <textarea id="wriPText" rows="3" dir="rtl" placeholder="اكتب ما تشاء…" aria-label="التفاصيل">${esc(f.x || '')}</textarea>
    ${w && w.kind === f.k ? `<label class="check-row"><input type="checkbox" id="wriPLink"${f.link ? ' checked' : ''}> اربطها بـ«${esc(wrWorkTitle(w))}»</label>` : ''}
    <div class="btn-row"><button type="button" class="primary sm" data-action="wri-psave">احفظ الفكرة</button><button type="button" class="ghost sm" data-action="wri-pcancel">إلغاء</button></div>
  </div>`;
}
// «انقلها إلى النص»: the idea's title and details after the line he is on (his points as a list), in the text not a footnote
function wrIdeaPut(id) {
  const x = getWrIdea(id), body = $('wrBody');
  if (!x || !body || !wrState) return;
  const r = wrState.range;
  let top = r && body.contains(r.startContainer) ? r.startContainer : null;
  while (top && top.parentNode !== body) top = top.parentNode;
  const nodes = [], lines = x.text.split('\n').map((t) => t.trim()).filter((t) => t && !/^•\s*$/.test(t));
  if (x.title) { const p = document.createElement('p'); p.textContent = x.title; nodes.push(p); }
  let ul = null;
  for (const t of lines) {
    if (/^•/.test(t)) { if (!ul) { ul = document.createElement('ul'); nodes.push(ul); } const li = document.createElement('li'); li.textContent = t.replace(/^•\s*/, ''); ul.append(li); }
    else { ul = null; const p = document.createElement('p'); p.textContent = t; nodes.push(p); }
  }
  if (!nodes.length) return;
  wrState.noteEd = null;
  if (top && top.nodeType === 1 && top.nodeName === 'P' && !top.textContent.trim() && !top.querySelector('img, sup.fn, table, hr')) top.replaceWith(...nodes);
  else if (top) top.after(...nodes);
  else body.append(...nodes);
  const last = nodes[nodes.length - 1], end = last.lastChild || last;
  const sel = getSelection(), rr = document.createRange(); rr.selectNodeContents(end); rr.collapse(false);
  sel.removeAllRanges(); sel.addRange(rr); wrState.range = rr.cloneRange();
  wrDirty();
  $('wrIdeasPop').hidden = true;
  nodes[0].scrollIntoView({ block: 'center' });
  toast('نُقلت الفكرة إلى النص ✓');
}
// back (and Escape) closes the ideas before the editor
function wrIdeasClose() { const p = $('wrIdeasPop'); if (p && !p.hidden) { p.hidden = true; return true; } return false; }

// ---------- v273 (his words: «فكرة في كتاب من مؤلفاتي لا يظهر شيئا / وأريدك أن تضيف ضمن الفائدة ما هو موجود في فكرة كتابية
// لأن بعضها قد ترتبط باقتباس معين، كما أريدك أن تجعل فيهما سجل للسابق أختار منه وأضيف فيه» then «لا تحصر الربط بالكتب، بل
// اجعله متاحا لعناوين المقالات والمنشورات», his choice «أ: نعم، نفذه وانشره» after the picture): one form, in the benefit and in
// the reader: a new idea (kind, title, points, and a work of that kind if he names one), or one of his ideas before, picked
// from the list (kind filter, search in the titles), what he writes added at the end of its details.
const WRI_NONE = { book: 'لا كتاب بعينه', article: 'لا مقالة بعينها', post: 'لا منشور بعينه' };
const WRI_FOR = { book: 'لهذا الكتاب', article: 'لهذه المقالة', post: 'لهذا المنشور' };
const wrIdeaTitle = (x) => x.title || excerpt(x.text.split('\n')[0], 60) || 'فكرة بلا عنوان';
const wrWorkTitle = (w) => w.title || excerpt(String(w.text || '').replace(/<[^>]+>/g, ' '), 40) || WR_KINDS[w.kind].none;
// his works: this device's list at once, then again when the cloud has brought back what this device lacked (the books
// written on another device came only on opening «مؤلفاتي» here: the empty list he saw)
async function wrWorks(then) {
  let l = [];
  try { l = await lbSumBooks(); } catch {}
  then(l || []);
  if (typeof WrCloud === 'undefined') return;
  const n = (wrUi.list || []).length;
  try { await WrCloud.pull(); } catch {}
  if (wrUi.list && wrUi.list.length !== n) then(wrUi.list);
}
function wrWorkOpts(list, kind, cur) {
  const l = (list || []).filter((w) => w.kind === kind);
  return `<option value="">${WRI_NONE[kind]}</option>${l.map((w) => `<option value="${esc(w.id)}"${w.id === cur ? ' selected' : ''}>${esc(wrWorkTitle(w))}</option>`).join('')}${cur && !l.some((w) => w.id === cur) ? `<option value="${esc(cur)}" selected>${WRI_KIND[kind]} ليس في هذا الجهاز بعد</option>` : ''}`;
}
// o: { modes: [['no','لا'], ['new','فكرة جديدة'], ['old','أضفها إلى فكرة سابقة']], mode, kind, title, text, work, tPh, xPh, aPh }
function wriFormHTML(p, o) {
  const seg = (attr, list, on) => `<div class="seg wri-kinds" role="group">${list.map(([v, t]) => `<button type="button" data-wf="${attr}" data-v="${v}" aria-pressed="${on === v}">${t}</button>`).join('')}</div>`;
  return `<div class="wri-form" id="${p}W" data-p="${p}" data-mode="${o.mode}" data-k="${o.kind}" data-fk="" data-pick="" data-work="${esc(o.work || '')}">
    ${o.modes.length > 1 ? seg('mode', o.modes, o.mode) : ''}
    <div class="wri-new"${o.mode === 'new' ? '' : ' hidden'}>
      <div class="field"><span>اكتب في</span>${seg('k', Object.entries(WRI_KIND), o.kind)}</div>
      <label class="field"><span>عنوان الفكرة</span><input type="text" id="${p}T" value="${esc(o.title || '')}" autocomplete="off" placeholder="${esc(o.tPh || 'الفكرة في سطر')}" dir="rtl"></label>
      <div class="field"><span class="row-between"><span>التفاصيل (اختياري)</span><button type="button" class="ghost sm" data-action="wri-dot" data-v="${p}X" aria-label="نقطة جديدة">• نقطة</button></span><textarea id="${p}X" rows="4" dir="rtl" placeholder="${esc(o.xPh || 'اكتب ما تشاء…')}">${esc(o.text || '')}</textarea></div>
      <label class="field"><span>اربطها بعمل قائم في «مؤلفاتي» (اختياري)</span><select id="${p}B">${wrWorkOpts(wrUi.list, o.kind, o.work)}</select></label>
    </div>
    <div class="wri-old"${o.mode === 'old' ? '' : ' hidden'}>
      <div class="field"><span>أفكارك السابقة</span>${seg('fk', [['', 'الكل'], ...Object.entries(WRI_KIND)], '')}
        <input type="search" id="${p}Q" class="wri-q" placeholder="🔍 ابحث في العناوين" autocomplete="off" dir="rtl">
        <div class="wri-plist" id="${p}L"></div></div>
      <div class="field"><span class="row-between"><span>ما تضيفه إليها (اختياري)</span><button type="button" class="ghost sm" data-action="wri-dot" data-v="${p}A" aria-label="نقطة جديدة">• نقطة</button></span><textarea id="${p}A" rows="3" dir="rtl" placeholder="${esc(o.aPh || 'تعليقك…')}"></textarea></div>
    </div>
  </div>`;
}
// the list of his ideas before: not done first, newest first
function wriPickList(p) {
  const W = $(`${p}W`), L = $(`${p}L`);
  if (!W || !L) return;
  const fk = W.dataset.fk, q = benKey($(`${p}Q`) ? $(`${p}Q`).value : ''), pick = W.dataset.pick;
  const l = S.wrIdeas.filter((x) => (!fk || x.kind === fk) && (!q || benKey(wrIdeaTitle(x)).includes(q)))
    .sort((a, b) => !!a.done - !!b.done || b.updated - a.updated);
  L.innerHTML = l.length ? l.map((x) => {
    const pts = x.text.split('\n').filter((t) => /^\s*•\s*\S/.test(t)).length;
    return `<button type="button" class="wri-pick" data-wf="pick" data-v="${x.id}" aria-pressed="${x.id === pick}">${x.id === pick ? '✓ ' : ''}<b>${esc(wrIdeaTitle(x))}</b> ${wrIdeaTag(x)}${x.done ? ' <span class="wri-kind">تم</span>' : ''}<small>${pts ? `${plural(pts, 'نقطة', 'نقطتان', 'نقاط', 'نقطة')} | ` : ''}${esc(relDate(iso(new Date(x.updated))))}</small></button>`;
  }).join('') : `<p class="note-text">${S.wrIdeas.length ? 'لا فكرة بهذا.' : 'لا أفكار سابقة بعد.'}</p>`;
}
function wriWorksFill(p, list) {
  const W = $(`${p}W`), sel = $(`${p}B`);
  if (!W || !sel) return;
  const cur = sel.value || W.dataset.work;
  sel.innerHTML = wrWorkOpts(list || wrUi.list, W.dataset.k, cur);
}
// after the form is in the page: the list, and his works (from the cloud too)
function wriFormReady(p) {
  wriPickList(p);
  wrWorks((l) => wriWorksFill(p, l));
}
function wriRead(p) {
  const W = $(`${p}W`);
  if (!W) return null;
  const v = (id) => ($(id) ? $(id).value : '');
  const clean = (t) => t.replace(/\n[ \t]*•[ \t]*$/, '').trim();
  return { mode: W.dataset.mode, kind: WRI_KIND[W.dataset.k] ? W.dataset.k : 'book', title: v(`${p}T`).trim(), text: clean(v(`${p}X`)), work: v(`${p}B`), pick: W.dataset.pick, add: clean(v(`${p}A`)) };
}
// what he adds to an idea before: at the end of its details, after an empty line
function wrIdeaAppend(x, block) {
  if (!x || !block) return;
  x.text = x.text ? `${x.text.replace(/\s+$/, '')}\n\n${block}` : block;
  x.updated = Date.now();
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-wf]');
  if (!el) return;
  const W = el.closest('.wri-form');
  if (!W) return;
  const p = W.dataset.p, a = el.dataset.wf, v = el.dataset.v;
  if (a === 'pick') { W.dataset.pick = W.dataset.pick === v ? '' : v; wriPickList(p); return; }
  el.parentNode.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
  if (a === 'mode') {
    W.dataset.mode = v;
    W.querySelector('.wri-new').hidden = v !== 'new';
    W.querySelector('.wri-old').hidden = v !== 'old';
    if (v === 'old') wriPickList(p);
  }
  if (a === 'k') { const sel = $(`${p}B`); if (sel && sel.value) W.dataset.work = ''; W.dataset.k = v; if (sel) sel.innerHTML = wrWorkOpts(wrUi.list, v, ''); }
  if (a === 'fk') { W.dataset.fk = v; wriPickList(p); }
});
document.addEventListener('input', (e) => { if (e.target.classList && e.target.classList.contains('wri-q')) { const W = e.target.closest('.wri-form'); if (W) wriPickList(W.dataset.p); } });
