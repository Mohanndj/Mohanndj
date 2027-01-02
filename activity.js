'use strict';
// «نشاطات Claude» (v353; his request by voice, 1 Jan 2027: «أريدك أن تضع فيه صفحة في الوعي الشخصي بالنشاطات، بحيث إني
// أقدر أتابع وراك وش صار… داخل التطبيق أو الذكاء المطورين»; after the picture: «تمام… اتركه لها صفحة نشاط خاصة»).
// Three sources, each kept in one place only:
// - what Claude did in his data (the requests of «أطلِع Claude على بياناتي», and the reminders it sent him) is written
//   when it lands into S.claudeLog (synced; before v353 a passing toast was all that was left of it);
// - what the advisor applied is read from S.advisor itself (its acts), so «تراجع» here is the advisor's own;
// - a line for each version of the app, from ACT_VERSIONS below (one line added with each new version).

const ACT_MAX = 600; // the newest entries kept
const actUi = { f: 'all' };

function normalizeActLog(x) {
  x = x && typeof x === 'object' ? x : {};
  return {
    id: String(x.id || uid()),
    at: Number(x.at) || Date.now(),
    kind: x.kind === 'rem' ? 'rem' : 'data',
    say: String(x.say || '').slice(0, 400), // the short line Claude wrote with it
    why: String(x.why || '').slice(0, 200), // at whose ask («بطلبك …»), if Claude said
    tab: typeof x.tab === 'string' && /^[a-z]{2,12}$/.test(x.tab) ? x.tab : '', // the page it touched, for «افتح»
    lines: (Array.isArray(x.lines) ? x.lines : []).map((l) => String(l || '').slice(0, 300)).filter(Boolean).slice(0, 40),
  };
}
function actLog(e) {
  if (typeof S === 'undefined' || !Array.isArray(S.claudeLog)) return null;
  const x = normalizeActLog(e);
  if (S.claudeLog.some((y) => y.id === x.id)) return null;
  S.claudeLog.push(x);
  if (S.claudeLog.length > ACT_MAX) { S.claudeLog.sort((a, b) => a.at - b.at); S.claudeLog.splice(0, S.claudeLog.length - ACT_MAX); }
  return x;
}

// ---------- a request of Claude, described before it is applied (a deleted item keeps its name) ----------
const ACT_SET_NAMES = { readingGoal: 'هدف القراءة في السنة', advAbout: 'ما يعرفه مستشارك عنك', advRules: 'تعليماتك لمستشارك', advCR: 'مراجعة Claude لمسودة مستشارك', wrChat: 'رابط محادثة مراجعة كتاباتك' };
const ACT_TAB = { tasks: 'plan', kgoals: 'plan', roles: 'plan', projects: 'tasks', reminders: 'reminders', books: 'books', ideas: 'ideas', memos: 'notes', shop: 'shop', lists: 'shop', benefits: 'benefits', journal: 'journal', inspire: 'inspire', people: 'people', decisions: 'decisions', hplans: 'hifz', hifz: 'hifz', study: 'study', finTx: 'finance', finPlans: 'finance', subs: 'finance', finDebts: 'finance', finRights: 'finance', finProjects: 'finance', fines: 'finance' };
const actCollName = (c) => (c === 'tasks' ? 'المهام والأهداف' : c === 'kgoals' ? 'أهداف «خطِّط»' : c === 'projects' ? 'المشاريع' : c === 'books' ? 'الكتب' : ADV_ALL[c] ? ADV_ALL[c].replace(/ \(.*\)$/, '') : c);
const actName = (x) => `«${advItemName(x)}»`;
function actOpLine(o) {
  if (!o || typeof o !== 'object') return null;
  if (o.op === 'log') return typeof o.t === 'string' && o.t.trim() ? { line: o.t.trim(), always: true } : null;
  if (o.op === 'done') {
    const t = getTask(o.id);
    return t ? { line: `${actName(t)}: شُطبت ${o.day && o.day !== today() ? dueLabel(o.day) : 'اليوم'}`, tab: 'plan' } : null;
  }
  if (o.op === 'set') {
    const v = o.v === null ? 'مُحي' : typeof o.v === 'number' || (typeof o.v === 'string' && o.v.length <= 60) ? `«${o.v}»` : '';
    return { line: `${ACT_SET_NAMES[o.k] || 'إعداد في التطبيق'}${v ? `: ${v}` : ' تغيّر'}` };
  }
  const c = typeof o.c === 'string' ? o.c : '';
  const list = Sync.collections.includes(c) ? S[c] : null;
  if (!list) return null;
  if (o.op === 'put' && o.item && typeof o.item === 'object') {
    const had = o.item.id ? list.find((x) => x.id === o.item.id) : null;
    const was = had ? actName(had) : '', now = actName(o.item);
    return { line: `${had ? 'عدّل' : 'أضاف'} في ${actCollName(c)}: ${had && was !== now ? `${was} صار ${now}` : now}`, tab: ACT_TAB[c] || '' };
  }
  if (o.op === 'del' && o.id) {
    const x = list.find((y) => y.id === o.id);
    return x ? { line: `حذف من ${actCollName(c)}: ${actName(x)}`, tab: ACT_TAB[c] || '' } : null;
  }
  return null;
}
// the request's own time, from its id («<ms>-<hex>», ccd.py)
const actReqAt = (doc) => { const m = /\/(\d{12,14})-[0-9a-f]+$/.exec(String((doc && doc.name) || '')); return m ? Number(m[1]) : Date.now(); };

// ---------- a reminder Claude sent (the Android app hands it to ccTake), once; and those already in «التذكيرات» ----------
function actRemLine(r) {
  const when = r.due || r.time ? ` | ${r.due ? dueLabel(r.due) : 'اليوم'}${r.time ? ' ' + fmtMin(minutesOf(r.time)) : ''}` : '';
  return `«${String(r.text || '').replace(/\s+/g, ' ').trim().slice(0, 200)}»${when}`;
}
function actRem(r, at) {
  if (!r || !r.id) return null;
  return actLog({ id: `rem:${r.id}`, at: at || Number(r.created) || Date.now(), kind: 'rem', lines: [actRemLine(r)], tab: 'reminders' });
}
// (once on each device: the reminders Claude sent before v353 that are still in «التذكيرات»)
function actBackfill() {
  if (typeof S === 'undefined' || !Array.isArray(S.claudeLog)) { setTimeout(actBackfill, 1000); return; }
  try { if (localStorage.getItem('mahami-actfill')) return; localStorage.setItem('mahami-actfill', '1'); } catch { return; }
  let n = 0;
  for (const r of S.reminders) if (r.by === 'claude' && actRem(r)) n++;
  if (n) save();
}
setTimeout(actBackfill, 5000);

// ---------- the versions of the app (a line or two each; the newest first) ----------
const ACT_VERSIONS = [
  { v: 360, at: '2027-01-02T21:30:00Z', t: ['بطاقات «مراجعة الأسبوع» بأسئلة كثيرة: سؤال بعد سؤال، ثم نتيجتك وما تراجعه'] },
  { v: 359, at: '2027-01-02T20:45:00Z', t: ['المزامنة أخف على بيانات الجوال: لا فحص كل ٥ ثوانٍ في القراءة (زر «⟳ زامن» يأخذ ما في الجهاز الآخر)، ولا رفع لرقم الصفحة وحده، وسؤال خفيف قبل تنزيل الملف', 'جهاز تأخر تحديثه لا يمسح بعد اليوم ما أضافه جهاز آخر في الأقسام الجديدة'] },
  { v: 355, at: '2027-01-02T09:10:00Z', t: ['المزامنة لا تمسح بعد اليوم ما لا تعرفه نسخة قديمة في جهاز آخر (ربط كتب مشاريع القراءة، والحد الأدنى والأعلى)'] },
  { v: 354, at: '2027-01-01T23:30:00Z', t: ['«مراجعة الأسبوع» لما تدرسه في «اليوم»: درس الأسبوع لكل علم بلونه، ثم سؤال تنقلب بطاقته بالجواب'] },
  { v: 353, at: '2027-01-01T18:31:00Z', t: ['صفحة «نشاطات Claude» في «المزيد»: ما يفعله Claude والمستشار في تطبيقك، وكل إصدار جديد'] },
  { v: 352, at: '2027-01-01T16:33:00Z', t: ['التقرير يعدّ هدف الأسبوع في أسبوع فيه مهمة مطلوبة فقط', 'شطب «اقرأ من…» في «خطِّط» جلسة قراءة لكتابها في «الكتب» لا مهمة'] },
  { v: 351, at: '2027-01-01T15:39:00Z', t: ['مؤقت القارئ لا يشطب مهمة الكتاب في «خطِّط»: الشطب بيدك'] },
  { v: 350, at: '2027-01-01T14:47:00Z', t: ['أسطر التحديد في القارئ لا تلتحم ببعضها'] },
  { v: 349, at: '2027-01-01T14:10:00Z', t: ['المستشار يفكر بعمق متوسط في الحوار وعميق في المراجعة الأسبوعية، ليردّ أسرع'] },
  { v: 348, at: '2027-01-01T13:24:00Z', t: ['ردّ المستشار يظهر وهو يُكتب'] },
  { v: 347, at: '2027-01-01T13:01:00Z', t: ['مشروع القراءة ممتد سنة بعد سنة حتى تحذفه'] },
  { v: 346, at: '2027-01-01T12:50:00Z', t: ['حدّا هدف السنة يتوزعان على أشهره وأسابيعه ومهامه الباقية'] },
];

// ---------- the entries, all three, newest first ----------
function actAdvTitle(a) {
  const t = getTask(a.task);
  if (t || !a.prev || !['days', 'time', 'date', 'title', 'prio', 'done', 'del'].includes(a.type)) return a.label || advActLabel(a);
  let n = '';
  try { n = String(JSON.parse(a.prev).title || ''); } catch {}
  const l = a.label || advActLabel(a);
  return n ? l.replace(/^حذف (?:مهمة|الهدف) المهمة$/, `حذف «${n}»`).replace(/^المهمة/, `«${n}»`) : l;
}
function actEntries() {
  const out = [];
  for (const e of S.claudeLog) out.push({ src: 'claude', at: e.at, e });
  for (const c of S.advisor) for (const m of c.msgs) {
    const acts = m.acts.filter((a) => a.st === 'ok' && a.at);
    const auto = acts.filter((a) => a.auto);
    if (auto.length) out.push({ src: 'adv', at: Math.max(...auto.map((a) => a.at)), c, m, acts: auto, auto: true });
    for (const a of acts.filter((x) => !x.auto)) out.push({ src: 'adv', at: a.at, c, m, acts: [a], auto: false });
  }
  for (const v of ACT_VERSIONS) if (v.v <= APP_VERSION) out.push({ src: 'ver', at: Date.parse(v.at), v });
  return out.sort((a, b) => b.at - a.at);
}

const actDay = (at) => iso(new Date(at));
const actTime = (at) => { const d = new Date(at); return fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`); };
function actDayHead(d) {
  const r = relDate(d), h = fmtHijri(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const g = fmtDate(d, { day: 'numeric', month: 'long' });
  return `${r === 'اليوم' || r === 'أمس' ? `${r}: ` : ''}${h} (${g})`;
}
function actCard(x) {
  const foot = [], lines = [];
  let cls = '', who = 'Claude', title = '';
  if (x.src === 'claude') {
    const e = x.e;
    if (e.kind === 'rem') { title = 'أرسل لك تذكيراً'; lines.push(...e.lines); }
    else { title = e.say || 'سجّل في تطبيقك'; lines.push(...e.lines); }
    if (e.why) foot.push(`<span>${esc(e.why)}</span>`);
    if (e.tab && (LibraryViews[e.tab] || ['plan', 'tasks'].includes(e.tab))) foot.push(`<button type="button" class="ghost sm" data-tab="${e.tab}">افتح ${esc(e.tab === 'plan' ? '«خطِّط»' : e.tab === 'tasks' ? '«المشاريع والمهام»' : `«${pageName(e.tab)}»`)}</button>`);
  } else if (x.src === 'adv') {
    cls = ' adv'; who = 'المستشار';
    title = x.auto ? 'نفّذ ما طلبته منه' : x.acts[0].type === 'del' ? 'حذف بضغطتك' : 'طبّق اقتراحاً ضغطت «طبّقه» عليه';
    for (const a of x.acts) lines.push(`${actAdvTitle(a)}${a.undone ? ' (تراجعت عنه)' : ''}`);
    foot.push(`<button type="button" class="ghost sm" data-adv="open" data-v="${x.c.id}">افتح الحوار</button>`);
    for (const a of x.acts) if (advCanUndo(a)) foot.push(`<button type="button" class="ghost sm" data-adv="undo" data-v="${x.c.id}|${x.m.id}|${a.id}">تراجع${x.acts.length > 1 ? `: ${esc(actAdvTitle(a).slice(0, 24))}` : ''}</button>`);
  } else {
    cls = ' ver'; who = 'إصدار جديد';
    title = `صار التطبيق ${x.v.v}`; lines.push(...x.v.t);
  }
  return `<div class="ac${cls}"><div class="ac-h"><span class="ac-who">${who}</span><span>${actTime(x.at)}</span></div>
    <div class="ac-t">${esc(title)}</div>${lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}${foot.length ? `<div class="ac-f">${foot.join('')}</div>` : ''}</div>`;
}
// the reminders Claude sent on one day: one card (several a day would drown the rest)
function actGroup(list) {
  const out = [];
  for (const x of list) {
    const last = out[out.length - 1];
    if (x.src === 'claude' && x.e.kind === 'rem' && last && last.src === 'rems') { last.items.push(x); continue; }
    if (x.src === 'claude' && x.e.kind === 'rem') { out.push({ src: 'rems', at: x.at, items: [x] }); continue; }
    out.push(x);
  }
  return out.map((x) => {
    if (x.src !== 'rems') return actCard(x);
    if (x.items.length === 1) return actCard(x.items[0]);
    const n = x.items.length;
    return `<div class="ac"><div class="ac-h"><span class="ac-who">Claude</span><span>${actTime(x.items[n - 1].at)} إلى ${actTime(x.at)}</span></div>
      <div class="ac-t">أرسل لك ${plural(n, 'تذكيراً واحداً', 'تذكيرين', 'تذكيرات', 'تذكيراً')}</div>
      <ul>${x.items.map((i) => `<li>${actTime(i.at)}: ${esc(i.e.lines.join(' | '))}</li>`).join('')}</ul>
      <div class="ac-f"><button type="button" class="ghost sm" data-tab="reminders">افتح «${esc(pageName('reminders'))}»</button></div></div>`;
  }).join('');
}

const ACT_FILTERS = [['all', 'الكل'], ['claude', 'Claude'], ['adv', 'المستشار'], ['ver', 'إصدارات التطبيق']];
function viewActivity() {
  const all = actEntries();
  const wk = weekStartOf(today());
  const inWk = (x) => actDay(x.at) >= wk;
  const big = (n) => (n ? String(n) : 'صفر');
  const nC = all.filter((x) => x.src === 'claude' && inWk(x)).length;
  const nA = all.filter((x) => x.src === 'adv' && inWk(x)).reduce((s, x) => s + x.acts.length, 0);
  const nV = all.filter((x) => x.src === 'ver' && inWk(x)).length;
  const list = actUi.f === 'all' ? all : all.filter((x) => x.src === actUi.f);
  const days = [];
  for (const x of list) { const d = actDay(x.at); if (!days.length || days[days.length - 1][0] !== d) days.push([d, []]); days[days.length - 1][1].push(x); }
  return `${moreCrumb()}
  <section class="section">
    <div class="section-head"><h2>نشاطات Claude</h2></div>
    <p class="note-text explain">ما يفعله Claude في تطبيقك، وما ينفّذه مستشارك، وكل إصدار جديد من التطبيق. يُحفظ هنا من أول يناير ٢٠٢٧، وما فعله المستشار قبله من حواراته.</p>
    <div class="chips">${ACT_FILTERS.map(([k, n]) => `<button type="button" class="chip" data-actf="${k}" aria-pressed="${actUi.f === k}">${n}</button>`).join('')}</div>
    <div class="ac-sum"><span class="dbox"><b>${big(nC)}</b><small>هذا الأسبوع: ما فعله Claude</small></span><span class="dbox"><b>${big(nA)}</b><small>نفّذه المستشار</small></span><span class="dbox"><b>${big(nV)}</b><small>إصدارات</small></span></div>
    ${days.length ? days.map(([d, xs]) => `<div class="ac-day">${esc(actDayHead(d))}</div>${actGroup(xs)}`).join('') : emptyHTML('لا نشاط بعد', 'ما يفعله Claude أو مستشارك في تطبيقك يظهر هنا.')}
  </section>`;
}
// under its name in «المزيد»: what was done this week, or nothing
function actWeekFact() {
  const wk = weekStartOf(today());
  const n = actEntries().filter((x) => x.src !== 'ver' && actDay(x.at) >= wk).length;
  return n ? `هذا الأسبوع: ${n}` : '';
}
Object.assign(LibraryViews, { activity: viewActivity });

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-actf]');
  if (!el) return;
  actUi.f = el.dataset.actf;
  render();
});
