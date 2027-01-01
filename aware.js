'use strict';
// «التقدم الشامل»: for a period (a week, a month or a year), every area the app follows gets a score
// from 0 to 100 and the facts behind it, then one overall activity index.
// The score is PROGRESS: what was done out of everything required in the WHOLE period
// (3 sessions a week → each is a third; 7 readings → each is a seventh), so day one of a week starts low and grows.
// Accuracy rules, the same everywhere:
// - nothing is called missed while its day has not ended (today, or the rest of the period);
// - nothing counts before it existed (a plan, a goal, a person, a journal) or after it ended;
// - an area with nothing to measure gets no score, only its facts (never a made-up 100% or 0%);
// - a fact is said only when it happened (no «تواصلت» without a recorded contact).

// ---------- periods ----------
function periodOf(type, key) {
  const t0 = today();
  let start, end, title, sub, prev, next;
  if (type === 'week') {
    start = weekStartOf(key || t0); end = addDays(start, 6);
    title = `أسبوع ${fmtDate(start, { day: 'numeric', month: 'long' })} – ${fmtDate(end, { day: 'numeric', month: 'long' })}`;
    sub = `${fmtHijri(start, { day: 'numeric', month: 'long' })} – ${fmtHijri(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
    prev = addDays(start, -7); next = addDays(start, 7);
    key = start;
  } else if (type === 'year') {
    const y = Number(key || t0.slice(0, 4));
    start = `${y}-01-01`; end = `${y}-12-31`;
    title = `عام ${y}`; sub = `${fmtHijri(start, { month: 'long', year: 'numeric' })} – ${fmtHijri(end, { month: 'long', year: 'numeric' })}`;
    prev = String(y - 1); next = String(y + 1); key = String(y);
  } else {
    type = 'month';
    const m = key || t0.slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    start = `${m}-01`; end = iso(new Date(y, mo, 0));
    title = parse(start).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
    const a = fmtHijri(start, { month: 'long', year: 'numeric' }), b = fmtHijri(end, { month: 'long', year: 'numeric' });
    sub = a === b ? a : `${fmtHijri(start, { month: 'long' })} – ${b}`;
    prev = iso(new Date(y, mo - 2, 1)).slice(0, 7); next = iso(new Date(y, mo, 1)).slice(0, 7);
    key = m;
  }
  const last = end < t0 ? end : t0;
  const days = [], all = [];
  for (let d = start; d <= last; d = addDays(d, 1)) days.push(d);
  for (let d = start; d <= end; d = addDays(d, 1)) all.push(d);
  const word = { week: 'الأسبوع', month: 'الشهر', year: 'العام' }[type];
  return { type, key, id: `${type[0]}:${key}`, start, end, last, days, all, title, sub, prev, next, word, current: start <= t0 && t0 <= end, future: start > t0 };
}

// 💰 a month's money is read by its plan's period (27 Oct – 26 Nov, say) from the plans of October 2026 on
// (the owner's choice, v136: «فترة الخطة، من هذا الشهر»); a month with no plan yet by the salary day, and
// before that, and with no salary day, by the calendar. A year runs from its January's start to its December's end.
const FIN_PLAN_FROM = '2026-10';
// The change of rule loses no day and counts none twice: October 2026 starts where September (by the calendar) ends.
function finMonthSpan(m) {
  if (m >= FIN_PLAN_FROM) {
    const plan = S.finPlans.find((x) => x.kind === 'month' && x.month === m) || null;
    const r = plan ? finRange(plan) : defaultRange(m);
    if (r && r.from) return { from: m === FIN_PLAN_FROM && r.from > `${m}-01` ? `${m}-01` : r.from, to: r.to, plan };
  }
  const [y, mo] = m.split('-').map(Number);
  let to = iso(new Date(y, mo, 0));
  if (addDays(to, 1).slice(0, 7) === FIN_PLAN_FROM) { const f = finMonthSpan(FIN_PLAN_FROM).from; if (f <= to) to = addDays(f, -1); }
  return { from: `${m}-01`, to, plan: null };
}
function finSpan(P) {
  if (P.type === 'month') return finMonthSpan(P.key);
  if (P.type === 'year') return { from: finMonthSpan(`${P.key}-01`).from, to: finMonthSpan(`${P.key}-12`).to };
  return { from: P.start, to: P.end };
}
const finSpanLabel = (r) => `من ${fmtDate(r.from, { day: 'numeric', month: 'long', ...(r.from.slice(0, 4) !== r.to.slice(0, 4) ? { year: 'numeric' } : {}) })} إلى ${fmtDate(r.to, { day: 'numeric', month: 'long', year: 'numeric' })}`;

const pctOf = (a, b) => (b ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : null);
const dayOfTs = (ts) => (ts ? iso(new Date(ts)) : '');
// pages read in a period, day by day, from the book's log only: what was really read. A day's entry
// knows the page it started from («from», since v46), else the entry before it; the very first page
// recorded is where tracking began, not pages read. (Planned pages never count: since v64 a session
// moves the book only by the pages written after it.)
function pagesIn(b, from, to) {
  const log = (b.log || []).slice().sort((a, c) => a.d.localeCompare(c.d));
  let n = 0;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.d < from || e.d > to) continue;
    if (Number.isFinite(e.from)) n += Math.max(0, e.p - e.from);
    else if (i > 0) n += Math.max(0, e.p - log[i - 1].p);
  }
  return n;
}
// progress of a recurring goal over the whole period: every time it is due counts as an equal share;
// a counted goal (8 cups) gives part of its share for part of the count
const oneDec = (x) => Math.round(x * 10) / 10;
function goalRun(t, P) {
  let total = 0, hit = 0, left = 0;
  for (const d of P.all) {
    // a day done though not (or no longer) scheduled, after its days were edited, still counts as done
    if (!reqOn(t, d)) { if (t.completions[d]) { total++; hit++; } continue; }
    total++;
    if (t.completions[d]) hit++;
    else if (t.target > 1 && t.counts && t.counts[d]) hit += Math.min(1, t.counts[d] / t.target);
    if (d >= today() && !t.completions[d]) left++;
  }
  return { total, hit: oneDec(hit), left };
}
// a page's name as the user set it in «رتّب الصفحات ولوّنها», so the report says what the page says
const pageLook = (tab, name, icon) => { const lk = typeof lookOf === 'function' ? lookOf(tab) : {}; return { title: lk.name || name, icon: lk.emoji || icon }; };

// Each area: its DETAILS (every item, one line each) and then its TOTALS (facts), and a score.
function awareStats(P) {
  if (typeof P === 'string') P = periodOf('month', P);
  const { start, last, days, all, end } = P;
  const inAll = (d) => !!d && d >= start && d <= end;
  const leftTxt = (n) => (P.current && n ? ` | بقي ${n}` : '');
  const t0 = today();
  const inP = (d) => !!d && d >= start && d <= last;
  const dS = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
  const pc = (a, b) => (b ? ` (${pctOf(a, b)}٪)` : '');
  const A = [];
  const add = (key, look, tab, score, facts, detail = []) => { facts = facts.filter(Boolean); detail = detail.filter(Boolean); if (facts.length || detail.length) A.push({ key, icon: look.icon, title: look.title, tab, score, facts, detail }); };
  const list = (xs, n = 12) => (xs.length > n ? `${xs.slice(0, n).join('، ')}، و${xs.length - n} غيرها` : xs.join('، '));

  // ✅ المهام: those due in the period (a task due today counts once done), plus what was done anyway
  // a reading project's book task is counted under the books, not here
  const due = S.tasks.filter((t) => !isGoal(t) && !t.bookId && inAll(t.due)).sort((a, b) => a.due.localeCompare(b.due));
  // done in the period: a task finished after a past period ended was not done in it
  const doneBy = (t) => t.done && (!t.doneAt || dayOfTs(t.doneAt) <= last);
  const doneDue = due.filter(doneBy);
  const doneAll = S.tasks.filter((t) => !isGoal(t) && !t.bookId && t.done && inP(dayOfTs(t.doneAt)));
  const extraT = doneAll.filter((t) => !due.includes(t)).sort((a, b) => a.doneAt - b.doneAt);
  const missed = due.filter((t) => !doneBy(t) && t.due < t0);
  const stepsBy = S.tasks.map((t) => ({ t, n: t.subtasks.filter((s) => s.done && inP(dayOfTs(s.doneAt))).length })).filter((x) => x.n);
  const steps = sum(stepsBy, (x) => x.n);
  const lateNow = P.current ? S.tasks.filter((t) => !isGoal(t) && !t.bookId && !t.done && t.due && t.due < t0).length : 0;
  const closed = closedDays().filter(inP).length;
  // the week's reviews in «خطِّط» (plan.js, v97): a week counts in the period it ends in or overlaps
  const wkReviews = S.weeks.filter((w) => w.review && w.id >= addDays(start, -6) && w.id <= last).sort((a, b) => a.id.localeCompare(b.id));
  // a project's recurring task is a task (v143): its days asked in the period and those done
  // (a book's day task counts in «الكتب» as its reading sessions, not here)
  const pTasks = S.tasks.filter((t) => khProjTask(t) && !bookOfPlanTask(t)).map((t) => ({ t, ...goalRun(t, P) })).filter((g) => g.total);
  const pT = sum(pTasks, (g) => g.total), pH = oneDec(sum(pTasks, (g) => g.hit));
  const tState = (t) => (t.done ? `✓ أنجزتها${t.doneAt ? ` ${dS(dayOfTs(t.doneAt))}` : ''}` : t.due < t0 ? '✗ لم تُنجز' : t.due === t0 ? 'موعدها اليوم' : 'لم يحن موعدها');
  add('tasks', { title: 'المهام', icon: '✅' }, 'tasks', pctOf(doneDue.length + pH, due.length + pT), [
    due.length && `أنجزت ${doneDue.length} من ${plural(due.length, 'مهمة واحدة', 'مهمتين', 'مهام', 'مهمة')} موعدها في هذا ${P.word}${pc(doneDue.length, due.length)}${leftTxt(due.filter((t) => !t.done && t.due >= t0).length)}`,
    missed.length && `لم تُنجز ${plural(missed.length, 'مهمة واحدة', 'مهمتين', 'مهام', 'مهمة')} فات موعدها`,
    pT && `المهام المتكررة في مشاريعك: أنجزت ${pH || 'صفر'} من ${plural(pT, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}${pc(pH, pT)}${leftTxt(sum(pTasks, (g) => g.left))}`,
    extraT.length && `وأنجزت ${plural(extraT.length, 'مهمة أخرى', 'مهمتين أخريين', 'مهام أخرى', 'مهمة أخرى')} بلا موعد أو موعدها قبل ${P.word}`,
    doneAll.length && `مجموع ما أنجزته من المهام في هذا ${P.word}: ${doneAll.length}`,
    steps && `أتممت ${plural(steps, 'خطوة واحدة', 'خطوتين', 'خطوات', 'خطوة')} من خطوات المهام`,
    lateNow && `${plural(lateNow, 'مهمة متأخرة', 'مهمتان متأخرتان', 'مهام متأخرة', 'مهمة متأخرة')} الآن`,
    closed && `أغلقت يومك ${plural(closed, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} من ${days.filter((d) => d < t0 || closedDays().includes(d)).length}`,
    wkReviews.length && `راجعت أسبوعك ${plural(wkReviews.length, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} (إنجاز الأسبوع: ${wkReviews.map((w) => (w.review.pct === null ? 'بلا بنود' : `${w.review.pct}٪`)).join('، ')})`,
  ], [
    ...due.map((t) => `${t.title} (موعدها ${dS(t.due)}): ${tState(t)}`),
    ...pTasks.map((g) => `${g.t.title} (${khDaysText(g.t)}): أنجزتها ${g.hit || 'صفر'} من ${plural(g.total, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}`),
    ...extraT.map((t) => `${t.title} (${t.due ? `موعدها كان ${dS(t.due)}` : 'بلا موعد'}): ✓ أنجزتها ${dS(dayOfTs(t.doneAt))}`),
    ...stepsBy.map((x) => `خطوات «${x.t.title}»: أتممت ${x.n}`),
    ...wkReviews.map((w) => `مراجعة أسبوع ${dS(w.id)}: الإنجاز ${w.review.pct === null ? 'بلا بنود' : `${w.review.pct}٪`}${w.review.moved ? ` | نقلت ${w.review.moved} إلى الأسبوع التالي` : ''}${w.review.dropped.length ? ` | ألغيت: ${w.review.dropped.join('، ')}` : ''}${w.review.worked ? ` | ما نجح: ${w.review.worked}` : ''}${w.review.missed ? ` | ما لم ينجح: ${w.review.missed}` : ''}${w.review.change ? ` | ما أغيّره: ${w.review.change}` : ''}`),
  ]);

  // 🎯 الأهداف المتكررة (غير العادات وأهداف القراءة) والأهداف لمرة واحدة
  // (a science's task is counted in «الدراسة», by its lessons and reviews, v137)
  const goals = S.tasks.filter((t) => isRepeat(t) && !isHabit(t) && !t.bookId && !t.sciId && !khProjTask(t) && !bookOfPlanTask(t)).map((t) => ({ t, ...goalRun(t, P) })).filter((g) => g.total);
  const gT = sum(goals, (g) => g.total), gH = oneDec(sum(goals, (g) => g.hit));
  const onceAll = S.tasks.filter((t) => isGoal(t) && !isRepeat(t) && ((t.done && inP(dayOfTs(t.doneAt))) || inAll(t.due)));
  // (achieved after the period ended: not achieved in it, as for tasks)
  const onceDone = onceAll.filter(doneBy);
  const onceState = (t) => (doneBy(t) ? `✓ تحقق${t.doneAt ? ` ${dS(dayOfTs(t.doneAt))}` : ''}` : t.target > 1 ? `${countOn(t, t0)} من ${t.target}${t.unit ? ` ${t.unit}` : ''}` : t.due && t.due < t0 ? '✗ لم يتحقق' : 'لم يتحقق بعد');
  // «خطِّط» (plan.js, v98): its week goals in the weeks that start in the period, its month goals in the months that
  // start in it (each asked for while its number is not reached), and what was kept in «سجل حياتي». Facts only
  const kWeeks = khWeekStarts(start, addDays(end, 1)), kMonths = [];
  for (let m = khMoStart(start); m <= end; m = khMoNext(m)) if (m >= start) kMonths.push(m);
  const kgRun = (g, list, done, need) => { const xs = list.filter((x) => done(g, x) || need(g, x)); return { g, n: xs.length, d: xs.filter((x) => done(g, x)).length }; };
  // (a week goal with no task asked of it that week, fixed or any day of the week, is not counted in it: nothing was asked)
  const wgAsked = (g, k) => wgActive(g, k) && kgTasks(g).some((t) => (isRepeat(t) ? khDays(k).some((d) => khPlannedOn(t, d)) : t.due >= k && t.due <= addDays(k, 6)));
  const wgRun = S.kgoals.filter((g) => g.level === 'week').map((g) => kgRun(g, kWeeks, wgDone, wgAsked)).filter((x) => x.n);
  const mgRun = S.kgoals.filter((g) => g.level === 'month').map((g) => kgRun(g, kMonths, mgDone, mgActive)).filter((x) => x.n);
  const lifeN = khLifeRec(start, addDays(end, 1)).length;
  add('goals', { title: 'الأهداف', icon: '🎯' }, 'plan', pctOf(gH, gT), [
    gT && `أنجزت ${gH || 'صفر'} من ${plural(gT, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} لأهدافك المتكررة${pc(gH, gT)}${leftTxt(sum(goals, (g) => g.left))}`,
    onceAll.length && `الأهداف لمرة واحدة: تحقق ${onceDone.length} من ${onceAll.length}`,
    wgRun.length && `أهداف أسابيعك: ${sum(wgRun, (x) => x.d) ? `تحقّق ${sum(wgRun, (x) => x.d)} من ${sum(wgRun, (x) => x.n)}` : `لم يتحقق بعد أي منها (${sum(wgRun, (x) => x.n)})`}`,
    mgRun.length && `أهداف أشهرك: ${sum(mgRun, (x) => x.d) ? `تحقّق ${sum(mgRun, (x) => x.d)} من ${sum(mgRun, (x) => x.n)}` : `لم يتحقق بعد أي منها (${sum(mgRun, (x) => x.n)})`}`,
    lifeN && `أضفت إلى سجل حياتي: ${lifeN}`,
  ], [
    ...goals.map((g) => `«${g.t.title}»: ${g.hit || 'صفر'} من ${plural(g.total, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}${pc(g.hit, g.total)}${leftTxt(g.left)}`),
    ...onceAll.map((t) => `«${t.title}»${t.due ? ` (موعده ${dS(t.due)})` : ''}: ${onceState(t)}`),
    ...wgRun.map((x) => `هدف الأسبوع «${x.g.text}»: ${x.d ? `تحقّق في ${x.d} من ${plural(x.n, 'أسبوع واحد', 'أسبوعين', 'أسابيع', 'أسبوعاً')}` : x.n === 1 ? 'لم يتحقق بعد' : `لم يتحقق بعد في أي أسبوع من ${plural(x.n, 'أسبوع واحد', 'أسبوعين', 'أسابيع', 'أسبوعاً')}`}`),
    ...mgRun.map((x) => `هدف الشهر «${x.g.text}»: ${x.d ? `تحقّق في ${x.d} من ${plural(x.n, 'شهر واحد', 'شهرين', 'أشهر', 'شهراً')}` : x.n === 1 ? 'لم يتحقق بعد' : `لم يتحقق بعد في أي شهر من ${plural(x.n, 'شهر واحد', 'شهرين', 'أشهر', 'شهراً')}`}`),
  ]);

  // v334 (his ask: «حتى في الإحصائية يظهر الالتزام بالحد الأدنى»): the tasks with a minimum, every time asked in the
  // period up to its last day (today counts only once done, as everywhere here), the minimum kept and the maximum reached
  // (v341, the same measure as the goals above, as he chose: every time asked in the whole period, and what is left of it
  // while it lasts; the advisor's note: «المقامات تختلف للبند الواحد بين الأقسام… يلزم أن يوحَّد معيار الحساب»)
  const mmRows = S.tasks.filter((t) => hasMin(t) && !t.left).map((t) => {
    let need = 0, lo = 0, hi = 0, left = 0;
    if (isRepeat(t)) {
      for (const d of P.all) {
        if (!reqOn(t, d) && !t.completions[d]) continue;
        need++;
        if (t.completions[d]) { lo++; if (fullOn(t, d)) hi++; } else if (d >= t0) left++;
      }
    } else if (t.due && P.all.includes(t.due)) { need = 1; lo = doneBy(t) ? 1 : 0; hi = lo && fullOn(t, t.due) ? 1 : 0; left = !lo && t.due >= t0 ? 1 : 0; }
    return { t, need, lo, hi, left };
  }).filter((x) => x.need);
  const mmN = sum(mmRows, (x) => x.need), mmL = sum(mmRows, (x) => x.lo), mmH = sum(mmRows, (x) => x.hi);
  add('minmax', { title: 'الحد الأدنى والأعلى', icon: '🎚' }, 'plan', null, [
    mmN && `التزمت بالحد الأدنى في ${mmL || 'صفر'} من ${plural(mmN, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}${pc(mmL, mmN)}${leftTxt(sum(mmRows, (x) => x.left))}`,
    mmN && `وبلغت الحد الأعلى في ${mmH || 'صفر'} منها${pc(mmH, mmN)}`,
  ], mmRows.map((x) => `«${x.t.title}» (الأدنى: ${isCounted(x.t) ? minN(x.t) : x.t.min}${x.t.max ? ` | الأعلى: ${x.t.max}` : ''}): الأدنى ${x.lo || 'صفر'} من ${plural(x.need, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} | الأعلى ${x.hi || 'صفر'}${leftTxt(x.left)}`));

  // 🌱 بناء العادات
  const habits = S.tasks.filter((t) => isHabit(t)).map((t) => ({ t, ...goalRun(t, P) })).filter((h) => h.total);
  const hT = sum(habits, (h) => h.total), hH = oneDec(sum(habits, (h) => h.hit));
  add('habits', { title: 'بناء العادات', icon: '🌱' }, 'habits', pctOf(hH, hT), [
    hT && `أدّيت ${hH || 'صفر'} من ${plural(hT, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} لعاداتك${pc(hH, hT)}${leftTxt(sum(habits, (h) => h.left))}`,
  ], habits.map((h) => `«${h.t.title}»: ${h.hit || 'صفر'} من ${plural(h.total, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}${pc(h.hit, h.total)} | قوتها ${habitStats(h.t, last).strength}٪`));

  // 🚭 عادات أتركها: clean days over the days it was being left in the period
  const qScores = [], qDetail = [];
  let qClean = 0, qPast = 0, qSlips = 0;
  for (const q of S.quits) {
    const from = dayOfTs(q.start) > start ? dayOfTs(q.start) : start;
    const to = q.doneAt && q.doneAt < end ? q.doneAt : end;
    const span = all.filter((d) => d >= from && d <= to).length;
    const past = days.filter((d) => d >= from && d <= to).length;
    if (!span || !past) continue;
    const sl = q.slips.filter((s) => { const d = dayOfTs(s.at); return inP(d) && d >= from && d <= to; });
    const bad = new Set(sl.map((s) => dayOfTs(s.at))).size;
    qScores.push(pctOf(past - bad, span));
    qClean += past - bad; qPast += past; qSlips += sl.length;
    qDetail.push(`«${q.title}»: ${past - bad ? daysWord(past - bad) : 'لا يوم'} بلا زلّة من ${past}${sl.length ? ` | ${plural(sl.length, 'زلّة واحدة', 'زلّتان', 'زلّات', 'زلّة')} (دوافعها: ${list(sl.map((s) => s.trigger || 'غير محدد'))})` : ''}`);
  }
  add('quits', { title: 'عادات أتركها', icon: '🚭' }, 'habits', qScores.length ? Math.round(sum(qScores, (x) => x) / qScores.length) : null, [
    qPast && `أيام بلا زلّة: ${qClean} من ${qPast}${qSlips ? ` | ${plural(qSlips, 'زلّة واحدة', 'زلّتان', 'زلّات', 'زلّة')}` : ''}`,
  ], qDetail);

  // 📖 الحفظ: measured in the plan's own units (verses, lines, abyat), as on the memorisation page:
  // what was memorised in the period against the portions due on its days (never more than was left to learn)
  const hPlans = [], byType = {};
  let hReq = 0, hDone = 0;
  // after «حفظت» and «من»: «آيتين» not «آيتان»
  const uw = (type, n) => (!n ? 'صفر' : n === 2 ? { quran: 'آيتين', poem: 'بيتين' }[type] || 'سطرين' : unitWord(type, n));
  for (const p of S.hplans) {
    const total = planUnits(p).length;
    const before = sum(Object.entries(p.log).filter(([d]) => d < start), ([, n]) => Number(n) || 0);
    let due = 0, dueLeft = 0, days = 0, daysDone = 0, done = 0;
    for (const d of all) {
      const n = Number(p.log[d]) || 0;
      if (d <= last) { done += n; if (n) daysDone++; }
      if (d < dayOfTs(p.created) || (p.doneAt && d > p.doneAt) || !hpDayOn(p, d, true)) continue; // (a plan in «خطِّط»: its tasks' days there, v142)
      days++; due += p.portion; if (d >= t0 && !(d === t0 && n)) dueLeft += p.portion;
    }
    const req = Math.max(0, Math.min(due, total - before));
    if (!req && !done) continue;
    const left = Math.max(0, Math.min(dueLeft, req - done));
    hReq += req; hDone += Math.min(done, req || done);
    const t = byType[p.type] || (byType[p.type] = { req: 0, done: 0, left: 0 });
    t.req += req; t.done += done; t.left += left;
    hPlans.push(`«${p.title}»: حفظت ${uw(p.type, done)} من ${uw(p.type, req)} مقررة${pc(Math.min(done, req), req)}${daysDone ? ` | في ${plural(daysDone, 'يوم واحد', 'يومين', 'أيام', 'يوماً')}` : ''}${leftTxt(left ? unitWord(p.type, left) : 0)}`);
  }
  const reviewsBy = S.hifz.map((h) => ({ h, n: (h.hist || []).filter(inP).length })).filter((x) => x.n);
  const reviews = sum(reviewsBy, (x) => x.n);
  const learned = S.hifz.filter((h) => inP(h.learnedAt));
  // memorised outside any plan (a text added by itself)
  const loose = learned.filter((h) => !h.planId || !getPlan(h.planId));
  const looseBy = {};
  for (const h of loose) looseBy[h.type] = (looseBy[h.type] || 0) + parsePoemLen(h);
  add('hifz', pageLook('hifz', 'الحفظ', '📖'), 'hifz', hReq ? pctOf(hDone, hReq) : null, [
    ...Object.entries(byType).map(([type, x]) => `حفظت ${uw(type, x.done)} من ${uw(type, x.req)} مقررة في هذا ${P.word}${pc(Math.min(x.done, x.req), x.req)}${leftTxt(x.left ? unitWord(type, x.left) : 0)}`),
    ...Object.entries(looseBy).map(([type, n]) => `وحفظت خارج الخطط: ${uw(type, n)}`),
    reviews && `راجعت ${plural(reviews, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}`,
  ], [...hPlans, ...learned.map((h) => `حفظت «${hzTitle(h)}»: ${uw(h.type, parsePoemLen(h))} (${dS(h.learnedAt)})`), ...reviewsBy.map((x) => `راجعت «${hzTitle(x.h)}»: ${plural(x.n, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}`)]);

  // 🎓 الدراسة: lessons completed in the period against the lessons due on its study days (never more than
  // were left in the approved textbook when the period began), and the reviews done
  const stRows = [], stDetail = [];
  let stReq = 0, stDone = 0, stRv = 0;
  const stQa = [], stPrev = P.prev ? periodOf(P.type, P.prev) : { start: '9999', end: '' };
  for (const s of S.study) {
    const b = sciBook(s), lessons = s.books.flatMap((x) => x.lessons);
    const doneIn = lessons.filter((l) => inP(l.completedAt));
    const rvIn = lessons.map((l) => ({ l, n: l.rvLog.filter(inP).length })).filter((x) => x.n);
    let req = 0, left = 0;
    if (b) {
      const leftAtStart = b.lessons.filter((l) => !l.completedAt || l.completedAt >= start).length;
      const doneToday = b.lessons.filter((l) => l.completedAt === t0).length;
      let dueN = 0, dueLeft = 0;
      for (const d of all) {
        if (d < dayOfTs(s.created) || !sciStudyOn(s, d, true)) continue; // (a science in «خطِّط»: its tasks' days there, v141)
        dueN += s.per;
        if (d > t0) dueLeft += s.per; else if (d === t0) dueLeft += Math.max(0, s.per - doneToday);
      }
      req = Math.min(dueN, leftAtStart);
      left = Math.max(0, Math.min(dueLeft, req - doneIn.length));
    }
    if (req || doneIn.length || rvIn.length) {
      stReq += req; stDone += Math.min(doneIn.length, req || doneIn.length);
      const rv = sum(rvIn, (x) => x.n); stRv += rv;
      stRows.push(`${s.name}${b ? ` («${b.title}»)` : ''}: ${req ? `الدروس المقررة ${req}، أتممت منها ${doneIn.length || 'صفر'}${pc(Math.min(doneIn.length, req), req)}` : `أتممت ${plural(doneIn.length, 'درساً واحداً', 'درسين', 'دروس', 'درساً')}`}${rv ? ` | راجعت ${plural(rv, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}` : ''}${leftTxt(left ? plural(left, 'درس واحد', 'درسان', 'دروس', 'درساً') : 0)}`);
      stDetail.push(...doneIn.map((l) => `${s.name}: أتممت «${l.title}» (${dS(l.completedAt)})`), ...rvIn.map((x) => `${s.name}: راجعت «${x.l.title}» ${plural(x.n, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}`));
    }
    // tests: the attempts in the period, their average score, and against the period before
    const qa = s.quizzes.flatMap((z) => z.attempts.filter((x) => inP(x.d) && x.total).map((x) => ({ z, a: x })));
    const qNew = s.quizzes.filter((z) => inP(dayOfTs(z.created)));
    if (qa.length) {
      // an attempt whose written answers still wait for a judgement has no score yet: it is not counted as zero
      const qd = qa.filter((x) => !qzPend(x.a)), wait = qa.length - qd.length;
      const avg = qd.length ? Math.round(sum(qd, (x) => qzPct(x.a)) / qd.length) : null;
      const pa = s.quizzes.flatMap((z) => z.attempts.filter((x) => x.total && !qzPend(x) && x.d >= stPrev.start && x.d <= stPrev.end));
      const prev = pa.length ? Math.round(sum(pa, (x) => qzPct(x)) / pa.length) : null;
      const byTime = qd.slice().sort((x, y) => x.a.at - y.a.at), f0 = byTime.length && qzPct(byTime[0].a), f1 = byTime.length && qzPct(byTime[byTime.length - 1].a);
      const k = new Set(qa.map((x) => x.z.id)).size, dlt = prev === null || avg === null ? 0 : avg - prev;
      stQa.push(...qa);
      stRows.push(`اختبارات ${s.name}: ${plural(qa.length, 'محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة')} في ${plural(k, 'اختبار واحد', 'اختبارين', 'اختبارات', 'اختباراً')}${avg === null ? '' : ` | متوسط درجاتك: ${avg}٪${prev !== null ? ` | مقارنة بـ${P.word} السابق (${prev}٪): ${dlt ? `${dlt > 0 ? '▲' : '▼'} ${Math.abs(dlt)} ${Math.abs(dlt) === 1 ? 'نقطة' : 'نقاط'}` : 'بلا تغيّر'}` : qd.length > 1 ? ` | من ${f0}٪ في أول محاولة إلى ${f1}٪ في آخرها` : ''}`}${wait ? ` | تنتظر حكمك: ${plural(wait, 'محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة')}` : ''}`);
    }
    if (qNew.length) stRows.push(`أضفت ${plural(qNew.length, 'اختباراً واحداً', 'اختبارين', 'اختبارات', 'اختباراً')} في ${s.name}`);
    stDetail.push(...qa.sort((x, y) => x.a.at - y.a.at).map((x) => `${s.name}: حللت «${x.z.title}»: ${qzPend(x.a) ? 'تنتظر حكمك على إجاباتها النصية' : `${qzNum(x.a.score)} من ${x.a.total} (${qzPct(x.a)}٪)`} (${dS(x.a.d)})`));
  }
  add('study', pageLook('study', 'الدراسة', '🎓'), 'study', stReq ? pctOf(stDone, stReq) : null, [
    ...stRows,
    S.study.filter((s) => s.quizzes.some((z) => z.attempts.some((x) => inP(x.d)))).length > 1 && `مجموع الاختبارات: ${plural(stQa.length, 'محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة')}${stQa.some((x) => !qzPend(x.a)) ? ` | متوسط درجاتك: ${Math.round(sum(stQa.filter((x) => !qzPend(x.a)), (x) => qzPct(x.a)) / stQa.filter((x) => !qzPend(x.a)).length)}٪` : ''}`,
    stRv && stRows.length > 1 && `مجموع المراجعات: ${plural(stRv, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}`,
    P.current && studyDue().length && `للمراجعة الآن: ${plural(studyDue().length, 'درس واحد', 'درسان', 'دروس', 'درساً')}`,
  ], stDetail);

  // 📚 الكتب: measured in pages, as on the books page: the pages really read in the period against the pages
  // planned on its reading days (never more than was left of the book); sessions, finished books, benefits, recall
  const per = new Map();
  const acc = (id) => { if (!per.has(id)) per.set(id, { s: 0, h: 0, left: 0, plan: 0, planLeft: 0 }); return per.get(id); };
  for (const g of S.tasks.filter((t) => t.bookId && isRepeat(t))) {
    const r = goalRun(g, P); const x = acc(g.bookId); x.s += r.total; x.h += r.hit; x.left += r.left;
    for (const d of all) if (occursOn(g, d)) { x.plan += g.target; if (d >= t0 && !g.completions[d]) x.planLeft += g.target; }
  }
  // a book's day tasks in «خطِّط» (its reading project or its year goal): each day done is a session, its pages the book's pages each time
  for (const g of S.tasks.filter((t) => isRepeat(t) && !t.bookId && !t.sciId)) {
    const b = bookOfPlanTask(g); if (!b) continue;
    const r = goalRun(g, P); const x = acc(b.id); x.s += r.total; x.h += r.hit; x.left += r.left;
    for (const d of all) if (occursOn(g, d)) { x.plan += b.rpages || 0; if (d >= t0 && !g.completions[d]) x.planLeft += b.rpages || 0; }
  }
  for (const t of S.tasks.filter((x) => x.bookId && !isRepeat(x) && x.projectId)) {
    const b = getBook(t.bookId); if (!b) continue;
    const x = acc(b.id);
    // only while the book is being read: from when its task (or its reading) began until it was finished;
    // a book still waiting to be read has no reading days yet (a session it holds still counts)
    const from = b.start && b.start > dayOfTs(t.created) ? b.start : dayOfTs(t.created);
    const until0 = b.status === 'read' ? (b.end || dayOfTs(t.doneAt) || '') : b.status === 'reading' ? '9999' : '';
    // a task that left its project (closed with its sessions) asked for nothing after that day
    const until = t.left && until0 >= t.left ? addDays(t.left, -1) : until0; // (from that day its new goal or project asks for it)
    for (const d of all) {
      if (t.completions[d]) { x.s++; x.h++; continue; }
      if (!b.rdays.length || !b.rpages || d < from || !until || d > until || !b.rdays.includes(parse(d).getDay())) continue;
      x.s++; x.plan += b.rpages; if (d >= t0) { x.left++; x.planLeft += b.rpages; }
    }
  }
  const pw = (n) => (n ? plural(n, 'صفحة واحدة', 'صفحتين', 'صفحات', 'صفحة') : 'صفر');
  let rS = 0, rH = 0, pages = 0, rReq = 0, rDone = 0, rLeftP = 0, rPg = 0; // rPg: the pages read of the books that had pages planned
  const bookLines = [];
  for (const b of S.books) {
    const x = per.get(b.id) || { s: 0, h: 0, left: 0, plan: 0, planLeft: 0 };
    const pg = pagesIn(b, start, last);
    const fin = b.status === 'read' && inP(b.end);
    // what was left of the book when the period began caps what could be asked of it
    const leftAtStart = b.pages ? Math.max(0, b.pages - Math.max(0, (b.page || 0) - pagesIn(b, start, '9999-12-31'))) : x.plan;
    // and the page it reached is the page it was on when the period ended
    const pageThen = P.current ? b.page : ((b.log || []).filter((e) => e.d <= last).sort((a, c) => a.d.localeCompare(c.d)).pop() || {}).p || 0;
    const req = Math.min(x.plan, leftAtStart);
    const lp = Math.max(0, Math.min(x.planLeft, req - pg));
    rS += x.s; rH += x.h; pages += pg; rReq += req; rDone += Math.min(pg, req); rLeftP += lp; if (req) rPg += pg;
    if (!x.s && !pg && !fin) continue;
    bookLines.push(`«${b.title}»: ${[
      req ? `قرأت ${pw(pg)} من ${pw(req)} مقررة${pc(Math.min(pg, req), req)}${leftTxt(lp ? pw(lp) : 0)}` : pg ? `قرأت ${pw(pg)}` : 'لم تسجّل صفحات',
      x.s && `الجلسات: ${x.h} من ${x.s}`,
      pageThen && !fin ? `وصلت صفحة ${pageThen}${b.pages ? ` من ${b.pages}` : ''}` : '',
      fin && `✓ أنهيته ${dS(b.end)}`,
    ].filter(Boolean).join(' | ')}`);
  }
  const finished = S.books.filter((b) => b.status === 'read' && inP(b.end));
  const bens = S.benefits.filter((f) => inP(dayOfTs(f.created)));
  const kuns = S.kunnasha.filter((k) => inP(dayOfTs(k.created)));
  const recallsBy = S.books.map((b) => ({ b, es: b.rvLog.filter((e) => inP(e.d)) })).filter((x) => x.es.length);
  const recalls = sum(recallsBy, (x) => x.es.length);
  const pendingRecall = S.books.filter((b) => b.rv && b.status === 'read' && b.rvDue && b.rvDue <= end).length;
  add('books', pageLook('books', 'الكتب', '📚'), 'books', rReq ? pctOf(rDone, rReq) : null, [
    rReq ? `قرأت ${pages > rPg ? `${pw(pages)}، منها ${pw(rPg)}` : pw(pages)} من ${pw(rReq)} مقررة في هذا ${P.word}${pc(rDone, rReq)}${leftTxt(rLeftP ? pw(rLeftP) : 0)}` : pages ? `قرأت ${pw(pages)}` : '',
    rS && `جلسات القراءة: ${rH} من ${rS}`,
    finished.length && `أنهيت ${plural(finished.length, 'كتاباً واحداً', 'كتابين', 'كتب', 'كتاباً')}`,
    bens.length && `سجّلت ${plural(bens.length, 'فائدة واحدة', 'فائدتين', 'فوائد', 'فائدة')}`,
    kuns.length && `كتبت في كناشة القراءة: ${kuns.length}`,
    recalls && `استذكرت ${plural(recalls, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}`,
    pendingRecall && `ينتظر الاستذكار: ${plural(pendingRecall, 'كتاب واحد', 'كتابان', 'كتب', 'كتاباً')}`,
  ], [...bookLines, ...bens.map((f) => `فائدة: ${f.title || excerpt(f.text || f.lesson, 50)}${f.book ? ` («${f.book}»)` : ''}`), ...kuns.map((k) => `كناشة: ${k.title || excerpt(k.text, 50)}`), ...recallsBy.map((x) => `استذكرت «${x.b.title}» (${x.es.map((e) => dS(e.d)).join('، ')})`)]);

  // 📔 يومياتي: days written since the first entry (today only once written)
  const written = new Set(S.journal.filter((j) => !jEmpty(j)).map((j) => j.date));
  const first = [...written].sort()[0];
  const jDays = first ? all.filter((d) => d >= first) : [];
  const jHit = jDays.filter((d) => written.has(d)).length;
  const jPast = jDays.filter((d) => d < t0 || written.has(d));
  const moods = S.journal.filter((j) => inP(j.date) && j.mood).map((j) => j.mood);
  let jDetail = [];
  if (P.type === 'year') {
    const byM = {};
    for (const d of jPast) { const m = d.slice(0, 7); byM[m] = byM[m] || [0, 0]; byM[m][1]++; if (written.has(d)) byM[m][0]++; }
    jDetail = Object.entries(byM).map(([m, [w, n]]) => `${monthName(m)}: كتبت في ${w} من ${n}`);
  } else {
    const w = jPast.filter((d) => written.has(d)), miss = jPast.filter((d) => !written.has(d));
    jDetail = [w.length && `كتبت: ${w.map(dS).join('، ')}`, miss.length && `لم تكتب: ${miss.map(dS).join('، ')}`];
  }
  add('journal', pageLook('journal', 'يومياتي وتأملاتي', '📔'), 'journal', jDays.length ? pctOf(jHit, jDays.length) : null, [
    jDays.length && `${jHit ? `كتبت في ${plural(jHit, 'يوم واحد', 'يومين', 'أيام', 'يوماً')}` : 'لم تكتب في أي يوم'} من ${jDays.length}${pc(jHit, jDays.length)}${leftTxt(jDays.filter((d) => d >= t0 && !written.has(d)).length)}`,
    moods.length && `متوسط مزاجك: ${MOODS[Math.round(moods.reduce((a, b) => a + b, 0) / moods.length) - 1].join(' ')}`,
  ], jDetail);

  // 💞 الأحبّة: contacts actually recorded; expected ones by each person's rhythm since they were added
  let exp = 0, got = 0, nContacts = 0;
  const never = [], overdue = [], pLines = [];
  for (const p of S.people) {
    const cs = p.contacts.filter((c) => inP(c.d));
    nContacts += cs.length;
    let e = 0;
    if (p.every) {
      const from = dayOfTs(p.created) > start ? dayOfTs(p.created) : start;
      e = Math.floor(all.filter((d) => d >= from).length / p.every);
      if (e) { exp += e; got += Math.min(cs.length, e); }
      if (!p.contacts.length && dayOfTs(p.created) <= last && daysBetween(dayOfTs(p.created), last) >= p.every) never.push(p.name);
      else if (p.contacts.length) { const lc = p.contacts.filter((c) => c.d <= last).reduce((a, c) => (c.d > a ? c.d : a), ''); if (lc && daysBetween(lc, last) > p.every) overdue.push(p.name); }
    }
    if (cs.length || e) pLines.push(`${p.name}: ${cs.length ? `تواصلت ${plural(cs.length, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} (${cs.map((c) => dS(c.d)).join('، ')})` : 'لم تتواصل'}${e ? ` | المطلوب ${e}` : ''}`);
  }
  const whom = new Set(S.people.filter((p) => p.contacts.some((c) => inP(c.d))).map((p) => p.name));
  add('people', pageLook('people', 'الأحبّة', '💞'), 'people', exp ? pctOf(got, exp) : null, [
    nContacts ? `تواصلت ${plural(nContacts, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} مع ${plural(whom.size, 'شخص واحد', 'شخصين', 'أشخاص', 'شخصاً')}` : (S.people.some((p) => dayOfTs(p.created) <= last) ? `لم تسجّل أي تواصل في هذا ${P.word}` : ''), // only once someone was added by then
    exp && `صلات في وقتها: ${got} من ${exp}${pc(got, exp)}`,
    overdue.length && `فات موعد صلة: ${list(overdue, 5)}`,
    never.length && `لم تتواصل بعد مع: ${list(never, 5)}`,
  ], pLines);

  // ⚖️ سجل القرارات
  const made = S.decisions.filter((x) => inP(x.date));
  const dueRev = S.decisions.filter((x) => x.status === 'decided' && x.reviewAt && x.reviewAt >= start && x.reviewAt <= end);
  const revd = dueRev.filter((x) => x.reviewedAt).length;
  const logged = (type) => S.decisions.flatMap((x) => (x.history || []).filter((h) => h.type === type && inP(h.at)).map((h) => ({ x, h })));
  const adopted = logged('decided'), deferred = logged('postponed'), dropped = logged('cancelled');
  add('decisions', pageLook('decisions', 'سجل القرارات', '⚖️'), 'decisions', pctOf(revd, dueRev.length), [
    made.length && `سجّلت ${plural(made.length, 'قراراً واحداً', 'قرارين', 'قرارات', 'قراراً')}`,
    adopted.length && `حسمت ${plural(adopted.length, 'قراراً واحداً', 'قرارين', 'قرارات', 'قراراً')} بعد المفاضلة`,
    deferred.length && `أجّلت ${plural(deferred.length, 'قراراً واحداً', 'قرارين', 'قرارات', 'قراراً')}`,
    dropped.length && `ألغيت ${plural(dropped.length, 'قراراً واحداً', 'قرارين', 'قرارات', 'قراراً')}`,
    dueRev.length && `قرارات موعد مراجعتها في هذا ${P.word}: راجعت ${revd} من ${dueRev.length}${leftTxt(dueRev.filter((x) => !x.reviewedAt && x.reviewAt >= t0).length)}`,
  ], [...made.map((x) => `قرار: «${x.title}» (${dS(x.date)})`), ...adopted.map(({ x, h }) => `حسمت «${x.title}»${h.snap && h.snap.chosenName ? ` بخيار «${h.snap.chosenName}»` : ''} (${dS(h.at)})`),
    ...dueRev.map((x) => `مراجعة «${x.title}» (${dS(x.reviewAt)}): ${x.reviewedAt ? '✓ راجعته' : x.reviewAt < t0 ? '✗ لم تراجعه' : 'لم يحن بعد'}`)]);

  // 🥗 الصحة: only days on which you recorded what you ate
  let planned = 0, ate = 0, tracked = 0, kcal = 0;
  const gcount = {}, hLines = [];
  const mealsOn = (d) => mealsOf(parse(d).getDay()).filter((x) => !x.created || dayOfTs(x.created) <= d);
  const planDays = all.filter((d) => { const r = S.mealDone.find((x) => x.id === d); return r && r.plan ? r.plan.length : mealsOn(d).length; });
  for (const d of planDays) {
    const rec = S.mealDone.find((x) => x.id === d);
    // (v328) the plan of that day as kept when he ticked, if kept; else the plan as it is now
    const items = rec && rec.plan ? rec.plan.map((y) => ({ id: y.i, kcal: y.k, groups: y.g, ...Object.fromEntries(NUTR.filter(([k]) => k !== 'kcal').map(([k]) => [k, 0])) })) : mealsOn(d).flatMap((x) => x.items);
    planned += items.length;
    const eaten = eatenOn(d);
    if (!eaten.length) continue;
    const g = items.filter((x) => eaten.includes(x.id));
    const k = sumItems(g).kcal;
    tracked++; ate += g.length; kcal += k;
    hLines.push(`${dS(d)}: أكلت ${g.length} من ${items.length} | ${Math.round(k)} سعرة`);
    for (const x of g) for (const k2 of x.groups) gcount[k2] = (gcount[k2] || 0) + 1;
  }
  const weeks = Math.max(1, tracked / 7);
  const coverage = Object.entries(GROUPS).map(([k, [, , rec]]) => Math.min(100, ((gcount[k] || 0) / (rec * weeks)) * 100));
  add('health', pageLook('health', 'الصحة', '🥗'), 'health', planned ? pctOf(ate, planned) : null, [
    planDays.length && `سجّلت أكلك في ${tracked || 'صفر'} من ${plural(planDays.length, 'يوم واحد', 'يومين', 'أيام', 'يوماً')} في خطتك`,
    planned && `أكلت ${ate} من ${plural(planned, 'صنف واحد', 'صنفين', 'أصناف', 'صنفاً')} في خطتك لهذا ${P.word}${pc(ate, planned)}`,
    tracked && `متوسط ما أكلته ${Math.round(kcal / tracked)} سعرة، والتكامل الغذائي ${Math.round(sum(coverage, (x) => x) / coverage.length)}٪`,
  ], hLines);

  // 💰 المالية: «مصروف …» items: what was spent from each and what is left of it this month;
  // spending with no item: outside the spending budgets; other items are obligations, just said paid.
  // A month's and a year's report read it by the plans' periods (finSpan, v136)
  const FS = finSpan(P), fLast = FS.to < t0 ? FS.to : t0;
  const inF = (d) => !!d && d >= FS.from && d <= fLast;
  const outs = S.finTx.filter((t) => t.kind === 'out' && inF(t.d));
  const spent = sum(outs);
  const ins = S.finTx.filter((t) => t.kind === 'in' && inF(t.d));
  const income = sum(ins);
  const paidIn = (xs) => sum(xs.flatMap((x) => x.payments).filter((p) => !p.pre && inF(p.d)));
  const debtPaid = paidIn(S.finDebts), owePaid = paidIn(LEDGERS.owe.list()), rightGot = paidIn(LEDGERS.right.list()), finesPaid = paidIn(S.fines);
  const savedLater = sum(S.later.filter((x) => x.decision === 'dropped' && inF(x.decidedAt)), (x) => x.price);
  const bySpend = new Map(), byDuty = new Map(), outside = {}, duty = new Set();
  for (const t of outs) {
    const p = planForDate(t.d);
    const r = p && t.ref && t.ref !== 'out' ? planRows(p).find((y) => y.x.id === t.ref) : null;
    if (!r && t.src) { duty.add(t); const k = `src:${t.item}`; const e = byDuty.get(k) || { p, r: { x: { name: t.item || 'دفعة' } }, amount: 0 }; e.amount += t.amount; byDuty.set(k, e); continue; }
    if (!r) { const k = t.item || 'بلا وصف'; outside[k] = (outside[k] || 0) + t.amount; continue; }
    const m = isSpendRow(r) ? bySpend : byDuty;
    if (m === byDuty) duty.add(t);
    const k = `${p.id}:${r.x.id}`;
    const e = m.get(k) || { p, r, amount: 0 };
    e.amount += t.amount; m.set(k, e);
  }
  // a year: each month by its own period, one line each (one-time payments, then spending)
  const monthLines = P.type !== 'year' ? [] : Array.from({ length: 12 }, (_, i) => {
    const m = `${P.key}-${String(i + 1).padStart(2, '0')}`, ms = finMonthSpan(m);
    const xs = outs.filter((t) => t.d >= ms.from && t.d <= ms.to);
    if (!xs.length) return '';
    const dut = sum(xs.filter((t) => duty.has(t))), sp = sum(xs) - dut;
    const cal = ms.from === `${m}-01` && ms.to === iso(new Date(Number(P.key), i + 1, 0));
    return `${monthName(m)}${cal ? '' : ` (${finSpanLabel(ms)})`}: ${[dut && `لمرة واحدة ${money(dut)}`, sp && `مصروفات ${money(sp)}`, dut && sp && `المجموع ${money(dut + sp)}`].filter(Boolean).join(' | ')}`;
  });
  const spendSum = sum([...bySpend.values()], (e) => e.amount), dutySum = sum([...byDuty.values()], (e) => e.amount);
  const outsideSum = sum(Object.values(outside), (x) => x);
  const spendLines = [...bySpend.values()].sort((a, b) => b.amount - a.amount).map((e) => {
    const rm = rowRemain(e.p, e.r.x.id);
    return `${e.r.x.name}: صرفت ${money(e.amount)}${rm ? ` | ${rm.left > 0.5 ? `الباقي ${money(rm.left)} من ${money(rm.budget)}` : rm.left > -0.5 ? `استنفدته كاملاً (${money(rm.budget)})` : `⚠️ تجاوزته بـ ${money(-rm.left)} (المخطط ${money(rm.budget)})`}` : ''}`;
  });
  // facts only: spending is not a count of things to finish, so it gets no progress score
  const byPlan = FS.from !== P.start || FS.to !== P.end;
  add('finance', pageLook('finance', 'المالية', '💰'), 'finance', null, [
    byPlan && (spent || income || debtPaid || owePaid || rightGot || finesPaid || savedLater) && `الفترة: ${finSpanLabel(FS)}${P.type === 'year' ? ' (أشهرها بفترات خططك)' : FS.plan ? ' (فترة خطة الشهر)' : ''}`,
    dutySum && `المدفوعات لمرة واحدة: ${money(dutySum)}`,
    (spendSum || outsideSum) && `المصروفات: ${money(spendSum + outsideSum)}${spendSum && outsideSum ? ` (من بنود المصروف ${money(spendSum)}، وخارجها ${money(outsideSum)})` : outsideSum ? ' (خارج بنود المصروف)' : ''}`,
    spent && `مجموع ما دفعت: ${money(spent)}`,
    income && `دخل إضافي: ${money(income)}`,
    debtPaid && `سدّدت من الديون: ${money(debtPaid)}`,
    owePaid && `أدّيت من الحقوق التي عليك: ${money(owePaid)}`,
    rightGot && `استلمت من حقوقك: ${money(rightGot)}`,
    finesPaid && `سدّدت مخالفات مرورية: ${money(finesPaid)}`,
    savedLater && `وفّرت بالشراء المؤجّل: ${money(savedLater)}`,
    savingProject() && `نقدك المدخر الآن: ${money(saveCalc(savingProject()).cash)}`,
  ], [
    ...monthLines,
    ...spendLines,
    ...[...byDuty.values()].map((e) => `${e.r.x.name}: دفعت ${money(e.amount)}`),
    ...Object.entries(outside).sort((a, b) => b[1] - a[1]).map(([k, v]) => `خارج البنود، ${k}: ${money(v)}`),
    ...ins.map((t) => `دخل: ${t.item || 'بلا وصف'} ${money(t.amount)} (${dS(t.d)})`),
  ]);

  // ⏱️ التركيز (facts only): the timer's sessions and the times written after a task
  const sess = S.sessions.filter((x) => inP(sessionDay(x)));
  const fMs = sum(sess, (x) => x.ms);
  const byTask = {};
  // (a writing session of «مؤلفاتي»'s timer, v156, has no task: its name is its label)
  for (const x of sess) { const k = x.taskId || `l:${x.label || ''}`; const e = byTask[k] || (byTask[k] = { ms: 0, n: 0 }); e.ms += x.ms; e.n++; }
  add('focus', { title: 'وقت التركيز', icon: '⏱️' }, 'timer', null, [fMs && `ركّزت ${fmtDur(fMs)} في ${plural(sess.length, 'جلسة واحدة', 'جلستين', 'جلسات', 'جلسة')}`],
    Object.entries(byTask).sort((a, b) => b[1].ms - a[1].ms).map(([id, e]) => `${(getTask(id) || {}).title || (id.startsWith('l:') && id.slice(2)) || 'مهمة محذوفة'}: ${fmtDur(e.ms)} (${plural(e.n, 'جلسة واحدة', 'جلستين', 'جلسات', 'جلسة')})`));

  // 🔔 التذكيرات (facts only): what was added and what was done in the period
  const remNew = S.reminders.filter((x) => inP(dayOfTs(x.created)));
  const remDone = S.reminders.filter((x) => x.done && inP(x.doneAt));
  add('reminders', pageLook('reminders', 'التذكيرات', '🔔'), 'reminders', null, [
    remNew.length && `أضفت ${plural(remNew.length, 'تذكيراً واحداً', 'تذكيرين', 'تذكيرات', 'تذكيراً')}`,
    remDone.length && `أنجزت ${plural(remDone.length, 'تذكيراً واحداً', 'تذكيرين', 'تذكيرات', 'تذكيراً')}`,
    P.current && remActive().length && `باقٍ الآن: ${remActive().length}`,
  ], remDone.map((x) => `✓ ${x.text} (${dS(x.doneAt)})`));

  // 💡 الأفكار و📝 القوائم (facts only)
  const ideasNew = S.ideas.filter((x) => inP(dayOfTs(x.created)));
  add('ideas', pageLook('ideas', 'الأفكار', '💡'), 'ideas', null, [ideasNew.length && `سجّلت ${plural(ideasNew.length, 'فكرة واحدة', 'فكرتين', 'أفكار', 'فكرة')}، تحرّك منها ${ideasNew.filter((x) => x.status !== 'new').length}`],
    ideasNew.map((x) => `${excerpt(x.text, 60)} (${IDEA_STATUS[x.status]})`));
  const tickedL = S.shop.filter((x) => inP(x.boughtAt));
  add('shop', pageLook('shop', 'القوائم', '📝'), 'shop', null, [tickedL.length && `شطبت ${plural(tickedL.length, 'بنداً واحداً', 'بندين', 'بنود', 'بنداً')} من قوائمك`],
    tickedL.length ? [`شطبت: ${tickedL.map((x) => x.name).join('، ')}`] : []);

  const scored = A.filter((a) => a.score != null);
  const overall = scored.length ? Math.round(sum(scored, (a) => a.score) / scored.length) : null;
  return { aspects: A, overall, P };
}

function awareReportHTML(P, prevStats) {
  const { aspects, overall } = awareStats(P);
  const all = P.all;
  if (!aspects.length) return `<section class="panel aware"><h2>التقدم الشامل</h2><p class="note-text">لا توجد بيانات في هذا ${P.word} بعد.</p></section>`;
  // the colour compares progress with how much of the period has passed (on pace = green)
  const pace = P.current ? Math.max(1, pctOf(P.days.length, P.all.length)) : 100;
  const color = (s) => (s == null ? '' : s >= pace * 0.75 ? 'var(--low)' : s >= pace * 0.45 ? 'var(--mid)' : 'var(--high)');
  const prevOf = (k) => (prevStats ? (prevStats.aspects.find((a) => a.key === k) || {}).score : null);
  const trend = (now, before) => (P.current || now == null || before == null ? '' : now > before ? ` <small class="ok">▲ ${now - before} عن السابق</small>` : now < before ? ` <small class="late">▼ ${before - now} عن السابق</small>` : '');
  const best = aspects.filter((a) => a.score != null).sort((a, b) => b.score - a.score);
  return `<section class="panel aware">
    <h2>التقدم الشامل</h2>
    <p class="note-text explain">النسبة تقدّمك: ما أنجزته من كل المطلوب في هذا ${P.word} كله، فكل مرة مطلوبة لها حصة متساوية (٣ جلسات في الأسبوع: كل جلسة ثلث). لذلك تبدأ صغيرة أول ${P.word} وتكبر مع كل إنجاز. الجانب الذي لا يُعدّ (كالمالية) يظهر بحقائقه دون نسبة. في كل جانب: التفاصيل أولاً ثم الإجمالي.</p>
    ${overall != null ? `<div class="aware-top"><div class="ring" style="--p:${overall}"><span>${overall}%</span></div>
      <div><b>تقدّمك العام${trend(overall, prevStats && prevStats.overall)}</b><small>${P.current ? `مضى ${plural(P.days.length, 'يوم واحد', 'يومان', 'أيام', 'يوماً')} من ${all.length} (${pctOf(P.days.length, all.length)}٪ من ${P.word})` : ''}${best.length > 1 && best[0].score > best[best.length - 1].score ? `${P.current ? '<br>' : ''}الأكثر تقدماً: ${esc(best[0].title)} | الأقل: ${esc(best[best.length - 1].title)}` : ''}</small></div></div>` : ''}
    <div class="aware-grid">${aspects.map((a) => `<div class="aware-card">
      <button type="button" class="aw-head" data-tab="${a.tab}"><b>${esc(a.icon)} ${esc(a.title)}</b>${a.score != null ? `<b style="color:${color(a.score)}">${a.score}%${trend(a.score, prevOf(a.key))}</b>` : ''}</button>
      ${a.score != null ? `<span class="progress-line"><i style="width:${a.score}%;background:${color(a.score)}"></i></span>` : ''}
      ${a.detail.length ? `<details class="aw-det" open><summary>التفاصيل <span class="num">${a.detail.length}</span></summary><ul>${a.detail.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></details>` : ''}
      ${a.facts.length ? `<div class="aw-total"><b>الإجمالي</b><ul>${a.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
    </div>`).join('')}</div>
  </section>`;
}
