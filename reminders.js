'use strict';
// «التذكيرات»: small things to keep in mind that are not tasks, goals, lists or ideas (simple to do,
// easy to forget). They show on «اليوم», have their own page, and when the app is opened at least
// four hours after the last time they were shown, a sheet lists them again.

const REMIND_EVERY = 4 * 3600000;
const remUi = { armed: '' };

function normalizeReminder(x) {
  const times = [...new Set((Array.isArray(x.times) && x.times.length ? x.times : x.time ? [x.time] : []).filter((t) => /^\d{2}:\d{2}$/.test(t)))].sort();
  return { id: x.id || uid(), text: String(x.text || ''), html: String(x.html || ''), done: !!x.done, doneAt: x.doneAt || '', created: x.created || Date.now(), updated: x.updated || Date.now(), due: x.due || '', time: times[0] || '', times, rep: normalizeRemRep(x.rep),
    silent: !!x.silent, nobox: !!x.nobox, pr: remPrNorm(x.pr), url: remUrlOk(x.url), by: x.by === 'claude' ? 'claude' : '', insp: String(x.insp || '') };
}
// v313, his choice «أ: نعم، نفذه وانشره» after the picture: a link a reminder opens when tapped (he pastes it himself,
// so it is in his data alone, never in the code); web links only
function remUrlOk(u) {
  try { const x = new URL(String(u || '').trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
}
// its field; written without «https://», it is added; anything else not a link is refused (null)
function remUrlRead(root) {
  const el = root && root.querySelector('[name="rurl"]');
  const v = el ? el.value.trim() : '';
  if (!v) return '';
  const ok = remUrlOk(v) || (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(v) ? remUrlOk('https://' + v) : '');
  if (!ok) { toast('الرابط لا يصح. الصقه كاملاً، يبدأ بـ https://'); return null; }
  return ok;
}
// v299, his request «أضف القدرة على إضافة بعض الصلوات أو كلها»: one reminder by several prayers (`names`, in the day's
// order; `name` the first of them, as older versions read it), the same before/after for each
const REM_PRAYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'], REM_FIVE = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
function remPrNorm(p) {
  if (!p) return null;
  const want = Array.isArray(p.names) && p.names.length ? p.names : [p.name];
  const names = REM_PRAYS.filter((k) => want.includes(k));
  return names.length ? { name: names[0], names, off: Math.round(Number(p.off)) || 0 } : null;
}
// «بعد الفجر والظهر بـ ١٠ دقائق», «مع الصلوات الخمس»
function remPrText(p) {
  const ns = p.names || [p.name];
  const list = REM_FIVE.every((k) => ns.includes(k)) && ns.length === 5 ? 'الصلوات الخمس' : ns.map((k) => Prayer.NAMES[k]).join(' و');
  if (!p.off) return `مع ${list}`;
  const w = minsWord(Math.abs(p.off));
  return `${p.off < 0 ? 'قبل' : 'بعد'} ${list} ${/^\d/.test(w) ? 'بـ ' + w : 'ب' + w}`;
}
// a reminder with a day and an hour (v119, the owner's request: «منبهات أكتب فيها ما أشاء فتظهر لي بالمكتوب خارج التطبيق إن
// حان وقتها»): an alarm that rings as a task's does (its tone, five minutes, with the app closed in the Android app),
// its whole text in the phone's notification, with «تمت» and «غفوة». Repeated (v120, «ضع فيه إمكانية التكرار بأقصى مرونة
// ممكنة»): every so many days; weeks on chosen days; months on a day, on the first..last weekday, or on the last day;
// years; months and years in the Gregorian or the Hijri calendar; several hours a day; until a day or a number of times.
// Known to the alarms as «rem:<id>|<day>|0», or «rem:<id>@<hhmm>|<day>|0» when it repeats or has several hours
const REM_PRE = 'rem:';
// (v287, his request «أريد تكرار بالساعة والدقايق»): every so many hours and minutes, from its hour until an hour, each day
const REM_UNITS = { h: 'بالساعات والدقائق', d: 'يومياً', w: 'أسبوعياً', m: 'شهرياً', y: 'سنوياً' };
const REM_NTH = { 1: 'الأول', 2: 'الثاني', 3: 'الثالث', 4: 'الرابع', 5: 'الخامس', '-1': 'الأخير' };
function normalizeRemRep(x) {
  if (!x || !REM_UNITS[x.u]) return null;
  const n = (v, lo, hi, d) => { v = Math.round(Number(v)); return v >= lo && v <= hi ? v : d; };
  return { u: x.u, n: n(x.n, 1, 99, 1), days: Array.isArray(x.days) ? [...new Set(x.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : [],
    mm: ['date', 'nth', 'last'].includes(x.mm) ? x.mm : 'date', mds: [...new Set((Array.isArray(x.mds) ? x.mds : [x.md]).map((d) => n(d, 1, 31, 0)).filter(Boolean))].sort((a, b) => a - b), nth: [1, 2, 3, 4, 5, -1].includes(Number(x.nth)) ? Number(x.nth) : 1, wd: n(x.wd, 0, 6, 0),
    cal: x.cal === 'h' ? 'h' : 'g', until: x.until || '', untilT: x.untilT || '', count: n(x.count, 0, 9999, 0),
    iv: n(x.iv, 5, 1439, 60), to: /^\d{2}:\d{2}$/.test(x.to || '') ? x.to : '23:59' };
}
// (v287, his request «أضف فيها الربط بالصلاوات»): its hour from a prayer's time each day, before or after it
const remTimed = (r) => !!(r.due && (r.times.length || r.pr));
const remSlotId = (r, tm) => (!r.rep && !r.pr && r.times.length <= 1 ? `${REM_PRE}${r.id}` : `${REM_PRE}${r.id}@${tm.replace(':', '')}`);
const remKey = (r, d, tm) => `${remSlotId(r, tm)}|${d}|0`;
const remOf = (id) => { const m = /^rem:([^@|]+)/.exec(String(id || '')); return m ? S.reminders.find((r) => r.id === m[1]) || null : null; };
// what the alarms of tasks read of it (its id, text and the hour of this alarm), and its notification: the hour above,
// its text in full
function remTask(id) {
  const r = remOf(id); if (!r) return null;
  const m = /@(\d{2})(\d{2})/.exec(id);
  return { id: String(id).split('|')[0], title: r.text, time: m ? `${m[1]}:${m[2]}` : r.time, prayer: null };
}
const remNoteTitle = (r, tm) => `منبه | ${fmtMin(minutesOf(tm || r.time))}`;
// the parts of a day in either calendar: year, month (1-12), day, the month's length
const REM_HF = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' });
const REM_PARTS = new Map();
function remParts(d, cal) {
  const k = cal + d;
  if (!REM_PARTS.has(k)) {
    if (cal === 'h') { const p = {}; for (const x of REM_HF.formatToParts(parse(d))) p[x.type] = Number(x.value); const a = hMonthStart(d); REM_PARTS.set(k, { y: p.year, m: p.month, day: p.day, len: Math.round((parse(hMonthNext(a)) - parse(a)) / 864e5) }); }
    else { const D = parse(d), y = D.getFullYear(), m = D.getMonth() + 1; REM_PARTS.set(k, { y, m, day: D.getDate(), len: new Date(y, m, 0).getDate() }); }
  }
  return REM_PARTS.get(k);
}
// is it on this day (by its repetition, from its first day, until its last)?
function remDayOk(r, d) {
  const p = r.rep, s = r.due;
  if (!p) return d === s;
  if (d < s || (p.until && d > p.until)) return false;
  const D = parse(d);
  if (p.u === 'h') return true;
  if (p.u === 'd') return Math.round((D - parse(s)) / 864e5) % p.n === 0;
  if (p.u === 'w') { const days = p.days.length ? p.days : [parse(s).getDay()]; return days.includes(D.getDay()) && Math.round((parse(weekStartOf(d)) - parse(weekStartOf(s))) / 6048e5) % p.n === 0; }
  const c = remParts(d, p.cal), c0 = remParts(s, p.cal);
  if (p.u === 'y') return c.m === c0.m && (c.y - c0.y) % p.n === 0 && c.day === Math.min(c0.day, c.len);
  if (((c.y - c0.y) * 12 + c.m - c0.m) % p.n) return false;
  if (p.mm === 'last') return c.day === c.len;
  if (p.mm === 'nth') return D.getDay() === p.wd && (p.nth === -1 ? c.day + 7 > c.len : Math.ceil(c.day / 7) === p.nth);
  return (p.mds.length ? p.mds : [remParts(s, p.cal).day]).some((md) => c.day === Math.min(md, c.len));
}
// its hours on a day: by its prayer, or every so many minutes until its last hour, or as written (its last day may end at
// an hour, when it ends after a number of times)
const remHM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function remTimesOn(r, d) {
  let ts = r.times;
  if (r.pr) { const pt = prayerTimes(d); ts = pt ? [...new Set((r.pr.names || [r.pr.name]).map((k) => (pt[k] != null ? pt[k] + r.pr.off : null)).filter((m) => m != null && m >= 0 && m < 1440).map(remHM))].sort() : []; }
  else if (r.rep && r.rep.u === 'h' && ts.length) { ts = []; for (let m = minutesOf(r.times[0]); m <= minutesOf(r.rep.to) && m < 1440; m += r.rep.iv) ts.push(remHM(m)); }
  return r.rep && r.rep.untilT && d === r.rep.until ? ts.filter((t) => t <= r.rep.untilT) : ts;
}
// its alarms from a moment on: { d, tm, at, key }, at most «max», within «days» days (one far away too when none)
function remSlots(r, from, days = 14, max = 20) {
  const out = [];
  if (r.done || !remTimed(r)) return out;
  const first = r.due > iso(new Date(from)) ? r.due : iso(new Date(from));
  for (let i = 0; out.length < max && (i < days || (!out.length && i < 800)); i++) {
    const d = addDays(first, i);
    if (r.rep && r.rep.until && d > r.rep.until) break;
    if (!r.rep && d > r.due) break;
    if (!remDayOk(r, d)) continue;
    for (const tm of remTimesOn(r, d)) { const at = parse(d).getTime() + minutesOf(tm) * 60000; if (at >= from && out.length < max) out.push({ d, tm, at, key: remKey(r, d, tm) }); }
  }
  return out;
}
const remNext = (r) => remSlots(r, Date.now(), 0, 1)[0] || null;
const remWhenOf = (x) => `${dueLabel(x.d)} | ${fmtMin(minutesOf(x.tm))}`;
// its repetition in words: «كل أسبوعين: الأحد، الخميس | الأوقات: … | حتى …»
function remRepText(r) {
  const p = r.rep, pr = r.pr ? remPrText(r.pr) : '';
  if (p && p.u === 'h') {
    const h = Math.floor(p.iv / 60), mi = p.iv % 60;
    const every = [h ? plural(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة') : '', mi ? plural(mi, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة') : ''].filter(Boolean).join(' و');
    const parts = [`يتكرر كل ${every} من ${fmtMin(minutesOf(r.times[0]))} إلى ${fmtMin(minutesOf(p.to))}`];
    if (p.count) parts.push(`${plural(p.count, 'مرة واحدة', 'مرتان', 'مرات', 'مرة')} ثم ينتهي`);
    else if (p.until) parts.push(`حتى ${dueLabel(p.until)}`);
    return parts.join(' | ');
  }
  if (!p) return pr || (r.times.length > 1 ? `الأوقات: ${r.times.map((t) => fmtMin(minutesOf(t))).join('، ')}` : '');
  const every = { d: ['كل يوم', 'كل يومين', 'أيام', 'يوماً'], w: ['كل أسبوع', 'كل أسبوعين', 'أسابيع', 'أسبوعاً'], m: ['كل شهر', 'كل شهرين', 'أشهر', 'شهراً'], y: ['كل سنة', 'كل سنتين', 'سنوات', 'سنة'] }[p.u];
  let t = p.n === 1 ? every[0] : p.n === 2 ? every[1] : `كل ${plural(p.n, '', '', every[2], every[3])}`;
  if (p.cal === 'h' && (p.u === 'm' || p.u === 'y')) t += ' هجري';
  if (p.u === 'w') t += `: ${(p.days.length ? p.days : [parse(r.due).getDay()]).map((d) => AR_DAYS[d]).join('، ')}`;
  if (p.u === 'm') t += p.mm === 'last' ? ': آخر يوم فيه' : p.mm === 'nth' ? `: ${AR_DAYS[p.wd]} ${REM_NTH[p.nth]}` : `: ${p.mds.length > 1 ? 'الأيام' : 'يوم'} ${p.mds.join('، ')}`;
  if (p.u === 'y') t += `: ${p.cal === 'h' ? fmtHijri(r.due, { day: 'numeric', month: 'long' }) : fmtDate(r.due, { day: 'numeric', month: 'long' })}`;
  const parts = [`يتكرر ${t}`];
  if (pr) parts.push(pr);
  if (r.times.length > 1) parts.push(`الأوقات: ${r.times.map((x) => fmtMin(minutesOf(x))).join('، ')}`);
  if (p.count) parts.push(`${plural(p.count, 'مرة واحدة', 'مرتان', 'مرات', 'مرة')} ثم ينتهي`);
  else if (p.until) parts.push(`حتى ${dueLabel(p.until)}`);
  return parts.join(' | ');
}
// its time and repetition under its text
function remWhenLine(x) {
  if (!remTimed(x)) return '';
  const nx = remNext(x), rt = remRepText(x);
  const when = nx ? (x.rep || x.pr || x.times.length > 1 ? `القادم: ${remWhenOf(nx)}` : remWhenOf(nx)) : x.rep ? 'انتهى تكراره' : `${dueLabel(x.due)} | ${fmtMin(minutesOf(x.time))}`;
  return `<small class="rem-when">منبه${x.silent ? ' بلا صوت' : ''}: ${esc(when)}${rt ? ` | ${esc(rt)}` : ''}</small>`;
}
// the fields of its alarm: a day, an hour (and more hours), and its repetition (folded)
const remTimeHTML = () => `<label class="rem-url"><span aria-hidden="true">🔗</span><input type="text" name="rurl" data-novoice inputmode="url" dir="auto" autocomplete="off" placeholder="رابط يُفتح بالضغط (اختياري): الصقه هنا" aria-label="رابط يُفتح بالضغط"></label>
  <div class="rem-time"><span>منبه (اختياري)</span>
    <div class="rem-mode" role="group" aria-label="وقته"><label class="chip"><input type="radio" name="rmode" value="c" checked><span>ساعة محددة</span></label><label class="chip"><input type="radio" name="rmode" value="p"><span>بالصلاة</span></label></div>
    <input type="date" name="day" aria-label="يوم المنبه">
    <span class="rem-clock"><input type="time" name="at" aria-label="ساعة المنبه"></span>
    <div class="chips wrap rem-prs rem-pray" role="group" aria-label="الصلوات" hidden><label class="chip"><input type="checkbox" name="prall"><span>كلها</span></label>${REM_PRAYS.map((k) => `<label class="chip"><input type="checkbox" name="prn" value="${k}"${k === 'fajr' ? ' checked' : ''}><span>${Prayer.NAMES[k]}</span></label>`).join('')}</div>
    <span class="rem-pray" hidden><select name="prel" aria-label="قبل أو بعد"><option value="before">قبل</option><option value="at">مع أذان</option><option value="after" selected>بعد</option></select><select name="prm" aria-label="بكم دقيقة">${[5, 10, 15, 20, 30, 45, 60, 90, 120].map((m) => `<option value="${m}"${m === 10 ? ' selected' : ''}>بـ ${minsWord(m)}</option>`).join('')}</select></span>
    <div class="rem-more rem-clock"></div><button type="button" class="ghost sm rem-clock" data-action="rem-addtime">＋ ساعة أخرى في اليوم نفسه</button>
    <label class="chip rem-sil"><input type="checkbox" name="rsil"><span>🔕 بلا صوت (تظهر نافذته فقط)</span></label>
    <label class="chip rem-sil"><input type="checkbox" name="rbox" checked><span>☑ بمربع شطب (ويظهر في نافذة «تذكيراتك»)</span></label></div>
  <details class="rem-rep"><summary>التكرار</summary><div class="rem-rep-body">
    <div class="rem-pair"><label class="rem-f"><span>يتكرر</span><select name="ru"><option value="">لا يتكرر</option>${Object.entries(REM_UNITS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="rem-f" data-show="h d w m y"><span>ينتهي</span><select name="re"><option value="">لا ينتهي</option><option value="date">في يوم</option><option value="count">بعد عدد من المرات</option></select></label></div>
    <label class="rem-f" data-show="d w m y"><span>كل</span><input type="number" name="rn" min="1" max="99" value="1" inputmode="numeric"><span data-rn-unit></span></label>
    <div class="rem-f" data-show="h"><span>كل</span><input type="number" name="rh" min="0" max="23" value="1" inputmode="numeric" aria-label="ساعات"><span>ساعة و</span><input type="number" name="rmi" min="0" max="59" value="0" inputmode="numeric" aria-label="دقائق"><span>دقيقة</span></div>
    <label class="rem-f" data-show="h"><span>حتى الساعة</span><input type="time" name="rto" value="22:00"></label>
    <div class="rem-f rem-days" data-show="w"><span>في</span>${AR_DAYS.map((n, i) => `<label class="chip"><input type="checkbox" name="rd" value="${i}"><span>${n}</span></label>`).join('')}</div>
    <label class="rem-f" data-show="m y"><span>التقويم</span><select name="rcal"><option value="g">ميلادي</option><option value="h">هجري</option></select></label>
    <label class="rem-f" data-show="m"><span>في</span><select name="rmm"><option value="date">يوم من الشهر</option><option value="nth">يوم من أيام الأسبوع</option><option value="last">آخر يوم من الشهر</option></select></label>
    <label class="rem-f" data-show="m:date"><span>اليوم</span><input type="text" name="rmd" inputmode="numeric" placeholder="مثل: ١٥ أو ١٣، ١٤، ١٥"></label>
    <div class="rem-f" data-show="m:nth"><select name="rnth" aria-label="أيّها">${Object.entries(REM_NTH).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><select name="rwd" aria-label="يوم الأسبوع">${AR_DAYS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select><span>من الشهر</span></div>
    <label class="rem-f" data-show="e:date"><span>آخر يوم</span><input type="date" name="runtil"></label>
    <label class="rem-f" data-show="e:count"><span>عدد المرات</span><input type="number" name="rcount" min="1" max="9999" inputmode="numeric"></label>
  </div></details>`;
// its repetition's fields shown as chosen
function remRepShow(root) {
  const v = (n) => (root.querySelector(`[name="${n}"]`) || {}).value || '';
  const u = v('ru'), mm = v('rmm'), e = v('re');
  for (const el of root.querySelectorAll('[data-show]')) {
    el.hidden = !el.dataset.show.split(' ').some((x) => x === u || (x === `m:${mm}` && u === 'm') || (x.startsWith('e:') && u && x === `e:${e}`));
  }
  const unit = root.querySelector('[data-rn-unit]');
  if (unit) unit.textContent = { d: 'يوم', w: 'أسبوع', m: 'شهر', y: 'سنة' }[u] || '';
  const pray = (root.querySelector('[name="rmode"]:checked') || {}).value === 'p';
  for (const el of root.querySelectorAll('.rem-clock')) el.hidden = pray;
  // repeated by hours: one starting hour, so «＋ ساعة أخرى» and the hours added go (v289)
  for (const el of root.querySelectorAll('.rem-more, [data-action="rem-addtime"]')) if (u === 'h') el.hidden = true;
  for (const pe of root.querySelectorAll('.rem-pray')) pe.hidden = !pray;
  remPrAll(root);
  const pm = root.querySelector('[name="prm"]'); if (pm) pm.hidden = v('prel') === 'at';
  const sum = root.querySelector('.rem-rep summary');
  if (sum) sum.textContent = u ? `التكرار: ${REM_UNITS[u]}` : 'التكرار';
  // the day it starts gives the defaults: its weekday, its day of the month, and which of its weekday it is
  const day = v('day') || today(), D = parse(day);
  const set = (n, val) => { const el = root.querySelector(`[name="${n}"]`); if (el && !el.dataset.touched) el.value = val; };
  set('rmd', String(remParts(day, v('rcal') === 'h' ? 'h' : 'g').day)); set('rwd', String(D.getDay())); set('rnth', String(Math.min(5, Math.ceil(D.getDate() / 7))));
  if (u === 'w' && ![...root.querySelectorAll('[name="rd"]')].some((c) => c.checked || c.dataset.touched)) { const c = root.querySelector(`[name="rd"][value="${D.getDay()}"]`); if (c) c.checked = true; }
}
// what was written for its alarm: { due, times, rep }, or null (said why)
function remRead(root) {
  const v = (n) => ((root.querySelector(`[name="${n}"]`) || {}).value || '').trim();
  const silent = !!(root.querySelector('[name="rsil"]') || {}).checked;
  // v292: without a box, it is only shown (no ticking, not in the «تذكيراتك» sheet)
  const nobox = !(root.querySelector('[name="rbox"]') || { checked: true }).checked;
  const pray = (root.querySelector('[name="rmode"]:checked') || {}).value === 'p';
  const prs = [...root.querySelectorAll('[name="prn"]:checked')].map((x) => x.value);
  if (pray && !prs.length) { toast('اختر صلاة واحدة على الأقل.'); return null; }
  const pr = pray ? remPrNorm({ names: prs, off: v('prel') === 'at' ? 0 : (v('prel') === 'before' ? -1 : 1) * Number(v('prm')) }) : null;
  const day = v('day'), u = v('ru');
  // by hours: its one starting hour alone, the other hours are hidden then (v289)
  const times = pray ? [] : [...new Set([v('at'), ...(u === 'h' ? [] : [...root.querySelectorAll('[name="atx"]')].map((x) => x.value))].filter(Boolean))].sort();
  if (!day && !times.length && !u && !pr) return { due: '', times: [], rep: null, nobox };
  if (pr && !S.settings.prayer) { toast('حدّد مدينتك في الإعدادات أولاً لأوقات الصلاة.'); return null; }
  if (pr && u === 'h') { toast('التكرار بالساعات يكون بساعة محددة لا بالصلاة.'); return null; }
  if (!times.length && !pr) { toast('اختر الساعة للمنبه.'); return null; }
  const due = day || today();
  let rep = null;
  if (u) {
    const D = parse(due), e = v('re');
    if (u === 'h') {
      const iv = (Number(enDigits(v('rh'))) || 0) * 60 + (Number(enDigits(v('rmi'))) || 0);
      if (iv < 5) { toast('اجعل التكرار كل خمس دقائق على الأقل.'); return null; }
      if (!v('rto') || v('rto') <= times[0]) { toast('اختر ساعة الانتهاء بعد ساعة البداية.'); return null; }
    }
    rep = normalizeRemRep({ u, iv: (Number(enDigits(v('rh'))) || 0) * 60 + (Number(enDigits(v('rmi'))) || 0), to: v('rto'), n: enDigits(v('rn')) || 1, days: [...root.querySelectorAll('[name="rd"]:checked')].map((c) => Number(c.value)), mm: v('rmm'), mds: (enDigits(v('rmd')).match(/\d+/g) || [remParts(due, v('rcal') === 'h' ? 'h' : 'g').day]).map(Number), nth: v('rnth'), wd: v('rwd'), cal: v('rcal') });
    if (u === 'w' && !rep.days.length) rep.days = [D.getDay()];
    if (e === 'date') { if (!v('runtil')) { toast('اختر آخر يوم للتكرار.'); return null; } if (v('runtil') < due) { toast('آخر يوم قبل أوله.'); return null; } rep.until = v('runtil'); }
    if (e === 'count') {
      const n = Math.round(Number(enDigits(v('rcount'))));
      if (!(n >= 1)) { toast('اكتب عدد المرات.'); return null; }
      // after so many times: its last day and hour, counted from its first
      const all = remSlots({ id: 'x', done: false, due, times, rep, pr }, parse(due).getTime(), 3660, n);
      const last = all[all.length - 1];
      if (last) { rep.until = last.d; rep.untilT = last.tm; rep.count = n; }
    }
  }
  const r = { id: 'x', done: false, due, times, rep, pr };
  if (!remSlots(r, Date.now(), 0, 1).length) { toast(rep ? 'لا موعد قادماً لهذا التكرار.' : 'هذا الوقت مضى، اختر وقتاً قادماً.'); return null; }
  return { due, times, rep, pr, silent, nobox };
}
const remActive = () => S.reminders.filter((x) => !x.done).sort((a, b) => b.created - a.created);
const remDoneToday = () => S.reminders.filter((x) => x.done && x.doneAt === today());

// (v298, his request «في إدخال نص التذكيرات اجعل المربع يتحمل النص كله ويمتد معه، وكذلك اجعل لب القدرة في وضع نقاط وألوان
// وتضخيم النص»): the reminder's field grows with its text, and has bold, colour, highlight, size and lists (the
// affirmations' tools). A formatted reminder is one reminder, its text (for the alarm and the notification) its lines
// with «• » and «١- »; a plain one is as before (each line a reminder)
const REM_TOOLS = ['bold', 'pal:color', 'pal:hi', 'bigger', 'smaller', '|', 'ul', 'ol', '|', 'undo', 'redo'].map((k) => (k === '|' ? k : QX_TOOLS.find((t) => t !== '|' && t[0] === k)));
const remEdHTML = (x, ph) => `<div class="field q-field rem-q"><span>التذكير</span>${qxToolsHTML(REM_TOOLS, 'تنسيق التذكير')}<div class="q-edit q-rich rem-ed${S.settings.digits === 'arab' ? ' q-ar' : ''}" contenteditable="true" role="textbox" aria-multiline="true" aria-label="التذكير" data-ph="${esc(ph || '')}">${x ? remEdBody(x) : '<p><br></p>'}</div></div>`;
// its lines, a list's items with their mark
function remPlain(html) {
  const t = document.createElement('template');
  t.innerHTML = html || '';
  for (const l of t.content.querySelectorAll('ol, ul')) [...l.children].forEach((li, i) => li.prepend(l.nodeName === 'OL' ? `${i + 1}- ` : '• '));
  return qxPlain(t.innerHTML);
}
// the formatting shown while it is still this reminder's text
function remShownHTML(x) {
  if (!x || !x.html) return '';
  const h = qxSafe(x.html);
  return h && remPlain(h) === x.text ? h : '';
}
function remEdBody(x) {
  const h = remShownHTML(x);
  if (h) { qxFontsFor(h); return h; }
  return x.text ? String(x.text).split('\n').map((l) => `<p>${l ? esc(l) : '<br>'}</p>`).join('') : '<p><br></p>';
}
// what is written in the field: {texts: the reminders it makes, html (one formatted reminder) or ''}
function remEdRead(ed) {
  const html = qxSafe(ed ? ed.innerHTML : '');
  if (qxRich(html)) { const t = remPlain(html); return { texts: t ? [t] : [], html }; }
  return { texts: qxPlain(html).split('\n').map((l) => l.trim()).filter(Boolean), html: '' };
}
const remTextHTML = (x) => { const h = remShownHTML(x); if (h) { qxFontsFor(h); return `<span class="rem-rich q-rich${S.settings.digits === 'arab' ? ' q-ar' : ''}">${h}</span>`; } return esc(x.text); };
function remEdFocus(root) { const el = root && root.querySelector('.rem-ed'); if (!el) return; qxUse(el); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }
// «Claude مديرك» (his request, 29 Dec 2026): what Claude set for him is marked, with the word that inspires him
const remByHTML = (x) => (x.by === 'claude' ? '<span class="rem-by">من Claude</span>' : '');
const remInspHTML = (x) => (x.insp ? `<span class="rem-insp">✨ ${esc(x.insp)}</span>` : '');
function remRow(x, withDelete) {
  const armed = remUi.armed === x.id;
  const head = x.nobox && !x.done
    ? `<div class="shop-item rem-nobox"><span class="shop-box" aria-hidden="true">•</span><span class="shop-name">${remByHTML(x)}${remTextHTML(x)}${remInspHTML(x)}${remWhenLine(x)}</span></div>`
    : `<button type="button" class="shop-item" data-action="rem-toggle" data-v="${x.id}" aria-pressed="${x.done}">
      <span class="shop-box" aria-hidden="true">${x.done ? '✓' : ''}</span><span class="shop-name">${remByHTML(x)}${remTextHTML(x)}${remInspHTML(x)}${remWhenLine(x)}</span>
    </button>`;
  const go = x.url ? `<button type="button" class="rem-go" data-action="rem-go" data-v="${x.id}" aria-label="افتح الرابط">↗ افتح</button>` : '';
  const cc = x.by === 'claude' && ccCode() ? `<div class="rem-cc-row"><button type="button" class="rem-cc" data-action="rem-cc" data-v="${x.id}">🎙 علّق لـClaude</button></div>` : '';
  return `<li class="${x.done ? 'got' : ''}${cc ? ' rem-wrap' : ''}">${head}${go}${withDelete ? `<button type="button" class="fin-del rem-edit" data-action="rem-edit" data-v="${x.id}" aria-label="عدّل">✎</button>` : ''}${withDelete ? `<button type="button" class="fin-del${armed ? ' armed' : ''}" data-action="rem-del" data-v="${x.id}" aria-label="حذف">${armed ? 'متأكد؟' : '✕'}</button>` : ''}${cc}</li>`;
}
const remForm = () => `<form class="idea-quick shop-add rem-add" data-rem-form autocomplete="off">
    ${remEdHTML(null, 'تذكير جديد، مثل: أعد الكتاب لصاحبه')}
    <button type="submit" class="primary">${icon('plus')}</button>
    ${remTimeHTML()}
  </form>`;

// «اليوم»: what is still to remember, and what was done today (struck through until the day ends)
function remindersTodayHTML() {
  const items = [...remActive(), ...remDoneToday()];
  if (!items.length) return '';
  return todayBlock('التذكيرات', 'reminders', `<ul class="shop-list">${items.map((x) => remRow(x, false)).join('')}</ul>`);
}

function viewReminders() {
  const act = remActive();
  const done = S.reminders.filter((x) => x.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)));
  return `${moreCrumb()}
  <section class="section">
    <div class="section-head"><h2>التذكيرات</h2>${act.length ? `<small class="num">باقٍ ${act.length}</small>` : ''}</div>
    <p class="note-text explain">ما تحتاج أن تتذكره ولا يدخل في المهام أو الأهداف أو القوائم أو الأفكار. يظهر في «اليوم»، ويذكّرك به التطبيق حين تفتحه بعد أربع ساعات من آخر تذكير.</p>
    ${remForm()}
    ${act.length ? `<ul class="shop-list">${act.map((x) => remRow(x, true)).join('')}</ul>` : emptyHTML('لا تذكيرات', 'أضف ما تريد ألا تنساه.')}
  </section>
  ${done.length ? `<details class="panel shop-done"><summary>تم (${done.length})</summary><ul class="shop-list">${done.map((x) => remRow(x, true)).join('')}</ul></details>` : ''}`;
}

// on opening the app: the reminders again, at most once every four hours
function remindPopup(force) {
  // the app's data not loaded yet (app.js comes after this file, and slowly on a first opening): in a moment
  if (typeof S === 'undefined') { setTimeout(() => remindPopup(force), 1000); return; }
  const act = remActive().filter((x) => !x.nobox);
  // not over something being written: any open sheet (a task, a project…), a note or a journal entry
  const busy = !!document.querySelector('dialog[open]') || (typeof mstate !== 'undefined' && !!mstate) || (typeof jstate !== 'undefined' && !!jstate);
  if (!act.length || busy) return;
  const last = Number(S.settings.remShown) || 0;
  if (!force && Date.now() - last < REMIND_EVERY) return;
  S.settings.remShown = Date.now();
  save();
  ldraft = { kind: 'remshow', id: 'x', isNew: false };
  $('libForm').innerHTML = `${sheetHead('تذكيراتك')}
    <ul class="shop-list">${act.map((x) => remRow(x, false)).join('')}</ul>
    <div class="sheet-actions"><button type="button" class="primary" data-action="lib-close">حسناً</button></div>`;
  showLib();
}

// the header's «تذكير» button: write a reminder from any page, like «فكرة»
function openRemQuick() {
  ldraft = { kind: 'remquick', id: 'x', isNew: true };
  $('libForm').innerHTML = `${sheetHead('🔔 تذكير جديد')}
    ${remEdHTML(null, 'مثل: أعد الكتاب لصاحبه')}
    ${remTimeHTML()}
    <div class="sheet-actions"><button type="submit" class="primary">احفظ التذكير</button></div>`;
  qxReset();
  showLib();
  setTimeout(() => remEdFocus($('libForm')), 50);
}
function saveRemQuick() { return ldraft.editId ? remEditSave() : remAddFrom($('libForm').querySelector('.rem-ed'), $('libForm')); }
// (his request «ضع القدرة على التعديل على التذكيرات الموجودة!»): ✎ beside each reminder on its page opens it in the
// same small form, its text and its alarm filled in as they are
function openRemEdit(x) {
  ldraft = { kind: 'remquick', id: 'x', isNew: false, editId: x.id };
  $('libForm').innerHTML = `${sheetHead('✎ تعديل التذكير')}
    ${remEdHTML(x)}
    ${remTimeHTML()}
    <div class="sheet-actions"><button type="submit" class="primary">احفظ التعديل</button></div>`;
  const root = $('libForm');
  qxReset();
  remFill(root, x);
  ldraft.was = remFormSig(root);
  showLib();
}
// its alarm's fields as saved
function remFill(root, x) {
  const f = (n) => root.querySelector(`[name="${n}"]`);
  const set = (n, v, touch) => { const el = f(n); if (el && v !== undefined && v !== null) { el.value = String(v); if (touch) el.dataset.touched = '1'; } };
  const bx = f('rbox'); if (bx) bx.checked = !x.nobox;
  set('rurl', x.url || '');
  if (!remTimed(x)) { remRepShow(root); return; }
  set('day', x.due);
  if (x.pr) {
    root.querySelector('[name="rmode"][value="p"]').checked = true;
    for (const c of root.querySelectorAll('[name="prn"]')) c.checked = (x.pr.names || [x.pr.name]).includes(c.value);
    set('prel', x.pr.off ? (x.pr.off < 0 ? 'before' : 'after') : 'at');
    const m = Math.abs(x.pr.off);
    if (m) { const sel = f('prm'); if (![...sel.options].some((o) => Number(o.value) === m)) sel.insertAdjacentHTML('beforeend', `<option value="${m}">بـ ${minsWord(m)}</option>`); sel.value = String(m); }
  } else {
    set('at', x.times[0]);
    const box = root.querySelector('.rem-more');
    for (const t of x.times.slice(1)) box.insertAdjacentHTML('beforeend', `<input type="time" name="atx" aria-label="ساعة أخرى" value="${t}">`);
  }
  f('rsil').checked = !!x.silent;
  const r = x.rep;
  if (r) {
    set('ru', r.u); set('rn', r.n); set('rh', Math.floor(r.iv / 60)); set('rmi', r.iv % 60); set('rto', r.to);
    for (const c of root.querySelectorAll('[name="rd"]')) { c.checked = r.days.includes(Number(c.value)); c.dataset.touched = '1'; }
    set('rcal', r.cal); set('rmm', r.mm); set('rmd', r.mds.join('، '), true); set('rnth', r.nth, true); set('rwd', r.wd, true);
    if (r.count) { set('re', 'count'); set('rcount', r.count); } else if (r.until) { set('re', 'date'); set('runtil', r.until); }
    root.querySelector('.rem-rep').open = true;
  }
  remRepShow(root);
}
// its alarm's fields, to know whether they were changed
const remFormSig = (root) => JSON.stringify([...root.querySelectorAll('.rem-time [name]:not([name="rbox"]), .rem-rep [name]')].map((el) => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value)));
function remEditSave() {
  const x = S.reminders.find((r) => r.id === ldraft.editId);
  if (!x) return true;
  const root = $('libForm');
  const rd = remEdRead(root.querySelector('.rem-ed'));
  const text = rd.html ? rd.texts[0] || '' : rd.texts.join(' ');
  if (!text) { toast('اكتب التذكير أولاً.'); return false; }
  const url = remUrlRead(root);
  if (url === null) return false;
  const same = remFormSig(root) === ldraft.was;
  // its alarm left as it was: kept as it is, even if its hour has passed
  const when = same ? null : remRead(root);
  if (!same && !when) return false;
  x.text = text; x.html = rd.html; x.url = url; x.updated = Date.now();
  x.nobox = !(root.querySelector('[name="rbox"]') || { checked: true }).checked;
  if (when) {
    Object.assign(x, normalizeReminder({ ...x, time: '', pr: null, silent: false, ...when, nobox: x.nobox, id: x.id }));
    // a new hour rings anew: what it rang or snoozed before goes
    for (const o of [S.fired, S.snoozed]) for (const k of Object.keys(o)) if (k.startsWith(`${REM_PRE}${x.id}|`) || k.startsWith(`${REM_PRE}${x.id}@`)) delete o[k];
  }
  save(); render();
  const nx = when && remTimed(x) ? remNext(x) : null;
  if (nx) ensureNotifPermission();
  toast(nx ? `حُفظ التعديل، ويرنّ منبهه ${remWhenOf(nx)}` : 'حُفظ التعديل');
  return true;
}
// a reminder written in a small form: the header's «تذكير», and «🔔 تذكير» in the reader (v230)
function remAddFrom(input, root) {
  const { texts, html } = remEdRead(input);
  if (!texts.length) { toast('اكتب التذكير أولاً.'); return false; }
  const url = remUrlRead(root);
  if (url === null) return false;
  const when = remRead(root);
  if (!when) return false;
  for (const text of texts) S.reminders.push(normalizeReminder({ text, html, ...when, url }));
  // just written, so just seen: the next reminder comes four hours from now
  S.settings.remShown = Date.now();
  save();
  const nx = remTimed(normalizeReminder(when)) ? remNext(normalizeReminder(when)) : null;
  if (nx) ensureNotifPermission();
  toast(nx ? `حُفظ، ويرنّ منبهه ${remWhenOf(nx)}` : `حُفظ في «${pageName('reminders')}»`);
  return true;
}

// v287, his request «رقم سري عشان أشوف اللي ظاهر في الرئيسية بحيث لو كان أحد عند الجوال وأنا ماني عنده ما يشوف» and his
// choice «أ: نص التذكير على الشاشة»: with a secret number set, a reminder's alarm on the screen (the window, the
// notification) shows «🔒 تذكير» only, its text after the number is written there. Kept on this phone alone (a hash)
const REM_PIN_KEY = 'mahami-rempin';
const remPinHash = () => { try { return localStorage.getItem(REM_PIN_KEY) || ''; } catch { return ''; } };
async function remPinOf(pin) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`wai-rem:${enDigits(String(pin)).trim()}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const REM_LOCKED = '🔒 تذكير';
function remPinHTML() {
  const on = !!remPinHash() && !remUi.pinEdit;
  return `<section class="panel" id="remPinBox">
    <h2>🔒 الرقم السري للتذكيرات</h2>
    ${on ? `<p class="note-text">موضوع: لا يظهر نص أي تذكير على الشاشة إلا به.</p>
      <div class="btn-row"><button type="button" class="ghost" data-action="rem-pin-edit">غيّره</button><button type="button" class="ghost${remUi.pinDel ? ' danger' : ''}" data-action="rem-pin-del">${remUi.pinDel ? 'متأكد؟' : 'أزله'}</button></div>`
    : `<p class="note-text">إذا وضعته لا يظهر نص أي تذكير على الشاشة إلا به. أربعة أرقام فأكثر، في هذا الجوال وحده.</p>
      <div class="btn-row" style="flex-wrap:nowrap"><input type="text" id="remPinIn" class="pin-dots" inputmode="numeric" autocomplete="off" data-novoice aria-label="الرقم السري" style="flex:1;min-width:0"><button type="button" class="primary" data-action="rem-pin-save">احفظه</button></div>`}
  </section>`;
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action^="rem-pin-"]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'rem-pin-edit') { remUi.pinEdit = true; render(); setTimeout(() => { const x = $('remPinIn'); if (x) x.focus(); }, 50); return; }
  if (action === 'rem-pin-del') {
    if (!remUi.pinDel) { remUi.pinDel = true; render(); setTimeout(() => { if (remUi.pinDel) { remUi.pinDel = false; render(); } }, 4000); return; }
    remUi.pinDel = false;
    try { localStorage.removeItem(REM_PIN_KEY); } catch {}
    save(); render(); toast('أُزيل الرقم السري، ويظهر نص التذكير على الشاشة.');
    return;
  }
  if (action === 'rem-pin-save') {
    const pin = enDigits(($('remPinIn') || {}).value || '').trim();
    if (!/^\d{4,12}$/.test(pin)) { toast('اكتب أربعة أرقام فأكثر.'); return; }
    const h = await remPinOf(pin);
    try { localStorage.setItem(REM_PIN_KEY, h); } catch {}
    remUi.pinEdit = false;
    // the Android app takes it with the alarms (native.js)
    save(); render(); toast('حُفظ الرقم السري.');
  }
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action^="rem-"]');
  if (!el) return;
  const { action, v } = el.dataset;
  if (action === 'rem-quick') { openRemQuick(); return; }
  if (action.startsWith('rem-pin-')) return;
  if (action === 'rem-addtime') { const box = el.parentElement.querySelector('.rem-more'); box.insertAdjacentHTML('beforeend', '<input type="time" name="atx" aria-label="ساعة أخرى">'); box.lastElementChild.focus(); return; }
  const x = S.reminders.find((r) => r.id === v);
  if (!x) return;
  if (action === 'rem-edit') { openRemEdit(x); return; }
  if (action === 'rem-cc') { openCcComment(x); return; }
  // its link, in its own app or the browser (the Android app: openExternal, native.js)
  if (action === 'rem-go') { if (x.url) window.open(x.url, '_blank', 'noopener'); return; }
  if (action === 'rem-toggle') {
    x.done = !x.done; x.doneAt = x.done ? today() : ''; x.updated = Date.now();
    save(); render();
    // the sheet lists them too: its row follows
    if (el.closest('#libForm')) { el.setAttribute('aria-pressed', String(x.done)); el.parentElement.classList.toggle('got', x.done); el.querySelector('.shop-box').textContent = x.done ? '✓' : ''; }
  }
  if (action === 'rem-del') {
    // first tap asks «متأكد؟», the second deletes
    if (remUi.armed !== v) { remUi.armed = v; render(); setTimeout(() => { if (remUi.armed === v) { remUi.armed = ''; render(); } }, 4000); return; }
    remUi.armed = '';
    S.reminders = S.reminders.filter((r) => r.id !== v);
    // its alarm goes with it
    for (const o of [S.fired, S.snoozed]) for (const k of Object.keys(o)) if (k.startsWith(`${REM_PRE}${v}|`) || k.startsWith(`${REM_PRE}${v}@`)) delete o[k];
    save(); render(); toast('حُذف التذكير');
  }
});
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-rem-form]')) return;
  e.preventDefault();
  const { texts, html } = remEdRead(e.target.querySelector('.rem-ed'));
  if (!texts.length) return;
  const url = remUrlRead(e.target);
  if (url === null) return;
  const when = remRead(e.target);
  if (!when) return;
  for (const text of texts) S.reminders.push(normalizeReminder({ text, html, ...when, url }));
  // just written, so just seen: the next reminder comes four hours from now
  S.settings.remShown = Date.now();
  save(); render();
  const nx = remTimed(normalizeReminder(when)) ? remNext(normalizeReminder(when)) : null;
  if (nx) { ensureNotifPermission(); toast(`يرنّ منبهه ${remWhenOf(nx)}`); }
  remEdFocus(document.querySelector('[data-rem-form]'));
});
// opening the app, or coming back to it
setTimeout(() => { if (!(typeof SAY !== 'undefined' && SAY)) remindPopup(); }, 1500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => remindPopup(), 600); });

Object.assign(LibraryViews, { reminders: viewReminders });
// the repetition's fields follow what is chosen (and a field the owner set keeps his value)
document.addEventListener('change', (e) => {
  const root = e.target.closest('[data-rem-form], #libForm');
  if (!root || !root.querySelector('.rem-rep')) return;
  if (['rmd', 'rwd', 'rnth', 'rd'].includes(e.target.name)) e.target.dataset.touched = '1';
  remRepShow(root);
});
// «كلها»: the five prayers (the sunrise apart); it is ticked while they all are
function remPrAll(root) { const all = root.querySelector('[name="prall"]'); if (all) all.checked = REM_FIVE.every((k) => (root.querySelector(`[name="prn"][value="${k}"]`) || {}).checked); }
document.addEventListener('change', (e) => {
  const g = e.target.closest('.rem-prs');
  if (!g) return;
  if (e.target.name === 'prall') for (const c of g.querySelectorAll('[name="prn"]')) { if (REM_FIVE.includes(c.value)) c.checked = e.target.checked; }
  remPrAll(g);
}, true);
document.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('.rem-rep') && e.target.open) remRepShow(e.target.closest('[data-rem-form], #libForm') || e.target); }, true);

// ——— «Claude مديرك» (his request, 29 Dec 2026, by voice: «أريد أن الذكاء الاصطناعي يكون لي مثل المدير الشخصي… ذكرني
// الساعة 9 بكذا… واكتب لي فيها شيء يلهمني», «ترسل لي مباشرة», «وأعلق على التذكيرات هناك بصوت فيصلك»; his choice «نعم،
// ابنه» after the pictures). Claude sets a reminder for him from a chat: the Android app takes it at once (ClaudeMsg), and
// here it joins «التذكيرات» marked «من Claude». His comment on it («🎙 علّق») goes to Claude's box, read by Claude the
// next time. The code pasted once in the settings is this phone's (kept on it alone, not synced): it is what Claude
// sends to and what the comments are written under
const CC_KEY = 'mahami-claude';
const CC_BOX = 'https://firestore.googleapis.com/v1/projects/alwaei-75923/databases/(default)/documents/u/';
const ccCode = () => { try { return localStorage.getItem(CC_KEY) || ''; } catch { return ''; } };
const ccOk = (c) => /^[A-Za-z0-9_-]{16,64}$/.test(c);
// a reminder from Claude, taken from the Android app (native.js): added once, as he may delete it after
function ccTake(r) {
  if (!r || !r.id || !r.text || S.reminders.some((x) => x.id === r.id)) return false;
  S.reminders.push(normalizeReminder({ ...r, by: 'claude' }));
  if (typeof actRem === 'function') actRem(S.reminders[S.reminders.length - 1], Date.now()); // «نشاطات Claude» (v353)
  return true;
}
// v320, «قل لـClaude» on the home screen (his choice «أ: نعم، ابنه وانشره» after the picture): his words, said in its
// window, read here as the quick add reads them (a hidden page of the app, ?say=1, data untouched): the reminder, a line
// of when it rings, and its alarms in the page's own keys; the app sets them, and the reminder comes back by sayTake
function sayParse(text) {
  const raw = String(text || '').trim(), p = SmartParse.parse(raw), t0 = today(), now = Date.now();
  const words = (p.title || raw).trim();
  if (!words) return null;
  const all = p.days && p.days.length === 7;
  const rep = p.kind === 'repeat' && p.days && p.days.length ? normalizeRemRep({ u: all ? 'd' : 'w', n: 1, days: all ? [] : p.days, until: p.until || '' }) : null;
  const pr = p.prayer ? remPrNorm({ names: [p.prayer.name], off: p.prayer.offset }) : null;
  const timed = !!(p.time || pr);
  let r = normalizeReminder({ text: words, due: timed ? (rep ? p.start || t0 : p.due || t0) : '', times: p.time ? [p.time] : [], rep: timed ? rep : null, pr });
  let slots = timed ? remSlots(r, now + 1000) : [];
  // the hour already passed today: tomorrow (as the quick add does)
  if (timed && !slots.length && !rep && r.due === t0) { r.due = addDays(t0, 1); slots = remSlots(r, now + 1000); }
  const lock = !!remPinHash();
  const alarms = slots.map((x) => ({ key: x.key, id: remSlotId(r, x.tm), at: x.at, title: digitsOut(remNoteTitle(r, x.tm)), body: digitsOut(lock ? REM_LOCKED : r.text), ...(lock ? { lock: true, full: digitsOut(r.text) } : {}) }));
  const nx = slots[0];
  const when = !timed ? 'يُضاف إلى «التذكيرات» بلا منبه' : nx ? `يرنّ: ${dueLabel(nx.d)}${pr && !rep ? ' ' + remPrText(pr) : ''} (${fmtMin(minutesOf(nx.tm))})${rep ? ' | ' + remRepText(r) : ''}` : pr && !prayerTimes(t0) ? 'أوقات الصلاة غير مضبوطة: اضبط مدينتك في «الإعدادات» أولاً' : 'لم أجد له وقتاً قادماً';
  return { r, alarms, when: digitsOut(when), text: digitsOut(r.text) };
}
// the reminder he said, from the app (a pending event «say-rem»): once
function sayTake(r) {
  if (!r || !r.id || !r.text || S.reminders.some((x) => x.id === r.id)) return false;
  S.reminders.push(normalizeReminder({ ...r, by: '' }));
  return true;
}
// the Android app listens to this code (a new app, or the code changed)
function ccListen() {
  const N = window.WaiNative;
  if (!N || typeof N.claudeCode !== 'function') return;
  const c = ccCode();
  try { if ((N.claudeCodeNow ? N.claudeCodeNow() : '') !== c) N.claudeCode(c); } catch {}
}
function ccHTML() {
  const c = ccCode(), app = !!(window.WaiNative && window.WaiNative.claudeCode);
  return `<section class="panel" id="ccBox">
    <h2>🤝 Claude مديرك</h2>
    ${c && !remUi.ccEdit ? `<p class="note-text">مربوط ✓ ما يضعه لك Claude من تذكيرات يصل إلى «التذكيرات» ويرنّ في وقته.</p>
      ${app ? '' : '<p class="note-text">تصلك التذكيرات في تطبيق أندرويد وحده.</p>'}
      ${ccdHTML()}
      <div class="btn-row"><button type="button" class="ghost" data-action="cc-edit">غيّر الرمز</button><button type="button" class="ghost${remUi.ccDel ? ' danger' : ''}" data-action="cc-del">${remUi.ccDel ? 'متأكد؟' : 'افصله'}</button></div>`
    : `<p class="note-text">الصق هنا الرمز الذي أعطاك إياه Claude، مرة واحدة.</p>
      <div class="btn-row" style="flex-wrap:nowrap"><input type="text" id="ccIn" data-novoice dir="ltr" autocomplete="off" aria-label="الرمز" style="flex:1;min-width:0"><button type="button" class="primary" data-action="cc-save">احفظه</button></div>`}
  </section>`;
}
function openCcComment(x) {
  ldraft = { kind: 'cccomment', id: x.id, isNew: false };
  $('libForm').innerHTML = `${sheetHead('🎙 علّق لـClaude')}
    <p class="note-text">على: ${esc(x.text.length > 90 ? `${x.text.slice(0, 90)}…` : x.text)}</p>
    <label class="field"><span>تعليقك (اضغط الميكروفون وتكلم)</span><textarea id="ccText" rows="4" dir="rtl" data-raw></textarea></label>
    <div class="sheet-actions"><button type="button" class="primary" data-action="cc-send" data-v="${x.id}">أرسله إلى Claude</button></div>`;
  showLib();
  setTimeout(() => { const t = $('ccText'); if (t) t.focus(); }, 80);
}
async function ccSend(id, btn) {
  const t = $('ccText'), text = t ? t.value.trim() : '', x = S.reminders.find((r) => r.id === id), c = ccCode();
  if (!text) { toast('اكتب تعليقك أو قله أولاً.'); return; }
  if (!x || !ccOk(c)) return;
  btn.disabled = true; btn.textContent = 'يُرسل…';
  try {
    const res = await fetch(`${CC_BOX}${c}/c`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { t: { stringValue: text.slice(0, 3900) }, r: { stringValue: x.id }, rt: { stringValue: x.text.slice(0, 500) }, at: { integerValue: String(Date.now()) } } }) });
    if (!res.ok) throw new Error(res.status);
    closeLib();
    toast('وصل تعليقك إلى Claude ✓');
  } catch {
    btn.disabled = false; btn.textContent = 'أرسله إلى Claude';
    toast('لم يُرسل: تحقق من الإنترنت ثم أعد المحاولة.');
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action^="cc-"]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'cc-send') { ccSend(el.dataset.v, el); return; }
  if (action === 'cc-edit') { remUi.ccEdit = true; render(); setTimeout(() => { const x = $('ccIn'); if (x) x.focus(); }, 50); return; }
  if (action === 'cc-del') {
    if (!remUi.ccDel) { remUi.ccDel = true; render(); setTimeout(() => { if (remUi.ccDel) { remUi.ccDel = false; render(); } }, 4000); return; }
    remUi.ccDel = false;
    if (ccdOn()) ccdOff(); // (v321) what was sent under this code goes with it
    try { localStorage.removeItem(CC_KEY); } catch {}
    ccListen(); render(); toast('فُصل: لا يصلك شيء من Claude.');
    return;
  }
  if (action === 'cc-save') {
    const c = (($('ccIn') || {}).value || '').replace(/\s+/g, '');
    if (!ccOk(c)) { toast('الرمز لا يصح. الصقه كما أعطاك إياه Claude.'); return; }
    if (ccdOn() && c !== ccCode()) ccdOff(); // (v321) what was sent under the old code goes; he turns it on again
    try { localStorage.setItem(CC_KEY, c); } catch {}
    remUi.ccEdit = false;
    ccListen(); render(); toast('رُبط ✓ ما يضعه لك Claude يصلك الآن.');
  }
});
setTimeout(() => { if (typeof S !== 'undefined') ccListen(); }, 2500);

// ——— «أطلِع Claude على بياناتي» (v321; his request, 29 Dec 2026, by voice: «أنا أقول لك مثلا أنجزت اليوم كذا كذا،
// وتسجل أنت… في التطبيق» «إلا الكتب طبعا والمقالات» «لكن لا أريد بخطوات طويلة», and his «يلا ابنه وانشر» after the
// picture). With the switch on, this phone sends Claude what the sync file holds (never «مؤلفاتي», never its lock's key),
// locked here with the code of «Claude مديرك» before it leaves (AES-GCM, key from the code by PBKDF2), into Claude's box;
// Claude reads it with the service key. What Claude records comes back as locked requests that the app applies itself
// (the same `toggle` as a tap; an item through its collection's normalizer), then deletes, and tells him in a line.
// The switch is this phone's alone (not synced). Turning it off stops sending and deletes what was sent.
const CCD_KEY = 'mahami-ccdata';
const ccdOn = () => { try { return localStorage.getItem(CCD_KEY) === '1' && ccOk(ccCode()); } catch { return false; } };
const ccdMeta = () => { try { return JSON.parse(localStorage.getItem(`${CCD_KEY}-m`)) || {}; } catch { return {}; } };
const ccdMetaSet = (m) => { try { localStorage.setItem(`${CCD_KEY}-m`, JSON.stringify(m)); } catch {} };
const CCD_CHUNK = 700000; // bytes in one Firestore document (its cap is 1 MiB)
let ccdKeyMemo = null, ccdTimer = 0, ccdBusy = false;
async function ccdKey() {
  const c = ccCode();
  if (ccdKeyMemo && ccdKeyMemo.c === c) return ccdKeyMemo.k;
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(c), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: new TextEncoder().encode('alwaei-claude-data'), iterations: 150000, hash: 'SHA-256' },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  ccdKeyMemo = { c, k };
  return k;
}
const ccdPipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function ccdLock(obj) {
  const zip = await ccdPipe(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await ccdKey(), zip));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return out;
}
async function ccdOpen(bytes) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await ccdKey(), bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(await ccdPipe(pt, new DecompressionStream('gzip'))));
}
const ccdB64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const ccdUn64 = (b) => Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0));
const ccdUrl = (p) => `${CC_BOX}${ccCode()}/${p}`;
// what Claude sees: the sync file's content without «مؤلفاتي»'s lock key
function ccdData() {
  const d = Sync.snapshot();
  if (d.settings) delete d.settings.wrKey;
  delete d.claudeLog; // («نشاطات Claude», v353: Claude's own log, his to watch, not sent back to it)
  delete d.at;
  return d;
}
async function ccdHash(s) {
  return ccdB64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
}
async function ccdSend(force) {
  if (!ccdOn() || ccdBusy || SAY || !navigator.onLine) return;
  ccdBusy = true;
  try {
    // (v359) the page he is at in a book (rdAt) changes with every page turned: alone it sends nothing (the whole copy went
    // each time); it goes with the next change of anything else. Claude's reminders read the rest, sent as before
    const d = ccdData(), h = await ccdHash(JSON.stringify({ ...d, books: (d.books || []).map((b) => { const { rdAt, ...x } = b || {}; return x; }) })), m = ccdMeta();
    if (!force && m.h === h && m.code === ccCode()) return;
    const bytes = await ccdLock({ ...d, at: Date.now() });
    const n = Math.max(1, Math.ceil(bytes.length / CCD_CHUNK)), at = Date.now();
    for (let i = 0; i < n; i++) {
      const res = await fetch(ccdUrl(`d/${i}`), { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { b: { bytesValue: ccdB64(bytes.subarray(i * CCD_CHUNK, (i + 1) * CCD_CHUNK)) } } }) });
      if (!res.ok) throw new Error(res.status);
    }
    const res = await fetch(ccdUrl('d/m'), { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { n: { integerValue: String(n) }, at: { integerValue: String(at) } } }) });
    if (!res.ok) throw new Error(res.status);
    for (let i = n; i < (m.n || 0); i++) fetch(ccdUrl(`d/${i}`), { method: 'DELETE' }).catch(() => {});
    ccdMetaSet({ h, n, at, code: ccCode() });
    const el = document.getElementById('ccdWhen');
    if (el) el.textContent = ccdWhenText();
  } catch { /* tried again at the next change or opening */ } finally { ccdBusy = false; }
}
function ccdSoon() {
  if (!ccdOn()) return;
  clearTimeout(ccdTimer);
  ccdTimer = setTimeout(() => ccdSend(), 15000);
}
function ccdWhenText() {
  const at = ccdMeta().at;
  if (!at) return 'لم يُرسل بعد.';
  const min = Math.floor((Date.now() - at) / 60000);
  return `آخر إرسال: ${min < 1 ? 'الآن' : min < 60 ? `قبل ${min} د` : `${dueLabel(iso(new Date(at)))} ${new Date(at).toTimeString().slice(0, 5)}`} ✓`;
}
// what Claude recorded: requests in order, each applied once then deleted
function ccdApplyOp(o) {
  if (!o || typeof o !== 'object') return false;
  if (o.op === 'done') {
    const t = getTask(o.id), d = o.day || today();
    if (!t || t.bookId || doneOn(t, d)) return false;
    toggle(o.id, d, true);
    return true;
  }
  if (o.op === 'set') {
    // Claude may change a synced setting (e.g. readingGoal), never the writing key
    if (typeof o.k !== 'string' || !/^[A-Za-z0-9_]+$/.test(o.k) || o.k === 'wrKey' || !('v' in o)) return false;
    if (o.v === null) delete S.settings[o.k]; else S.settings[o.k] = o.v;
    return true;
  }
  const list = typeof o.c === 'string' && o.c !== 'claudeLog' && Sync.collections.includes(o.c) ? S[o.c] : null; // (v353: Claude never writes its own log)
  if (!list) return false;
  if (o.op === 'put' && o.item && typeof o.item === 'object') {
    const norm = Sync.normOf(o.c), item = norm ? norm({ ...o.item }) : { ...o.item };
    if (!item.id) item.id = uid();
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    return true;
  }
  // (v355) some fields of an item as it is now, the rest left as he has it (put replaces it whole)
  if (o.op === 'patch' && o.id && o.f && typeof o.f === 'object' && !Array.isArray(o.f)) {
    const i = list.findIndex((x) => x.id === o.id);
    if (i < 0) return false;
    const f = { ...o.f }; delete f.id;
    const norm = Sync.normOf(o.c);
    list[i] = norm ? norm({ ...list[i], ...f }) : { ...list[i], ...f };
    return true;
  }
  if (o.op === 'del' && o.id) {
    const i = list.findIndex((x) => x.id === o.id);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }
  return false;
}
let ccdPulling = false;
async function ccdPull(live) {
  if (typeof S === 'undefined' || !ccdOn() || ccdPulling || SAY || !navigator.onLine) return; // (S first: this file loads before app.js, v329)
  ccdPulling = true;
  try {
    const res = await fetch(`${ccdUrl('q')}?pageSize=100`, live && typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(10000) } : {});
    if (!res.ok) return;
    const docs = ((await res.json()).documents || []).sort((a, b) => (a.name < b.name ? -1 : 1));
    if (!docs.length) return;
    const opened = [];
    for (const doc of docs) {
      let req = null;
      try { req = await ccdOpen(ccdUn64(((doc.fields || {}).b || {}).bytesValue || '')); } catch { req = null; }
      opened.push({ doc, req });
    }
    // (v329) the live check: if he began writing or opened a window meanwhile, nothing is applied now; the next check takes it
    if (live && (document.visibilityState !== 'visible' || !ccdIdle())) return;
    const said = [];
    let changed = false;
    for (const { doc, req } of opened) {
      if (req) {
        // (v353) «نشاطات Claude»: each change described before it is applied (a deleted item keeps its name), kept if applied
        const lines = [];
        let tab = '';
        for (const o of req.ops || []) {
          let d = null;
          try { d = typeof actOpLine === 'function' ? actOpLine(o) : null; } catch { d = null; }
          const ok = ccdApplyOp(o);
          if (ok) changed = true;
          if (d && (ok || d.always)) { lines.push(d.line); if (!tab && d.tab) tab = d.tab; }
        }
        if (req.say) said.push(String(req.say));
        if ((lines.length || req.say) && typeof actLog === 'function' && actLog({ id: `q:${String(doc.name || '').split('/').pop()}`, at: actReqAt(doc), say: req.say, why: req.why, lines, tab })) changed = true;
      }
      await fetch(`https://firestore.googleapis.com/v1/${doc.name}`, { method: 'DELETE' }).catch(() => {});
    }
    if (changed) { save(); render(); if (typeof advAuto === 'function') setTimeout(advAuto, 500); } // (Claude's notes on the week's review: the advisor writes its last version, v333)
    if (said.length) toast(`سجّل Claude: ${said.join(' | ')}`);
  } catch { /* again at the next opening */ } finally { ccdPulling = false; }
}
async function ccdOff() {
  const m = ccdMeta();
  try { localStorage.removeItem(CCD_KEY); } catch {}
  ccdMetaSet({});
  const del = (p) => fetch(ccdUrl(p), { method: 'DELETE' }).catch(() => {});
  for (let i = 0; i < Math.max(m.n || 0, 1); i++) await del(`d/${i}`);
  await del('d/m');
}
function ccdHTML() {
  const on = ccdOn();
  return `<label class="switch"><input type="checkbox" id="ccdOn"${on ? ' checked' : ''}><span><b>أطلِع Claude على بياناتي</b><br><small class="muted">مقفلة برمزك، عدا «مؤلفاتي». يقرؤها Claude ويسجّل فيها ما تطلبه منه.</small></span></label>
    ${on ? `<p class="note-text" id="ccdWhen">${ccdWhenText()}</p>` : ''}`;
}
document.addEventListener('change', async (e) => {
  if (!e.target || e.target.id !== 'ccdOn') return;
  if (e.target.checked) {
    try { localStorage.setItem(CCD_KEY, '1'); } catch {}
    render();
    toast('شُغّل: يصل Claude ما في تطبيقك، عدا «مؤلفاتي».');
    await ccdSend(true); ccdPull();
  } else {
    await ccdOff(); render();
    toast('أُطفئ: لا يُرسل شيء، ومُحي ما أُرسل.');
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(ccdPull, 800); });
// (v329, his «نعم ابنها لي» and «اقل ثواني، اريد اقل ثواني»: what Claude records shows up within seconds while the app is
// open, not only when he opens it) every 2 seconds, while the page is on the screen, the box is asked again; but only while
// he is not writing or choosing: no field or editor in use, and no window open (a sheet, the alarm, the reader…), so a
// change from Claude never lands under what he is doing; it waits until he closes it. (An empty box costs one read.)
function ccdIdle() {
  const a = document.activeElement;
  if (a && a !== document.body && (a.isContentEditable || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'
    || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/.test(a.type)))) return false;
  if (document.querySelector('dialog[open], #alarm:not([hidden])')) return false;
  try { if (typeof mstate !== 'undefined' && mstate) return false; if (typeof jstate !== 'undefined' && jstate) return false; if (typeof hzs !== 'undefined' && hzs) return false;
    if (typeof wrState !== 'undefined' && wrState) return false; if (typeof rdState !== 'undefined' && rdState) return false; if (typeof piState !== 'undefined' && piState) return false; } catch {}
  return true;
}
setInterval(() => { if (typeof S !== 'undefined' && document.visibilityState === 'visible' && ccdOn() && ccdIdle()) ccdPull(true); }, 2000);
window.addEventListener('online', () => { ccdSoon(); ccdPull(); });
setTimeout(() => { if (typeof S !== 'undefined') { ccdPull(); ccdSend(); } }, 4000);
