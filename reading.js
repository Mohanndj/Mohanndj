'use strict';
// Reading, organised:
// 1) A book being read can have reading days in the week and pages per session (the plan). Ticking a
//    session asks how far you really read, and only that moves the book's page; finished, its reading stops.
// 2) Books (to read or read) can have a topic. Turning a topic on makes it a reading project
//    («مشروع قرائي: الموضوع», project.topic) whose tasks are its books, done when the book is read.
// A book shows in ONE place only: in its project's task if its topic is a project (the task then
// carries the reading days: it is due on the next reading day, and ticking it there is today's
// session), otherwise as a recurring goal on «اليوم» (task.bookId ties them).

const bookTopics = () => [...new Set(S.books.map((b) => b.topic).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
const topicProject = (topic) => S.projects.find((p) => p.topic === topic);
const activeBookGoal = (b) => S.tasks.find((t) => t.bookId === b.id && isRepeat(t) && !t.repeat.until);
// read today from any of the book's tasks (its goal or its project task)
const readToday = (b) => S.tasks.some((x) => x.bookId === b.id && x.completions && x.completions[today()]);
const pagesWord = (n) => plural(n, 'صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة');
const scheduled = (b) => b.status === 'reading' && b.rdays.length > 0 && b.rpages > 0;
const inReadingProject = (b) => !!(b.topic && topicProject(b.topic));
// the next reading day from today (today itself if its session is not done yet)
function nextReadingDay(b, t) {
  // a session moved to another day («للغد») is due that day, until it is read or the day has passed
  if (t && t.readOn && t.readOn >= today() && !t.completions[t.readOn]) return t.readOn;
  for (let i = 0; i < 8; i++) { const d = addDays(today(), i); if (b.rdays.includes(parse(d).getDay()) && !(t && t.completions[d]) && !(i === 0 && readToday(b))) return d; }
  return '';
}
const scheduleLine = (b) => (b.rdays.length && b.rpages ? `${pagesWord(b.rpages)} | ${WEEK_ORDER.filter((d) => b.rdays.includes(d)).map((d) => AR_DAYS[d]).join('، ')}` : '');

// A book in «خطِّط» (v140, the owner: «الكتب كلها تدخل ضمن الأدوار ويجري عليها التسلسل فتظهر في الخطة، وتكون أيامها
// انعكاسا للتسلسل»): a book is a year goal of a role's vision (b.ygoal, one goal each, as a science is). Its reading tasks
// are the tasks of its days the owner writes in that goal's line, ticked by hand as any (v141, as a science's): the app
// makes no reading goal of its own for it, and its reading days are those tasks' days
const bookGoal = (b) => { const g = b && kgOf(b.ygoal); return g && g.level === 'year' ? g : null; };
const bookOfGoal = (yg) => (yg ? S.books.find((b) => bookGoal(b) && khLineOf(bookGoal(b)).includes(yg)) || null : null);
const bookNeedLink = (b) => b.status === 'reading' && !bookMG(b) && (!bookGoal(b) || !kgOf(bookGoal(b).parent));
// the recurring tasks of its goal's days, as the owner wrote them in its line
// (v337) a reading project, his idea («مشروع هو الهدف السنة… والكتب التي تقرأ تضاف إلى مشروعها… إذا أتمت… يدخل داخل صفحة
// مطوية»): a year goal with books, each book a month goal under it (g.bk = the book, the open one first), its days' tasks
// under its weeks; the book is then in «خطِّط» as a linked one is, and its month goal is achieved when it is finished
const bookMG = (b) => (b ? S.kgoals.filter((g) => g.level === 'month' && g.bk === b.id && kgOf(g.parent)).sort((x, y) => (y.status === 'open') - (x.status === 'open') || (String([...y.months].sort().pop() || '') > String([...x.months].sort().pop() || '') ? 1 : -1))[0] || null : null); // (v347: the open one, then its latest year's)
const bookMGTasks = (mg) => { const ws = new Set(kgKids(mg, 'week').map((w) => w.id)); return S.tasks.filter((t) => ws.has(t.kgoal) && isRepeat(t) && !t.bookId && !t.sciId); };
const bookPlanTasks = (b) => (bookGoal(b) ? khGoalTasks(bookGoal(b)).filter((x) => isRepeat(x) && !x.sciId && !x.bookId) : bookMG(b) ? bookMGTasks(bookMG(b)) : []);
// «قراءة «الواسطية»», «اقرأ الواسطية», «الواسطية»: the same name, without its vowels, quotes, «ال» or a leading «اقرأ»
const bookBare = (v) => String(v || '').replace(/[ً-ْـ«»"']/g, ' ').trim().replace(/^(اقرأ|اقرا|قراءة|قراءه)\s+(كتاب\s+)?/, '').split(/\s+/).filter(Boolean).map((w) => w.replace(/^ال/, '')).join(' ');
// (v151) a reading project's book task goes by its book's reading days (set in its card in «خطِّط»), linked to a year goal
// or not; with none it has no date
const bookSessions = (b) => b.status === 'reading' && b.rdays.length > 0;
const bookTitleOf = (b) => (b.rpages ? `اقرأ ${pagesWord(b.rpages)} من «${b.title}»` : `اقرأ «${b.title}»`);

let readingChanged = false;
// a goal read today stays until the end of today (still shown ticked, and its session counted)
function endGoal(g) {
  if (Object.keys(g.completions).length) g.repeat.until = g.completions[today()] ? today() : addDays(today(), -1);
  else S.tasks = S.tasks.filter((t) => t !== g);
  readingChanged = true;
}
function syncBookGoal(b) {
  let g = activeBookGoal(b);
  // in «خطِّط» (v141): no reading goal of the app's own (one it held is ended, its sessions kept, and out of the plan), and
  // its reading days those of its tasks there (a goal of «any days» has none fixed)
  if (bookGoal(b)) {
    if (g) { endGoal(g); g.kgoal = ''; }
    bookChainDone(b);
    if (inReadingProject(b)) return; // (v151: its days are its task's, set in its card in «خطِّط»)
    if (bookChain(b) === 'wait') return; // (v325) its chain down to its days, made once, from the days it had (its steps open: its days stay)
    const days = [...new Set(bookPlanTasks(b).filter((t) => !t.repeat.per).flatMap((t) => t.repeat.days))].sort();
    if (days.join() !== [...b.rdays].sort().join()) { b.rdays = days; readingChanged = true; }
    return;
  }
  const mg = bookMG(b);
  if (mg) { // (v337) a book of a reading project: as a linked one, its days its tasks' days
    if (g) { endGoal(g); g.kgoal = ''; }
    bookMGDone(b, mg);
    if (inReadingProject(b)) return;
    const days = [...new Set(bookMGTasks(mg).filter((t) => !t.repeat.per).flatMap((t) => t.repeat.days))].sort();
    if (days.join() !== [...b.rdays].sort().join()) { b.rdays = days; readingChanged = true; }
    return;
  }
  const want = scheduled(b) && !inReadingProject(b);
  const title = bookTitleOf(b);
  if (!want) { if (g) endGoal(g); return; }
  if (!g) {
    // the book's goal ended today or yesterday (finished then unticked, or moved and back): it continues
    const recent = S.tasks.find((t) => t.bookId === b.id && isRepeat(t) && t.repeat.until && t.repeat.until >= addDays(today(), -1) && !t.kgoal);
    if (recent) { recent.repeat.until = null; readingChanged = true; return; }
    const ng = normalize({ kind: 'goal', title, category: 'قراءة', repeat: { days: [...b.rdays].sort(), start: today(), until: null }, target: b.rpages || 1, unit: b.rpages ? 'صفحة' : '', bookId: b.id, created: Date.now() });
    // already read today in its project (the book just left it): today's session shows done here too
    // with the pages that session read, so undoing it here takes back those pages (not the planned ones)
    const was = readToday(b) && S.tasks.find((x) => x.bookId === b.id && x.completions && x.completions[today()]);
    if (was) {
      ng.completions[today()] = Date.now(); if (Number.isFinite((was.readPages || {})[today()])) ng.readPages[today()] = was.readPages[today()];
      // (the project task that is left keeps its earlier sessions, not today's: it is counted once, here)
      if (!isRepeat(was)) { delete was.completions[today()]; if (was.readPages) delete was.readPages[today()]; }
    }
    S.tasks.push(ng);
    readingChanged = true;
    return;
  }
  const days = [...b.rdays].sort(), unit = b.rpages ? 'صفحة' : '', target = b.rpages || 1;
  if (g.title !== title || g.target !== target || g.repeat.days.join() !== days.join() || g.unit !== unit) {
    Object.assign(g, { title, target, unit });
    g.repeat.days = days;
    readingChanged = true;
  }
}
// (v325) a book linked to a year goal has its own chain down to its days, the owner: «الكتاب مفروض يرتبط بأيام وليس… فقط
// بالسنة»: made once (yg.bk), when a book being read with reading days has a goal with nothing under it: its months from
// this one to the month it should be finished in (its pages left at its pages a session on its days; unknown: to the end of
// the goal's year), all their weeks, and «اقرأ من «الكتاب»» on its reading days, ticked by half an hour in the reader. A book
// still being read when its months are over gets the months since; finished, its goal is achieved
function bookChain(b) {
  const yg = bookGoal(b);
  if (!yg || yg.bk || yg.status !== 'open' || b.status !== 'reading' || !b.rdays.length || kgKids(yg, 'month').length || khGoalTasks(yg).length) return;
  if (typeof ldraft !== 'undefined' && ldraft && ldraft.kind === 'khwiz' && ldraft.yearId === yg.id) return 'wait'; // (its steps are open: his own months come first)
  khIn(kgCal(yg), () => {
    if (kgOf(`${yg.id}-bm`) || getTask(`${yg.id}-bt`)) return; // (made on another device: it comes with the sync)
    const sp = khKeySpan(yg.period);
    if (!sp) return;
    const now = khMoStart(today()), left = khSpanMonths(sp).filter((m) => khMoNext(m) > now);
    if (!left.length) return; // (its year is over)
    let end = addDays(sp[1], -1);
    if (b.pages > (b.page || 0) && b.rpages) { const e = addDays(today(), Math.ceil(Math.ceil((b.pages - (b.page || 0)) / b.rpages) / b.rdays.length) * 7); if (e < end) end = e; }
    const ms = left.filter((m) => m <= khMoStart(end));
    const from = weekStartOf(today());
    const mg = normalizeKGoal({ id: `${yg.id}-bm`, level: 'month', text: `أقرأ «${b.title}» حتى أتمّه`, parent: yg.id, months: (ms.length ? ms : left.slice(0, 1)).map(khMoRange), from });
    const wg = normalizeKGoal({ id: `${yg.id}-bw`, level: 'week', text: `أقرأ «${b.title}» في أيام قراءته`, parent: mg.id, from });
    S.kgoals.push(mg, wg);
    khMemo.clear();
    S.tasks.push(normalize({ id: `${yg.id}-bt`, kind: 'goal', title: `اقرأ من «${b.title}»`, repeat: { days: [...b.rdays].sort(), start: khChainStart(mg), until: khChainEnd(mg) }, kgoal: wg.id, roleId: kgRoleId(wg), priority: 'mid', created: Date.now() }));
    yg.bk = b.id;
    readingChanged = true;
  });
}
// (v339) a book put in a reading project from its own window (his words: «أضع الكتاب وفيه مثلا مشروع معين، خلاص ينتقل هذا
// المشروع إلى هدف سنة. وينتقل لصفحة المشاريع كذلك… ما يدخل هنا يدخل هناك»): the projects are the open year goals that hold a
// book's month goal; a new name makes its year goal (this year of the plan's calendar, the role of the other reading projects or
// «متعلّم», under its vision) and its project of the same name (khSetProj); the book then gets, as Claude made them in v337, a
// month goal «…» في شهري (this month to the month its pages left end in at its least a day, else two months, inside the year),
// a week goal, and «اقرأ من «…»» every day with its least and most. Another project, or none: its month goal goes (kgDrop)
// (v347) a reading project in all its years is one: listed by its first year (rprojRoot), its books put in the year they are read in (rprojNow)
const rprojList = () => S.kgoals.filter((g) => g.level === 'year' && g.status === 'open' && rprojIs(g) && !rprojIs(kgOf(g.prev)));
const rprojRoot = (g) => { let r = g; for (let i = 0, q; i < 30 && r && (q = kgOf(r.prev)) && q.level === 'year'; i++) r = q; return r; };
const rprojNow = (g) => { const line = khLineOf(rprojRoot(g)); return line.find((y) => { const sp = khKeySpan(y.period); return sp && today() >= sp[0] && today() < sp[1]; }) || line[line.length - 1]; };
function rprojRole() {
  const y = rprojList()[0];
  if (y && y.roleId) return y.roleId;
  const r = S.roles.find((x) => /متعل/.test(x.name));
  return r ? r.id : '';
}
function rprojFieldHTML(b) {
  const mg = bookMG(b), cur = mg ? rprojRoot(kgOf(mg.parent)) : null, ts = mg ? bookMGTasks(mg) : [], t = ts.find((x) => x.min || x.max) || ts[0];
  const ys = rprojList(); if (cur && !ys.includes(cur)) ys.push(cur);
  return `<div class="brv-box rproj"><b>📚 مشروع القراءة</b>
    <label class="field"><span>المشروع</span><select id="lRProj"><option value="">ليس في مشروع قراءة</option>${ys.map((y) => `<option value="${y.id}"${cur && cur.id === y.id ? ' selected' : ''}>${esc(y.text)}</option>`).join('')}<option value="new">مشروع جديد…</option></select></label>
    <label class="field" id="lRPNameBox" hidden><span>اسم المشروع الجديد</span><input type="text" id="lRPName" autocomplete="off" placeholder="مثل: قراءات فكرية"></label>
    <div class="rproj-mm"><label class="field"><span>الأدنى يومياً</span><input type="text" id="lRMin" value="${esc(t ? t.min : '')}" placeholder="مثال: ٥ صفحات"></label><label class="field"><span>الأعلى يومياً</span><input type="text" id="lRMax" value="${esc(t ? t.max : '')}" placeholder="مثال: ١٠ صفحات"></label></div>
    <p class="note-text">يصير المشروع هدف سنة في «خطِّط» ومشروعاً في «المشاريع» بالاسم نفسه، والكتاب هدف شهر تحته، ومهمته «اقرأ من «${esc(b.title || 'الكتاب')}»» كل يوم بحدّيها.</p></div>`;
}
document.addEventListener('change', (e) => { if (e.target.id === 'lRProj') { const x = document.getElementById('lRPNameBox'); if (x) x.hidden = e.target.value !== 'new'; } });
// read before the book is saved: false stops the save (a new project with no name)
function rprojRead() {
  const el = document.getElementById('lRProj');
  if (!el) return null;
  const sel = el.value, name = (document.getElementById('lRPName') || {}).value || '';
  if (sel === 'new' && !name.trim()) { toast('اكتب اسم مشروع القراءة الجديد.'); return false; }
  return { sel, name: name.trim(), min: document.getElementById('lRMin').value.trim(), max: document.getElementById('lRMax').value.trim() };
}
// (v340, the owner: «حذفته من الكتب حذفته من المشاريع، وبقي في خطط») a reading project is one thing in three places:
// its year goal in «خطِّط», its project in «المشاريع», and its books as month goals under it. What is deleted in one goes in the others
const rprojIs = (yg) => !!yg && yg.level === 'year' && (yg.rp || kgKids(yg, 'month').some((m) => m.bk));
// a book deleted: its month goal (and its week goal and daily task) goes; its project stays for its other books
function rprojBookGone(id) {
  for (let mg; (mg = S.kgoals.find((g) => g.level === 'month' && g.bk === id));) { const yg = kgOf(mg.parent); if (yg) yg.rp = true; kgDrop(mg); }
}
// a reading project deleted in «المشاريع»: its year goal goes from «خطِّط»
function rprojProjGone(p) {
  const yg = p && kgOf(p.ygoal);
  if (rprojIs(yg)) for (const y of khLineOf(rprojRoot(yg))) if (kgOf(y.id)) kgDrop(y); // (v347: and its other years)
}
// a reading project's year goal deleted in «خطِّط»: its project goes from «المشاريع» (its other tasks to «مهام عامة»)
function rprojGoalGone(g) {
  if (!rprojIs(g)) return;
  const line = khLineOf(rprojRoot(g)), ids = new Set(line.map((y) => y.id)); // (v347: one project in all its years: they go together)
  for (const p of S.projects.filter((x) => ids.has(x.ygoal) && !x.topic)) dropReadingProject(p);
  for (const y of line) if (y.id !== g.id && kgOf(y.id)) kgDrop(y);
}
// (v347, the owner: «مشاريع القراءة مثل ما قلنا ممتدة… إلى أن أنا أحذفها»): a reading project has no last year. Once a year of it has
// begun, its next year is made (as «امدده إلى السنة التالية», v126, empty: its books come into it as they are read in it), and so on until
// he deletes it; and a book still being read when its year is over goes on in the next year as a month goal of it, its least and most with it
function rprojRoll() {
  let ch = false;
  for (let more = true, i = 0; more && i < 10; i++) { // (the years gone by since it was last opened, each)
    more = false;
    for (const yg of S.kgoals.filter((g) => g.level === 'year' && g.status === 'open' && rprojIs(g) && !khNextOf(g))) {
      const sp = khKeySpan(yg.period), mm = /^([gh])(\d{4})$/.exec(yg.period || '');
      if (!sp || !mm || today() < sp[0]) continue;
      const ny = normalizeKGoal({ ...yg, id: uid(), period: `${mm[1]}${Number(mm[2]) + 1}`, prev: yg.id, status: 'open', closedAt: '', ticks: {}, created: Date.now(), tpl: '', bk: '', bkAt: '', min: '', max: '' }); // (its least and most his to write for its year)
      ny.rp = true; S.kgoals.push(ny); ch = more = true;
    }
  }
  for (const b of S.books.filter((x) => x.status === 'reading')) {
    const mg = bookMG(b), yg = mg && kgOf(mg.parent), sp = yg && khKeySpan(yg.period);
    if (!mg || mg.status !== 'open' || !rprojIs(yg) || !sp || today() < sp[1]) continue;
    const ny = rprojNow(yg);
    if (!ny || ny === yg) continue;
    const ts = bookMGTasks(mg), t = ts.find((x) => x.min || x.max) || ts[0];
    if (rprojBookIn(b, ny, { min: t ? t.min : '', max: t ? t.max : '' })) ch = true;
  }
  if (ch) khMemo.clear();
  return ch;
}
// (v340) once: what was left before this: a book's month goal whose book was deleted, and a reading project's
// year goal left with nothing under it and no project
function rprojTidy() {
  if (S.settings.fix340) return false;
  S.settings.fix340 = true;
  for (const mg of S.kgoals.filter((g) => g.level === 'month' && g.bk && !getBook(g.bk))) rprojBookGone(mg.bk);
  for (const yg of S.kgoals.filter((g) => g.level === 'year' && g.rp && !rprojIs(kgOf(g.prev)) && !S.kgoals.some((x) => x.parent === g.id) && !S.projects.some((p) => p.ygoal === g.id))) kgDrop(yg);
  return true;
}
function rprojApply(b, r) {
  if (!r || !b) return;
  const mg = bookMG(b), cur = mg ? kgOf(mg.parent) : null;
  let yg = r.sel === 'new' ? null : r.sel ? kgOf(r.sel) : null;
  if (r.sel === 'new') { const ex = rprojList().find((y) => y.text === r.name); if (ex) yg = ex; }
  if (cur && yg && rprojRoot(cur).id === rprojRoot(yg).id) { for (const t of bookMGTasks(mg)) Object.assign(t, { min: r.min, max: r.max }); return; }
  for (const m of S.kgoals.filter((g) => g.level === 'month' && g.bk === b.id)) { const y = kgOf(m.parent); if (y) y.rp = true; kgDrop(m); } // (v347: in each year it was in)
  if (!r.sel || b.status !== 'reading') return;
  if (!yg) {
    const roleId = rprojRole(), life = khVisions(roleId)[0], yk = khYearOpts()[0][0];
    yg = normalizeKGoal({ level: 'year', roleId, text: r.name, parent: life ? life.id : '', period: yk, laws: Object.fromEntries(KH_LAWS.map(([k]) => [k, true])), created: Date.now() });
    yg.rp = true; S.kgoals.push(yg);
    const keep = typeof ldraft !== 'undefined' ? ldraft : null; ldraft = {}; khSetProj(yg, 'new', roleId); ldraft = keep;
  }
  rprojBookIn(b, rprojNow(yg), r);
}
// a book into a reading project's year: its month goal, week goal and daily task (made as v337); false if its year has no month left
function rprojBookIn(b, yg, r) {
  let made = false;
  khIn(kgCal(yg), () => {
    const sp = khKeySpan(yg.period), now = khMoStart(today()), left = khSpanMonths(sp).filter((m) => khMoNext(m) > now);
    if (!left.length) return;
    const per = parseInt(String(r.min).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)), 10);
    let ms = left.slice(0, 2);
    if (per > 0 && b.pages > (b.page || 0)) { const end = khMoStart(addDays(today(), Math.ceil((b.pages - (b.page || 0)) / per))); ms = left.filter((m) => m <= end); if (!ms.length) ms = left.slice(0, 1); }
    const from = weekStartOf(today());
    const m = normalizeKGoal({ level: 'month', parent: yg.id, text: `«${b.title}» في شهري`, months: ms.map(khMoRange), bk: b.id, from, created: Date.now() });
    const w = normalizeKGoal({ level: 'week', parent: m.id, text: `«${b.title}» في أسبوعي`, from, created: Date.now() });
    S.kgoals.push(m, w);
    khMemo.clear();
    S.tasks.push(normalize({ kind: 'goal', title: `اقرأ من «${b.title}»`, repeat: { days: [...DAY_ORDER], start: today(), until: khChainEnd(m) }, kgoal: w.id, roleId: yg.roleId, priority: 'mid', min: r.min, max: r.max, created: Date.now() }));
    made = true;
  });
  readingChanged = true;
  return made;
}
// (v337) a project's book finished: its month goal achieved (once: one he opened again by hand stays open) and its days end;
// its finishing taken back the same day: open again
function bookMGDone(b, mg) {
  const ts = bookMGTasks(mg);
  if (b.status === 'read' && mg.status === 'open' && !mg.bkAt) {
    mg.status = 'done'; mg.closedAt = b.end || today(); mg.bkAt = today();
    for (const t of ts) if (!t.repeat.until || t.repeat.until > today()) t.repeat.until = today();
    for (const o of S.kgoals.filter((g) => g.level === 'month' && g.bk === b.id && g !== mg && g.status === 'open')) Object.assign(o, { status: 'done', closedAt: mg.closedAt, bkAt: today() }); // (v347: its month in a year before)
    readingChanged = true; return;
  }
  if (b.status === 'reading' && mg.status === 'done' && mg.bkAt === today()) {
    mg.status = 'open'; mg.closedAt = ''; mg.bkAt = '';
    for (const t of ts) t.repeat.until = khChainEnd(mg);
    for (const o of S.kgoals.filter((g) => g.level === 'month' && g.bk === b.id && g !== mg && g.status === 'done' && g.bkAt === today())) Object.assign(o, { status: 'open', closedAt: '', bkAt: '' });
    readingChanged = true;
  }
  // (v346) its book not finished when its months are over: its month goal goes on into the months after them, in its
  // year, as a book linked to a year goal does (v325), so its daily task does not stop while he is still reading it
  const yg = kgOf(mg.parent);
  if (b.status !== 'reading' || mg.status !== 'open' || !yg || !mg.months.length) return;
  khIn(kgCal(yg), () => {
    const now = khMoStart(today()), last = mg.months.map((r) => khMoStart(khMid(r))).sort().pop();
    if (last >= now) return;
    const add = khSpanMonths(khKeySpan(yg.period)).filter((m) => m > last && m <= now);
    if (!add.length) return;
    mg.months.push(...add.map(khMoRange));
    khMemo.clear(); khSyncStart(mg);
    readingChanged = true;
  });
}
function bookChainDone(b) {
  const yg = bookGoal(b);
  if (!yg || yg.bk !== b.id) return;
  const bt = getTask(`${yg.id}-bt`);
  // (once: a goal he opened again by hand stays open)
  if (b.status === 'read' && yg.status === 'open' && !yg.bkAt) {
    yg.status = 'done'; yg.closedAt = b.end || today(); yg.bkAt = today();
    if (bt && isRepeat(bt) && (!bt.repeat.until || bt.repeat.until > today())) bt.repeat.until = today(); // (its days end with the book)
    readingChanged = true; return;
  }
  // its finishing taken back the same day: its goal is open again, and its days go on
  if (b.status === 'reading' && yg.status === 'done' && yg.bkAt === today()) {
    yg.status = 'open'; yg.closedAt = ''; yg.bkAt = '';
    const mg = kgKids(yg, 'month')[0];
    if (bt && isRepeat(bt) && mg) bt.repeat.until = khChainEnd(mg);
    readingChanged = true;
  }
  if (b.status !== 'reading' || yg.status !== 'open') return;
  const mg = kgKids(yg, 'month')[0];
  if (!mg || !mg.months.length) return;
  khIn(kgCal(yg), () => {
    const now = khMoStart(today()), last = mg.months.map((r) => khMoStart(khMid(r))).sort().pop();
    if (last >= now) return;
    const add = khSpanMonths(khKeySpan(yg.period)).filter((m) => m > last && m <= now);
    if (!add.length) return;
    mg.months.push(...add.map(khMoRange));
    khMemo.clear(); khSyncStart(mg);
    readingChanged = true;
  });
}
// ---------- (v325) half an hour of reading or of writing ticks today's task in «خطِّط» ----------
// the owner: «كل عمل من الأعمال ضع له نص ساعة. إذا أنجزت النص ساعة شطب مباشرة… ترابط منطقي»; the timer, not the pages
// («خلي المؤقت أحسن»); «القراءة والكتابة» only (not the tasks' timer); and «كل مهمة لها يوم واضح… مهمة اليوم ذاتها عبر
// تسلسل خطة». Ticked quietly: no «كم استغرقت؟» nor pages asked (the reader keeps its page); taken back by hand as ever
const planDueToday = (t, d) => !t.left && !doneOn(t, d) && (isRepeat(t) ? occursOn(t, d) : dueNow(t, d));
// (v327) a day gone by (a session begun before midnight): a reading project's book task has moved on to its next reading
// day by then, so on that day it counts if the day is one of its book's reading days
const planDueOn = (t, d) => planDueToday(t, d) || (d < today() && !!t.bookId && !!t.projectId && !isRepeat(t) && !t.done && !t.left
  && !(t.completions || {})[d] && ((getBook(t.bookId) || {}).rdays || []).includes(parse(d).getDay()));
function planTick(t, d) {
  if (t.bookId) { // a book's own session (its reading goal, or its reading project's task): no pages added by it
    t.completions[d] = t.completions[d] || Date.now();
    t.readPages = t.readPages || {};
    if (!Number.isFinite(t.readPages[d])) t.readPages[d] = 0;
  } else if (isCounted(t)) setCount(t, d, Math.min(t.target, countOn(t, d) + 1));
  else if (isRepeat(t)) t.completions[d] = t.completions[d] || Date.now();
  else { t.done = true; t.doneAt = Date.now(); }
  if (typeof checkGraduation === 'function') checkGraduation(t);
}
// a book's tasks for today: those of its year goal's days, and its own reading session if it is due today
function bookPlanToday(b, d = today()) {
  const g = bookGoal(b);
  const chain = (g ? khGoalTasks(g) : bookMG(b) ? bookMGTasks(bookMG(b)) : []).filter((t) => !t.bookId && planDueOn(t, d));
  const own = S.tasks.filter((t) => t.bookId === b.id && planDueOn(t, d) && (isRepeat(t) ? !t.repeat.until || t.repeat.until >= d : !!t.projectId && bookSessions(b)));
  return [...chain, ...own];
}
// ticks them; returns what was ticked, for the message
function planTickTasks(list, d = today()) {
  const out = [];
  for (const t of list) if (t && planDueOn(t, d)) { planTick(t, d); out.push(t); }
  if (out.length) { save(); if (typeof render === 'function') render(); }
  return out;
}
const planTickedLine = (ts) => (ts.length ? ` | شُطبت في «خطِّط»: ${ts.map((t) => t.title).join('، ')}` : '');

// a book task that holds reading sessions is history: when it leaves its reading project it is closed
// (kept done, «left»), so its sessions stay in the report; one with no sessions can go
function closeBookTask(t) {
  if (!Object.keys(t.completions || {}).length) return false;
  if (!t.left) { t.done = true; t.doneAt = t.doneAt || Date.now(); t.due = ''; t.left = today(); readingChanged = true; }
  return true;
}
// stopping or deleting a reading project: its book tasks go (closed if they hold sessions),
// the tasks the user added to it become general tasks with the role they had through it
function dropReadingProject(p) {
  S.tasks = S.tasks.filter((t) => t.projectId !== p.id || !t.bookId || isRepeat(t) || closeBookTask(t));
  let moved = 0;
  for (const t of S.tasks) if (t.projectId === p.id && !t.bookId) { if (!t.roleId && p.roleId) { t.roleId = p.roleId; t.area = p.area || ''; } t.projectId = ''; moved++; }
  S.projects = S.projects.filter((x) => x !== p);
  return moved;
}
function syncTopicProject(p) {
  const books = S.books.filter((b) => b.topic === p.topic);
  // a book read in the past is done on the day it was finished, not on the day the project was made
  const readAt = (b) => (!b.end ? null : b.end === today() ? Date.now() : parse(b.end).getTime() + 12 * 3600000);
  for (const b of books) {
    const sch = bookSessions(b); // (its days, set in its card in «خطِّط», linked to a year goal or not: v151)
    const title = sch && b.rpages ? `اقرأ ${pagesWord(b.rpages)} من «${b.title}»` : `اقرأ «${b.title}»`;
    const read = b.status === 'read';
    let t = S.tasks.find((x) => x.projectId === p.id && x.bookId === b.id && !isRepeat(x));
    if (t && t.left) { t.left = ''; readingChanged = true; } // the book is back in this project: its task goes on
    if (!t) { t = normalize({ kind: 'task', title, projectId: p.id, bookId: b.id, category: 'قراءة', done: read, doneAt: read ? readAt(b) : null, created: Date.now() }); S.tasks.push(t); readingChanged = true; }
    // a scheduled book: the task is due on its next reading day, so «اليوم» shows it on those days only
    const due = sch && !read ? nextReadingDay(b, t) : '';
    if (t.title !== title || t.done !== read || t.due !== due) { t.title = title; t.done = read; t.doneAt = read ? t.doneAt || readAt(b) : null; t.due = due; readingChanged = true; }
  }
  const n = S.tasks.length;
  S.tasks = S.tasks.filter((x) => !(x.projectId === p.id && x.bookId && !isRepeat(x) && !books.some((b) => b.id === x.bookId)) || closeBookTask(x));
  if (S.tasks.length !== n) readingChanged = true;
}
// keep goals and reading projects in step with the books; saves only when something changed
function syncReading() {
  readingChanged = false;
  afterFromBenefits();
  // (v155) v151's one-time step that emptied a linked book's reading days in a reading project is gone: the owner's
  // «براهين وجود الله» lost the days he had for it, and no step of the app empties a book's days by itself
  for (const b of S.books) syncBookGoal(b);
  for (const g of S.tasks.filter((t) => t.bookId && isRepeat(t) && !t.repeat.until && !getBook(t.bookId))) endGoal(g);
  for (const p of S.projects.filter((x) => x.topic)) syncTopicProject(p);
  // a book's reading task left outside its reading project (the project deleted, or the topic
  // changed) is a duplicate: the book already shows as its goal or in its current project
  const n = S.tasks.length;
  S.tasks = S.tasks.filter((t) => {
    if (!t.bookId || isRepeat(t) || t.done) return true;
    if (t.left) return true;
    const p = t.projectId && S.projects.find((x) => x.id === t.projectId);
    const b = getBook(t.bookId);
    return !!(p && p.topic && b && b.topic === p.topic) || closeBookTask(t);
  });
  if (S.tasks.length !== n) readingChanged = true;
  if (readingChanged) save();
}

// the page moves by the pages actually read (written after the session), never by the planned pages.
// A past day's reading is recorded on that day: its log entry gets the pages, and later entries move on.
function bookAdvance(b, delta, day) {
  const t0 = today(), d = day || t0;
  if (!delta) return;
  if (d !== t0) return bookAdvancePast(b, delta, d);
  const i = b.log.findIndex((e) => e.d === t0);
  let page = Math.max(0, (b.page || 0) + delta);
  if (b.pages) page = Math.min(b.pages, page);
  // going back goes no further than where today started
  if (delta < 0 && i >= 0 && Number.isFinite(b.log[i].from)) page = Math.max(page, b.log[i].from);
  const before = b.page || 0;
  b.page = page;
  // a session that finished the book today, taken back: the book is being read again
  if (delta < 0 && b.status === 'read' && b.end === t0 && (!b.pages || page < b.pages)) { b.status = 'reading'; b.end = ''; }
  // today's entry keeps the page the day started from, so the report counts what was read today
  if (i >= 0) {
    if (!Number.isFinite(b.log[i].from) && !b.log.some((e) => e.d < t0)) b.log[i].from = before;
    b.log[i].p = page;
  } else b.log.push({ d: t0, p: page, from: before });
  if (b.pages && page >= b.pages && b.status === 'reading') { b.status = 'read'; b.end = b.end || t0; setTimeout(() => toast(`أحسنت! أنهيت «${b.title}»`), 300); }
}
function bookAdvancePast(b, delta, d) {
  let page = Math.max(0, (b.page || 0) + delta);
  if (b.pages) page = Math.min(b.pages, page);
  const real = page - (b.page || 0);
  if (!real) return;
  b.log.sort((x, y) => x.d.localeCompare(y.d));
  let e = b.log.find((x) => x.d === d);
  if (!e) {
    const prev = b.log.filter((x) => x.d < d).pop(), next = b.log.find((x) => x.d > d);
    const base = prev ? prev.p : next ? (Number.isFinite(next.from) ? next.from : next.p) : b.page || 0;
    e = { d, p: base, from: base };
    b.log.push(e);
    b.log.sort((x, y) => x.d.localeCompare(y.d));
  }
  e.p = Math.max(Number.isFinite(e.from) ? e.from : 0, e.p + real);
  for (const x of b.log) if (x.d > d) { x.p += real; if (Number.isFinite(x.from)) x.from += real; }
  b.page = page;
  if (b.pages && page >= b.pages && b.status === 'reading') { b.status = 'read'; b.end = b.end || b.log[b.log.length - 1].d; setTimeout(() => toast(`أحسنت! أنهيت «${b.title}»`), 300); }
  else if (b.status === 'read' && b.pages && page < b.pages && b.end && b.end >= d) { b.status = 'reading'; b.end = ''; }
}
// pages a session added; sessions before v64 moved the page by the plan when ticked (the goal's only today)
function sessionPages(b, t, d) {
  t.readPages = t.readPages || {};
  if (Number.isFinite(t.readPages[d])) return { n: t.readPages[d], day: d };
  return { n: isRepeat(t) ? (d === today() ? t.target : 0) : b.rpages, day: today() };
}
// a session taken back takes back the pages it added
function undoSession(b, t, d) {
  const { n, day } = sessionPages(b, t, d);
  if (n) bookAdvance(b, -n, day);
  delete t.readPages[d];
}
function startSession(b, t, d) {
  t.readPages = t.readPages || {};
  t.readPages[d] = 0;
  askReadingNote(b, t, d);
}
// called by toggle() first: a scheduled book's project task ticks the day's session, not the whole book
function readingSession(t, d) {
  const b = getBook(t.bookId);
  // a session is never in the future: the task lists pass its due date (the next reading day), read today
  const day = d && d < today() ? d : today();
  // (a session that just finished the book can still be unticked)
  if (!b || isRepeat(t) || !t.projectId || !(bookSessions(b) || t.completions[day])) return false;
  if (t.completions[day]) { delete t.completions[day]; undoSession(b, t, day); }
  else { t.completions[day] = Date.now(); startSession(b, t, day); }
  syncReading();
  return true;
}
// after a reading session, one sheet: the pages actually read (they move the book), how long it took,
// and (v192) his «بعد الجلسة» questions; each optional. The planned pages are a hope, not what was read.
// (v192) «بعد الجلسة» from his reading card, asked here after the session (his choice: a box for each)
// (v236) «قبل القراءة» of the card at the top of «اليوم» (RM_SECS in app.js, read when used: loaded after this file)
const rdPre = () => RM_SECS[0][1];
const RN_QS = [['ماذا بقي في ذهني؟', 'أجيب والكتاب مغلق.'], ['هل أوافقه؟ ولماذا؟', '']];
// the two boxes, here and (v193) under «كم استغرقت؟» for a linked book's own task in «خطِّط»
// (v194) pages: for a linked book's task in «خطِّط» (no page asked there, decision 141), his choice «أ: خانتا
// الصفحات»: «من صفحة» and «إلى صفحة» for «بعد الجلسة» only; the book's page does not move
const rnQsHTML = (bare, pages) => `<div class="rs-after">${bare ? '' : '<b>بعد الجلسة</b>'}${pages ? `<div class="rn-pgs"><label class="field"><span>من صفحة</span><input type="text" inputmode="numeric" id="rnFrom" class="num-in" placeholder="${pages.page ? digitsOut(String(pages.page)) : 'مثل: ٢٠'}" data-novoice autocomplete="off"></label><label class="field"><span>إلى صفحة</span><input type="text" inputmode="numeric" id="rnTo" class="num-in" placeholder="مثل: ${digitsOut(String((pages.page || 0) + 20))}" data-novoice autocomplete="off"></label></div>` : ''}${RN_QS.map(([q, x], i) => `<label class="field"><span>${'٦٧'[i]}- ${q}${x ? ` – ${x}` : ''}</span><textarea id="rnQ${i}" rows="3"></textarea></label>`).join('')}</div>`;
// (v236) «بعد الجلسة» was answered today in the reader, when its timer ended: the card does not ask it again
const rnRdToday = (b) => !!b && b.after.some((e) => e.rd && e.d === today() && e.a.some(Boolean)); // (v300) answered, not left empty
// (v194) the answers: one entry in the book's own tab «بعد الجلسة» (no longer a benefit), from page to page,
// each answer under its question (none = nothing saved)
function rnQsSave(b, from, to, d) {
  const ans = RN_QS.map((_, i) => ($(`rnQ${i}`) ? $(`rnQ${i}`).value.trim() : ''));
  if (!ans.some(Boolean) || !b) return '';
  b.after.push(normalizeAfter({ id: uid(), d: d || today(), from, to, a: ans }));
  return `حُفظ جوابك في «بعد الجلسة» من «${b.title}»`;
}
// (v194, his choice «أ: انقلها إلى التبويب») answers saved as a benefit by v192/v193 (and by a device still on
// them) move to «بعد الجلسة»: the same id, the page saved as the page reached, no «from»
const AFTER_BEN_UNTIL = new Date(2026, 10, 23).getTime();
function afterFromBenefits() {
  const qs = RN_QS.map(([q]) => q);
  const keep = [];
  let moved = false;
  for (const f of S.benefits) {
    // (v328, his yes) only what was written before v194 (22 November 2026): a benefit he writes in that form now stays a benefit
    const b = f.bookId && !f.lesson && !(f.voices || []).length && f.created && f.created < AFTER_BEN_UNTIL ? getBook(f.bookId) : null;
    const parts = b ? f.text.split(/\n\n(?=(?:ماذا بقي في ذهني؟|هل أوافقه؟ ولماذا؟)\n)/) : [];
    const a = ['', ''];
    const ok = parts.length && parts.every((x) => { const i = qs.findIndex((q) => x.startsWith(`${q}\n`)); if (i < 0 || a[i]) return false; a[i] = x.slice(qs[i].length + 1).trim(); return true; });
    if (!ok) { keep.push(f); continue; }
    if (!b.after.some((e) => e.id === f.id)) b.after.push(normalizeAfter({ id: f.id, d: iso(new Date(f.created)), from: '', to: f.page, a }));
    moved = true;
  }
  if (moved) { S.benefits = keep; readingChanged = true; }
}
// the heading of an entry: «من ص ٢٠ إلى ص ٤٠» (or the one page known)
const afterHead = (e) => (e.from !== '' && e.to !== '' && e.to !== e.from ? `من ص ${e.from} إلى ص ${e.to}` : e.to !== '' ? `ص ${e.to}` : e.from !== '' ? `ص ${e.from}` : fmtDate(e.d, { weekday: 'long', day: 'numeric', month: 'long' }));
const afterSorted = (b) => [...b.after].sort((x, y) => ((x.from === '' ? x.to : x.from) === '' ? 1e9 : (x.from === '' ? x.to : x.from)) - ((y.from === '' ? y.to : y.from) === '' ? 1e9 : (y.from === '' ? y.to : y.from)) || x.d.localeCompare(y.d));
// (v195) one session of «بعد الجلسة», edited after it was added: its pages and its two answers
function openAfter(bookId, id) {
  const b = getBook(bookId), e = b && b.after.find((x) => x.id === id);
  if (!e) return;
  ldraft = { kind: 'after', id, bookId, isNew: false };
  libArmed = false;
  const pgIn = (k, v, ph) => `<label class="field"><span>${k === 'from' ? 'من صفحة' : 'إلى صفحة'}</span><input type="text" inputmode="numeric" id="${k === 'from' ? 'afFrom' : 'afTo'}" class="num-in" value="${v === '' ? '' : digitsOut(String(v))}" placeholder="${ph}" data-novoice autocomplete="off"></label>`;
  $('libForm').innerHTML = `${sheetHead('تعديل الجلسة')}
    <p class="note-text">«${esc(b.title)}» | ${esc(fmtDate(e.d, { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
    <div class="rs-after"><div class="rn-pgs">${pgIn('from', e.from, 'مثل: ٢٠')}${pgIn('to', e.to, 'مثل: ٣٥')}</div>
    ${e.pre.some(Boolean) ? rdPre().map(([q, x], i) => `<label class="field"><span>${'١٢'[i]}- ${q}${x ? ` – ${x}` : ''}</span><textarea id="afP${i}" rows="3">${esc(e.pre[i])}</textarea></label>`).join('') : ''}
    ${e.pts.length ? `<div class="field"><span>أثناء القراءة <small class="hint">(امسح نقطة لتحذفها)</small></span>${e.pts.map((x, i) => `<div class="af-pt"><input type="text" id="afPt${i}" value="${esc(x.t)}" dir="rtl" autocomplete="off">${x.p !== '' ? `<small>ص ${x.p}</small>` : ''}</div>`).join('')}</div>` : ''}
    ${RN_QS.map(([q, x], i) => `<label class="field"><span>${'٦٧'[i]}- ${q}${x ? ` – ${x}` : ''}</span><textarea id="afQ${i}" rows="4">${esc(e.a[i])}</textarea></label>`).join('')}</div>
    <div class="sheet-actions"><button type="submit" class="primary">احفظ</button><button type="button" class="danger" data-action="lib-delete">حذف</button></div>`;
  showLib();
  $('libForm').scrollTop = 0;
}
function saveAfter() {
  const b = getBook(ldraft.bookId), e = b && b.after.find((x) => x.id === ldraft.id);
  if (!e) return true;
  const pg = (id) => { const x = $(id).value.match(/[0-9٠-٩۰-۹]+/); return x ? Math.round(num(x[0])) : ''; };
  const a = [0, 1].map((i) => $(`afQ${i}`).value.trim());
  const pre = [0, 1].map((i) => ($(`afP${i}`) ? $(`afP${i}`).value.trim() : e.pre[i]));
  const pts = e.pts.map((x, i) => ({ ...x, t: $(`afPt${i}`) ? $(`afPt${i}`).value.trim() : x.t })).filter((x) => x.t);
  if (!a[0] && !a[1] && !pre.some(Boolean) && !pts.length) { toast('اكتب جواباً واحداً على الأقل، أو احذف الجلسة.'); return false; }
  Object.assign(e, normalizeAfter({ ...e, from: pg('afFrom'), to: pg('afTo'), a, pre, pts }));
  save();
  return true;
}
function afterHTML(b) {
  const n = b.after.length;
  return `<p class="note-text">${n ? `${n} ${n === 1 ? 'جلسة' : n === 2 ? 'جلستان' : 'جلسات'} من هذا الكتاب` : 'لا شيء بعد: يُكتب هنا ما تجيب به عن سؤالي «بعد الجلسة»'}</p>
    ${n ? `<div class="bk-bens">${afterSorted(b).map((e) => `<div class="bk-ben bk-after" role="button" tabindex="0" data-action="lib-after-open" data-v="${esc(e.id)}"><div class="after-band">${esc(afterHead(e))}</div>${rdPre().map(([q], i) => (e.pre[i] ? `<div class="ben-text after-pre"><b class="ben-lbl">${esc(q)}</b>${esc(e.pre[i])}</div>` : '')).join('')}${e.pts.length ? `<div class="ben-text after-pts"><b class="ben-lbl">أثناء القراءة</b><ul>${e.pts.map((x) => `<li>${esc(x.t)}${x.p !== '' ? ` <small>ص ${x.p}</small>` : ''}</li>`).join('')}</ul></div>` : ''}${RN_QS.map(([q], i) => (e.a[i] ? `<div class="${i ? 'ben-lesson' : 'ben-text'}"><b class="ben-lbl">${esc(q)}</b>${esc(e.a[i])}</div>` : '')).join('')}</div>`).join('')}</div>` : ''}`;
}
// (v193) the book a task of «خطِّط» belongs to: one of the tasks he wrote under a linked book's year goal
const bookOfPlanTask = (t) => (t && !t.bookId && !t.sciId ? S.books.find((b) => (bookGoal(b) ? khGoalTasks(bookGoal(b)) : bookMG(b) ? bookMGTasks(bookMG(b)) : []).some((x) => x.id === t.id)) || null : null);
function askReadingNote(b, t, day) {
  setTimeout(() => {
    if (lsheet().open) return;
    const d = day || today();
    const past = d !== today();
    const askTime = !!t && S.settings.askTime !== false && !sessionsOf(t.id).some((x) => sessionDay(x) === d);
    ldraft = { kind: 'readnote', id: uid(), isNew: true, bookId: b.id, taskId: t ? t.id : '', d, askTime, past };
    const where = `كنت في صفحة ${b.page || 0}${b.pages ? ` من ${b.pages}` : ''}`;
    $('libForm').innerHTML = `${sheetHead('جلسة القراءة')}
      <p class="note-text">«${esc(b.title)}»${past ? ` | ${esc(fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }))}` : ''}</p>
      ${past ? `<label class="field"><span>كم صفحة قرأت في ذلك اليوم؟</span><input type="text" inputmode="numeric" id="rnRead" class="num-in" placeholder="مثل: ١٥" data-novoice autocomplete="off"><small class="hint">${where} الآن.</small></label>`
        : `<label class="field"><span>إلى أي صفحة وصلت؟</span><input type="text" inputmode="numeric" id="rnPage" class="num-in" placeholder="${esc(digitsOut(where))}" data-novoice autocomplete="off"><small class="hint">${where}</small></label>`}
      ${askTime ? `<div class="field"><span>كم استغرقت؟</span>
        <div class="chips wrap dur-chips">${[5, 10, 15, 20, 30, 45, 60, 90].map((m) => `<button type="button" class="chip" data-action="dur-pick" data-v="${m}">${m < 60 ? `${m} د` : m === 60 ? 'ساعة' : 'ساعة ونصف'}</button>`).join('')}</div>
        <input type="text" inputmode="numeric" id="durMin" class="num-in" placeholder="أو اكتب الدقائق، مثل: ٢٥" data-novoice autocomplete="off"></div>` : ''}
      ${!past && rnRdToday(b) ? '<p class="note-text">«بعد الجلسة»: أجبت عنهما اليوم في «القارئ» ✓</p>' : rnQsHTML()}
      <div class="sheet-actions"><button type="submit" class="primary">احفظ</button><button type="button" class="ghost" data-action="lib-close">تخطَّ</button></div>`;
    showLib();
    setTimeout(() => { const x = $(past ? 'rnRead' : 'rnPage'); if (x) x.focus(); }, 60);
  }, 250);
}
function saveReadNote() {
  const b = getBook(ldraft.bookId);
  const t = getTask(ldraft.taskId);
  const d = ldraft.d;
  const said = [];
  let pgFrom = b ? b.page || 0 : '', pgTo = pgFrom; // (v194) the session's pages, for «بعد الجلسة»
  // the pages actually read: «إلى أي صفحة وصلت؟» today, or «كم صفحة قرأت؟» for a past day
  if (b && t && t.completions[d]) {
    let n = 0;
    // only the number typed counts («ص ١٦٠» = 160); an entry with no number changes nothing (it was read as page 0)
    const digits = (id) => ($(id).value.match(/[0-9٠-٩۰-۹]+/) || [''])[0];
    if (ldraft.past) n = Math.max(0, Math.round(num(digits('rnRead')) || 0));
    else { const v = digits('rnPage'); if (v) n = Math.round(num(v)) - (b.page || 0); }
    if (n) {
      const before = b.page || 0;
      bookAdvance(b, n, d);
      const real = (b.page || 0) - before;
      t.readPages = t.readPages || {};
      t.readPages[d] = (t.readPages[d] || 0) + real;
      if (ldraft.past) { const e = b.log.find((x) => x.d === d); pgTo = e ? e.p : b.page || 0; pgFrom = pgTo - real; } else pgTo = b.page || 0;
      if (real) said.push(`${real > 0 ? `قرأت ${pagesWord(real)}` : `رجعت ${pagesWord(-real)}`} | وصلت صفحة ${b.page}${b.pages ? ` من ${b.pages}` : ''}`);
    }
  }
  // the time, recorded like the timer's (a session of the book's task, counted in the stats and reports)
  const m = ldraft.askTime && $('durMin') ? Math.round(num($('durMin').value)) : 0;
  if (m > 0 && ldraft.taskId) {
    // on the session's own day (a past day ticked in the calendar is recorded on that day)
    const end = d === today() ? Date.now() : parse(d).getTime() + 12 * 3600000;
    S.sessions.push({ id: uid(), taskId: ldraft.taskId, start: end - m * 60000, end, ms: m * 60000, mode: 'manual' });
    said.push(`سُجّل ${fmtDur(m * 60000)}`);
  }
  // (v192) «بعد الجلسة»: his two questions replace «ما أهم فكرة اليوم؟»; (v194) the answers go into the book's
  // own tab «بعد الجلسة», from the page before the session to the page reached
  { const x = rnQsSave(b, pgFrom, pgTo, d); if (x) said.push(x); }
  syncReading();
  save();
  if (said.length) toast(said.join(' | '));
  return true;
}
// a finished book's end date, kept for the day its task is unticked: ticking it again (a mistake undone)
// gives the book its own date back, not today's (it was then counted in this year's reading goal)
const readEndUndo = {};
// called by toggle() for a task tied to a book
function readingFromTask(t, d) {
  const b = getBook(t.bookId);
  if (!b) return;
  if (isRepeat(t)) {
    // the session is ticked; the sheet then asks how many pages were really read (on its own day)
    if (t.completions[d]) startSession(b, t, d);
    else undoSession(b, t, d);
  }
  else if (t.done && b.status !== 'read') {
    b.status = 'read'; const u = readEndUndo[b.id]; b.end = b.end || (u && u.on === today() ? u.end : today()); delete readEndUndo[b.id];
    // read in the app (not long ago): with no start the book's sheet would take it for an old book and drop its end date
    if (!b.start) b.start = b.end;
  }
  else if (!t.done && b.status === 'read') { readEndUndo[b.id] = { end: b.end, on: today() }; b.status = 'reading'; b.end = ''; }
}

// the books page: topics as buttons, and the selected topic's reading project
function topicBarHTML() {
  const topics = bookTopics();
  if (!topics.length) return '';
  const cur = libUi.bookTopic;
  return `<div class="chips topic-chips" role="group" aria-label="الموضوعات"><button type="button" class="chip" data-action="rd-topic" data-v="" aria-pressed="${!cur}">كل الموضوعات</button>${topics.map((t) => `<button type="button" class="chip" data-action="rd-topic" data-v="${esc(t)}" aria-pressed="${cur === t}">${topicProject(t) ? '📚 ' : ''}${esc(t)} <span class="num">${S.books.filter((b) => b.topic === t).length}</span></button>`).join('')}</div>`;
}
function topicCardHTML(topic) {
  const books = S.books.filter((b) => b.topic === topic);
  const read = books.filter((b) => b.status === 'read').length;
  const p = topicProject(topic);
  return `<div class="panel topic-card">
    <div class="row-between"><b>${p ? esc(p.name) : `موضوع «${esc(topic)}»`}</b><small>${read} من ${books.length} مقروء</small></div>
    <div class="progress-line"><i style="width:${books.length ? Math.round((read / books.length) * 100) : 0}%"></i></div>
    ${p ? `<p class="note-text">📚 مشروع قرائي ✓</p>
      <div class="btn-row"><button type="button" class="primary" data-action="open-project" data-v="${p.id}">افتح المشروع</button><button type="button" class="ghost" data-action="rd-topic-off" data-v="${esc(topic)}">أوقف المشروع</button></div>`
    : `<button type="button" class="ghost" data-action="rd-topic-on" data-v="${esc(topic)}">${icon('folder')} اجعله مشروعاً قرائياً</button>`}
  </div>`;
}
// its sheet's edits are kept before going to «خطِّط» from it (as before adding a benefit from it)
function bookSheetKeep() { return !(ldraft && ldraft.kind === 'book' && getBook(ldraft.id)) || saveLib(); }
// its place in «خطِّط» (v140): the year goal it is, or what is missing (a book being read is a year goal of a role's vision)
function bookPlanHTML(b) {
  const g = bookGoal(b);
  if (!getBook(b.id)) return ''; // (a new book: its steps open when it is saved)
  if (bookNeedLink(b)) return `<div class="kh-need"><b>ناقص: اربطه برؤية دوره</b><span>الكتاب هدف لسنتك في تسلسل الدور والرؤية، وأيام قراءته مهام أيامه في «خطِّط».</span><button type="button" class="primary" data-action="kh-book-link" data-v="${b.id}">أكمل: من الرؤية إلى الأيام</button></div>`;
  const mg = !g && bookMG(b), pg = mg && kgOf(mg.parent);
  if (pg) return `<div class="st-facts"><div class="st-fact"><small>مشروع القراءة</small><b>${esc(pg.text)}</b></div><div class="st-fact"><small>الدور</small><b>${esc(khRoleName(kgRoleId(pg)))}</b></div></div>`;
  if (!g) return '';
  return `<div class="st-facts">
      <div class="st-fact"><small>هدف السنة</small><b>${esc(g.text)}</b></div>
      <div class="st-fact"><small>الدور</small><b>${esc(khRoleName(kgRoleId(g)))}</b></div>
    </div>
    <div class="btn-row">${khContOf(g)}<button type="button" class="ghost sm" data-action="kh-book-link" data-v="${b.id}">${icon('edit')} هدف السنة</button></div>`;
}
// the year goals it can be: open, its year not ended, not another book's or a science's
function bookGoalOptions(b) {
  const gs = S.kgoals.filter((g) => g.level === 'year' && (g.id === b.ygoal || (!kgClosedOf(g) && (khKeySpan(g.period) || [, '9999'])[1] > today() && !S.books.some((x) => x.id !== b.id && x.ygoal === g.id) && !S.study.some((x) => x.ygoal === g.id) && !S.hplans.some((x) => x.ygoal === g.id))));
  return `<option value="">لم يُربط بعد</option>${gs.map((g) => `<option value="${g.id}"${g.id === b.ygoal ? ' selected' : ''}>${esc(g.text)} | ${esc(khRoleName(kgRoleId(g)))} | ${esc(khKeyLabel(g.period))}</option>`).join('')}`;
}
// the book editor: topic and reading days (a book in «خطِّط»: its days are its tasks' there, shown here, v140, v141)
function bookReadingFieldsHTML(b) {
  ldraft.rdays = [...b.rdays];
  const planned = (!!bookGoal(b) || !!bookMG(b)) && !inReadingProject(b); // (in a reading project: its days its task's, v151)
  const dayNames = [...new Set(bookPlanTasks(b).map(khDaysText))].join('، ');
  return `${b.status === 'reading' ? rprojFieldHTML(b) : ''}<label class="field"><span>الموضوع (اختياري)</span><input type="text" id="lTopic" value="${esc(b.topic)}" list="bookTopicList" autocomplete="off" placeholder="مثل: سيرة، فقه، إدارة"><datalist id="bookTopicList">${bookTopics().map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
    ${bookPlanHTML(b)}
    <label class="field"><span>هدف السنة في «خطِّط»</span><select id="lGoal">${bookGoalOptions(b)}</select></label>
    <div id="bkKeep"></div>
    <div class="brv-box">
      <b>📅 أيام القراءة</b>
      ${planned ? `<p class="note-text">${esc(dayNames || 'لم تُحدَّد بعد')}: من «خطِّط»، أيام مهامه في هدف هذا الكتاب، وتُعدَّل منها.</p>`
      // (v150, the owner: «لا تترك في صفحة الكتب تعديلا للزمن والتاريخ»: its days are set in «خطِّط» only, shown here)
      : `<p class="note-text">${esc(WEEK_ORDER.filter((d) => b.rdays.includes(d)).map((d) => AR_DAYS[d]).join('، ') || 'لا أيام بعد')}: ${S.tasks.some((t) => t.bookId === b.id && !isRepeat(t) && khInChain(t)) ? 'من «خطِّط»، وتُعدَّل من بطاقة مهمته فيها.' : bookGoal(b) ? 'تُحدَّد في «خطِّط» من بطاقة مهمته حين تربطها بأسبوعها.' : 'تُحدَّد في «خطِّط» حين تربطه برؤية دوره.'}</p>`}
      <label class="field"><span>الصفحات في كل مرة</span><input type="number" id="lRpages" min="1" inputmode="numeric" value="${b.rpages || ''}" placeholder="مثال: 20"></label>
    </div>`;
}

// (v148, the owner's answer «ب: يسألك») the book's year goal changed in its sheet while its tasks are in «خطِّط»: delete
// them, or keep them (and then no reading goal is made for it: its reading days are emptied, the book is in one place)
function bookKeepTasks() {
  const b = ldraft && ldraft.kind === 'book' && getBook(ldraft.id), sel = $('lGoal');
  return b && sel && bookGoal(b) && sel.value !== b.ygoal ? bookPlanTasks(b) : [];
}
function bookKeepFill() {
  const box = $('bkKeep');
  if (!box) return;
  const ts = bookKeepTasks(), k = ldraft.planKeep || '';
  box.innerHTML = ts.length ? `<div class="kh-ask"><span class="kh-al">مهامه في «خطِّط» (${ts.length}): ماذا تفعل بها؟</span><div class="seg" role="group"><button type="button" data-action="rd-keep" data-v="del" aria-pressed="${k === 'del'}">احذفها</button><button type="button" data-action="rd-keep" data-v="keep" aria-pressed="${k === 'keep'}">أبقها</button></div>
    <p class="note-text">${k === 'keep' ? 'تبقى مهامه كما كتبتها، ولا يصنع التطبيق له هدف قراءة.' : k === 'del' ? (inReadingProject({ topic: (($('lTopic') || {}).value || '').trim() }) ? 'تُحذف مهامه من «خطِّط»، وتبقى مهمته في مشروعه القرائي بأيامها.' : 'تُحذف مهامه من «خطِّط»، ويعود الكتاب هدف قراءة بأيامه في «اليوم».') : ''}</p></div>` : '';
}
document.addEventListener('change', (e) => { if (e.target.id === 'lGoal' && $('bkKeep')) bookKeepFill(); });
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action^="rd-"]');
  if (!el) return;
  const { action, v } = el.dataset;
  if (action === 'rd-day') {
    const d = Number(v);
    ldraft.rdays = ldraft.rdays.includes(d) ? ldraft.rdays.filter((x) => x !== d) : [...ldraft.rdays, d];
    el.setAttribute('aria-pressed', String(ldraft.rdays.includes(d)));
    return;
  }
  if (action === 'rd-keep') { ldraft.planKeep = v; bookKeepFill(); return; }
  if (action === 'rd-topic') { libUi.bookTopic = v; render(); return; }
  if (action === 'rd-topic-on') {
    if (topicProject(v)) return;
    const p = normalizeProject({ name: `مشروع قرائي: ${v}`, color: PROJECT_COLORS[5][0], desc: `كتب موضوع «${v}»`, topic: v });
    S.projects.push(p);
    syncReading();
    save(); render();
    toast(`صار «${v}» مشروعاً قرائياً في «المشاريع والمهام»`);
    return;
  }
  if (action === 'rd-topic-off') {
    if (!el.classList.contains('armed')) { el.classList.add('armed'); el.textContent = 'تأكيد الإيقاف'; return; }
    const p = topicProject(v);
    const moved = p ? dropReadingProject(p) : 0;
    syncReading(); save(); render();
    toast(`أُوقف المشروع القرائي. الكتب باقية كما هي${moved ? `، ومهامك الأخرى فيه صارت في «مهام عامة»` : ''}`);
  }
});
