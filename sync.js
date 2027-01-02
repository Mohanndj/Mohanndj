'use strict';
// Cloud sync through a secret GitHub Gist in the user's own account.
// Three-way merge (last synced copy vs. this device vs. the cloud) keeps changes made on
// different devices; when the same item changed in both places, this device wins.

const Sync = (() => {
  const KEY = 'mahami-sync';
  const FILE = 'mahami.json';
  const DESC = 'Mahami app data — بيانات تطبيق مهامي (لا تعدّل هذا الملف يدوياً)';
  const API = 'https://api.github.com';
  const COLLECTIONS = ['tasks', 'projects', 'memos', 'books', 'benefits', 'sessions', 'inspire', 'archive', 'ideas', 'journal', 'jtemplates', 'hifz', 'hplans', 'finPlans', 'finDebts', 'finRights', 'finProjects', 'finTx', 'cvs', 'meals', 'mealDone', 'shop', 'lists', 'fines', 'reports', 'subs', 'later', 'weeks', 'people', 'decisions', 'quits', 'reminders', 'study', 'kunnasha', 'wrIdeas', 'roles', 'kgoals', 'advisor', 'claudeLog', 'sciRev'];
  const SETTINGS_KEYS = ['name', 'accent', 'theme', 'size', 'font', 'digits', 'hijri', 'sound', 'prayer', 'readingGoal', 'readingGoalFrom', 'voice', 'finActive', 'currency', 'health', 'payDay', 'todayOrder', 'todayHidden', 'moreOrder', 'smartMode', 'closeAt', 'closed', 'explain', 'pin', 'askTime', 'moreLook', 'closeSkip', 'decTpl', 'benCats', 'affTabs', 'affOnce', 'benApps', 'benGo', 'benRecShare', 'calType', 'wrKey', 'lbShelves', 'aiRules', 'wrPlan', 'advRules', 'advAbout', 'advCR', 'wrChat'];

  let cfg = load();
  let busy = false;
  let timer = null;
  let applying = false;
  let lastError = '';

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  }
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {}
  }

  async function ghRes(path, opts = {}, extra = {}) {
    const res = await fetch(API + path, {
      ...opts,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        Authorization: `Bearer ${cfg.token}`,
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...extra,
      },
    });
    if (res.status === 304) return res; // (v256) the light check: nothing changed
    if (res.status === 401) throw new Error('auth');
    if (res.status === 403 || res.status === 429) throw new Error(res.headers.get('x-ratelimit-remaining') === '0' ? 'ratelimit' : 'forbidden');
    if (res.status === 404) throw new Error('notfound');
    if (!res.ok) throw new Error('http' + res.status);
    return res;
  }
  async function gh(path, opts = {}) {
    const res = await ghRes(path, opts);
    return res.status === 204 ? null : res.json();
  }

  // ---------- snapshot and merge ----------
  function snapshot() {
    const out = { v: 1, app: APP_VERSION, at: Date.now() };
    for (const c of COLLECTIONS) out[c] = (S[c] || []).filter((x) => !(c === 'inspire' && x.type === 'image'));
    out.settings = {};
    for (const k of SETTINGS_KEYS) if (k in S.settings) out.settings[k] = S.settings[k];
    return JSON.parse(JSON.stringify(out));
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const idList = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => isObj(x) && x.id);
  // an item changed on both sides is merged field by field (so a field this device recalculated by
  // itself, a reading task's due date say, never throws away a session ticked on the other device);
  // maps (completions, counts) key by key, lists of items with ids item by item; a real clash keeps this device's
  function merge3(b, l, r, noBase) {
    if (noBase) return r;
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    if (isObj(l) && isObj(r)) {
      const B = isObj(b) ? b : {}, out = {};
      for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
        let v;
        if (k in l && k in r) v = merge3(B[k], l[k], r[k]);
        else if (k in l) v = k in B && same(l[k], B[k]) ? undefined : l[k]; // deleted there, unchanged here
        else v = k in B && same(r[k], B[k]) ? undefined : r[k];
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if ((idList(l) || idList(r)) && Array.isArray(l) && Array.isArray(r)) return mergeList(Array.isArray(b) ? b : [], l, r);
    // a list of plain values made on both sides at once (eaten items of the same day): both kept
    if (b === undefined && Array.isArray(l) && Array.isArray(r) && [...l, ...r].every((x) => !isObj(x))) return [...new Set([...l, ...r])];
    // a list of day entries without ids (a book's reading log: one entry a day) changed on both sides: merged day by day,
    // so the pages read on the other device in those days are not lost
    if (Array.isArray(l) && Array.isArray(r) && (dayList(l) || dayList(r)) && [b, l, r].every((x) => !Array.isArray(x) || !x.length || dayList(x))) return mergeDays(Array.isArray(b) ? b : [], l, r);
    return l;
  }
  const dayList = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => isObj(x) && typeof x.d === 'string' && !('id' in x)) && new Set(a.map((x) => x.d)).size === a.length;
  function mergeDays(b, l, r) {
    const B = new Map(b.map((x) => [x.d, x])), L = new Map(l.map((x) => [x.d, x])), R = new Map(r.map((x) => [x.d, x]));
    const out = [];
    for (const d of new Set([...L.keys(), ...R.keys()])) {
      let v;
      if (L.has(d) && R.has(d)) v = merge3(B.get(d), L.get(d), R.get(d));
      else if (L.has(d)) v = B.has(d) && same(L.get(d), B.get(d)) ? undefined : L.get(d); // deleted there, unchanged here
      else v = B.has(d) && same(R.get(d), B.get(d)) ? undefined : R.get(d);
      if (v !== undefined) out.push(v);
    }
    return out.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0));
  }

  // (v148) what this device recalculates by itself on every redraw (a linked science's, book's or plan's days, a reading task's
  // date, title and state) is not «edited here»: a thing deleted on the other device («حذف كل البيانات» say) stays deleted
  const DERIVED = { study: ['days'], hplans: ['days'], books: ['rdays'], tasks: ['title', 'due', 'done', 'doneAt', 'target', 'unit', 'repeat', 'left'] };
  const bare = (c, x) => {
    const ks = DERIVED[c];
    if (!ks || !isObj(x) || (c === 'tasks' && !x.bookId)) return x;
    const y = { ...x };
    for (const k of ks) delete y[k];
    return y;
  };
  // older: the cloud was written by an older version (another device not updated yet). An item field it does not know
  // is dropped by its normalizer, so it comes missing from there: not a deletion, this device's stays (a book's reading
  // project bk, a task's minimum and maximum were lost so, and the book got a floating reading goal again)
  function mergeList(base = [], local = [], remote = [], noBase = false, c = '', older = false) {
    const B = new Map(base.map((x) => [x.id, x]));
    const L = new Map(local.map((x) => [x.id, x]));
    const R = new Map(remote.map((x) => [x.id, x]));
    const ids = new Set([...L.keys(), ...R.keys(), ...B.keys()]);
    const out = [];
    for (const id of ids) {
      const b = B.get(id), l = L.get(id), r = R.get(id);
      // with no earlier sync to compare (a new device, or reconnecting), the cloud's version wins
      if (l && r) {
        let m = merge3(b, l, r, noBase);
        if (older && isObj(l) && isObj(r) && isObj(m)) for (const k of Object.keys(l)) if (!(k in r) && !(k in m)) m = { ...m, [k]: l[k] };
        out.push(m);
      }
      else if (l && !r) { if (!b || !same(bare(c, l), bare(c, b))) out.push(l); } // new here, or deleted in cloud but edited here
      else if (!l && r) { if (!b || !same(bare(c, r), bare(c, b))) out.push(r); } // new in cloud, or deleted here but edited in cloud
    }
    // keep this device's order, then anything new from the cloud; but when nothing was moved or added here since the
    // last sync, the cloud's order (roles moved ▲▼ on another device)
    const seq = (xs) => xs.map((x) => x.id).join('\u0001');
    const lead = !noBase && base.length && seq(local) === seq(base) ? remote : local;
    const order = new Map(lead.map((x, i) => [x.id, i]));
    return out.sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  }

  // knows: the cloud was written by this version or a newer one (a setting missing there was removed, not unknown)
  function mergeSettings(base = {}, local = {}, remote = {}, noBase = false, knows = true) {
    const out = {};
    for (const k of Object.keys(remote)) if (!SETTINGS_KEYS.includes(k)) out[k] = remote[k]; // a newer version's: kept as it came
    for (const k of SETTINGS_KEYS) {
      const l = local[k], r = remote[k], b = base[k];
      // unchanged here: the cloud's value, or its removal; with no earlier sync, the cloud's when it has one;
      // a setting an older version does not know stays; a list of items with ids (categories, apps, templates) is merged item by item
      const v = noBase ? (k in remote ? r : l) : !(k in remote) && !knows ? l : idList(l) || idList(r) ? merge3(b, l, r) : same(l, b) ? r : l;
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  // (v167) a counted goal counted on both devices since the last sync, the same day, each to its own number: the larger is
  // kept (one device's count was taken whole, and the day's mark from the other: «done» with 1 of 3), and the day's mark
  // follows the count; counted on one device only (one more, or one less), it is merged as before
  function countClash(t, B, L, R) {
    const at = (xs) => (Array.isArray(xs) ? xs.find((x) => x && x.id === t.id) : null);
    const b = at(B), l = at(L), r = at(R);
    if (!b || !l || !r || !isObj(t) || !(Number(t.target) > 1)) return t;
    const clash = (bv, lv, rv) => lv !== bv && rv !== bv && lv !== rv;
    let out = t;
    // (v334) the count that makes it done: its minimum if it has one
    const need = typeof cntNeed === 'function' ? cntNeed(normalize(t)) : Number(t.target);
    const lc = isObj(l.counts) ? l.counts : {}, rc = isObj(r.counts) ? r.counts : {}, bc = isObj(b.counts) ? b.counts : {};
    for (const d of new Set([...Object.keys(lc), ...Object.keys(rc)])) {
      if (!clash(bc[d], lc[d], rc[d])) continue;
      const v = Math.min(Number(t.target), Math.max(Number(lc[d]) || 0, Number(rc[d]) || 0));
      if (out === t) out = { ...t, counts: { ...(t.counts || {}) }, completions: { ...(t.completions || {}) } };
      out.counts[d] = v;
      if (v >= need) out.completions[d] = (l.completions || {})[d] || (r.completions || {})[d] || out.completions[d] || Date.now();
      else delete out.completions[d];
    }
    if (!t.repeat && clash(b.count, l.count, r.count)) {
      const v = Math.min(Number(t.target), Math.max(Number(l.count) || 0, Number(r.count) || 0));
      out = { ...out, count: v, done: v >= need };
      out.doneAt = out.done ? l.doneAt || r.doneAt || Date.now() : null;
    }
    return out;
  }

  // the version each newer collection came in (the ones before v330 were all known before this rule mattered)
  const SINCE = { advisor: 330, claudeLog: 353, sciRev: 354 };
  function merge(base, local, remote) {
    // what a newer version wrote and this one does not know goes on as it came
    const out = { ...remote, v: 1, app: APP_VERSION, at: Date.now() };
    const noBase = !base;
    // a collection missing from the cloud altogether was written by an older version that does not know it
    // (on another device not updated yet): not a deletion, this device's stays
    const older = !(Number(remote.app) >= APP_VERSION);
    // (v359) a base saved by a version older than a collection holds that collection only as the cloud had it (this device
    // did not know it then), not as this device's own: so an item missing here is not «deleted here». An old tablet updated
    // to a newer version erased so the weekly study card («مراجعة الأسبوع») the phone had
    const baseOf = (c) => (base && !(SINCE[c] && !(Number(base.app) >= SINCE[c])) ? base[c] : undefined);
    for (const c of COLLECTIONS) out[c] = c in remote ? mergeList(baseOf(c), local[c], remote[c], noBase, c, older) : local[c];
    if (!noBase && Array.isArray(out.tasks)) out.tasks = out.tasks.map((t) => countClash(t, base.tasks, local.tasks, remote.tasks));
    // «أكلته» of the same day marked on two devices: what either added is kept, what either removed goes
    // (as a whole list, one device's marks were lost)
    if (!noBase && base.mealDone && Array.isArray(remote.mealDone)) {
      const at = (list, id) => (list || []).find((y) => y.id === id);
      out.mealDone = out.mealDone.map((x) => {
        const b = at(base.mealDone, x.id), l = at(local.mealDone, x.id), r = at(remote.mealDone, x.id);
        if (!b || !l || !r || !Array.isArray(b.ids) || !Array.isArray(l.ids) || !Array.isArray(r.ids)) return x;
        const gone = new Set(b.ids.filter((i) => !l.ids.includes(i) || !r.ids.includes(i)));
        return { ...x, ids: [...new Set([...l.ids, ...r.ids])].filter((i) => !gone.has(i)) };
      });
    }
    out.settings = mergeSettings(base && base.settings, local.settings, remote.settings || {}, noBase, Number(remote.app) >= APP_VERSION);
    return out;
  }

  // each collection's normalizer (also for Claude's changes, «أطلِع Claude على بياناتي», reminders.js)
  const normMap = () => ({ tasks: normalize, projects: normalizeProject, memos: normalizeMemo, books: normalizeBook, benefits: normalizeBenefit, inspire: normalizeInspire, archive: normalizeArchive, ideas: normalizeIdea, journal: normalizeJournal, jtemplates: normalizeJTemplate, hifz: normalizeHifz, hplans: normalizeHPlan, finPlans: normalizeFinPlan, finDebts: normalizeDebt, finRights: normalizeRight, finProjects: normalizeFinProject, finTx: normalizeTx, cvs: normalizeCV, meals: normalizeMeal, mealDone: normalizeMealDone, shop: normalizeShop, lists: normalizeList, fines: normalizeFine, reports: normalizeReport, subs: normalizeSub, later: normalizeLater, weeks: normalizeWeek, people: normalizePerson, decisions: normalizeDecision, quits: normalizeQuit, reminders: normalizeReminder, study: normalizeScience, kunnasha: normalizeKun, wrIdeas: normalizeWrIdea, advisor: normalizeAdvChat, claudeLog: normalizeActLog, sciRev: normalizeSciRev, roles: normalizeRole, kgoals: normalizeKGoal });

  function apply(data) {
    applying = true;
    try {
      const norm = normMap();
      for (const c of COLLECTIONS) {
        const list = (data[c] || []).map((x) => (norm[c] ? norm[c](x) : x));
        if (c === 'inspire') S.inspire = [...S.inspire.filter((x) => x.type === 'image'), ...list];
        else S[c] = list;
      }
      S.roles = khWithSaw(S.roles); // «شحذ المنشار» stays, whatever came
      // (v148) a task whose week goal was deleted on one device while it was edited on the other: a recurring one goes, as
      // deleting the goal does here (kgDrop), a one-time one stays unlinked; none is left tied to a goal that is not there
      const goals = new Set(S.kgoals.map((g) => g.id));
      S.tasks = S.tasks.filter((t) => !t.kgoal || goals.has(t.kgoal) || !isRepeat(t) || t.bookId);
      for (const t of S.tasks) if (t.kgoal && !goals.has(t.kgoal)) t.kgoal = '';

      Object.assign(S.settings, data.settings || {});
      // a setting removed elsewhere (by «حذف كل البيانات») is removed here too
      if (data.settings) for (const k of SETTINGS_KEYS) if (!(k in data.settings)) delete S.settings[k];
      save();
      applyTheme();
    } finally { applying = false; }
  }

  // ---------- gist ----------
  // (v256) the gist's ETag as last read or written here: a check with it is answered «not changed» (304), nearly empty
  // and not counted against GitHub's hourly limit
  let etag = '';
  // (v359, his data use: 28 GB in December) the cloud file's version, as last read or written here (cfg.ver); a light
  // question (the last version, under a kilobyte) tells whether the cloud changed since, so the whole file (over a megabyte,
  // downloaded twice when over one) is downloaded only when it did; after this device's own upload the version is its own,
  // so nothing is downloaded again right after it
  const verOf = (g) => (g && Array.isArray(g.history) && g.history[0] && g.history[0].version) || '';
  async function cloudVer() {
    try {
      const list = await gh(`/gists/${cfg.gistId}/commits?per_page=1`);
      return (Array.isArray(list) && list[0] && list[0].version) || '';
    } catch (e) { if (e.message === 'auth') throw e; return ''; }
  }
  // (v359) a book's page as he turns it (rdAt) is sent with the next sync that has another reason, or by «⟳ زامن»:
  // alone it starts no upload (every page turned uploaded the whole file)
  const noPos = (d) => (d && Array.isArray(d.books) && d.books.some((b) => b && 'rdAt' in b)
    ? { ...d, books: d.books.map((b) => { if (!isObj(b) || !('rdAt' in b)) return b; const { rdAt, ...x } = b; return x; }) } : d);
  async function readGist(pre) {
    let g = pre;
    if (!g) { const res = await ghRes(`/gists/${cfg.gistId}`); etag = res.headers.get('etag') || ''; g = await res.json(); }
    cfg.ver = verOf(g);
    const f = g.files && g.files[FILE];
    if (!f) return null;
    let text = f.content;
    if (f.truncated) text = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
    return text ? JSON.parse(text) : null;
  }
  async function writeGist(data) {
    const res = await ghRes(`/gists/${cfg.gistId}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(data) } } }) });
    etag = res.headers.get('etag') || '';
    let g = null;
    try { g = await res.json(); } catch {}
    cfg.ver = verOf(g); // (none: the next sync reads the whole file, as before)
  }

  async function findOrCreateGist() {
    for (let page = 1; page <= 5; page++) {
      const list = await gh(`/gists?per_page=100&page=${page}`);
      const hit = list.find((g) => g.files && g.files[FILE] && g.description === DESC);
      if (hit) return { id: hit.id, created: false };
      if (list.length < 100) break;
    }
    const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content: JSON.stringify(snapshot()) } } }) });
    return { id: g.id, created: true };
  }

  // ---------- public ----------
  async function connect(token) {
    cfg = { token: token.trim(), auto: true };
    const user = await gh('/user');
    const { id, created } = await findOrCreateGist();
    cfg.gistId = id;
    cfg.login = user.login;
    store();
    if (created) {
      cfg.base = snapshot();
      cfg.lastSync = Date.now();
      store();
      return 'created';
    }
    await syncNow();
    return 'joined';
  }

  function disconnect() {
    cfg = {};
    try { localStorage.removeItem(KEY); } catch {}
  }

  // auto: by itself (after a change, on returning to the app, on opening): a change of the page he is at alone sends nothing
  async function syncNow(pre, auto) {
    if (typeof SAY !== 'undefined' && SAY) return false; // the hidden page of «قل لـClaude» (v320) never syncs
    if (!cfg.token || !cfg.gistId || busy) return false;
    if (!navigator.onLine) { lastError = 'offline'; refreshStatus(); return false; }
    busy = true;
    refreshStatus();
    try {
      const local = snapshot();
      const given = pre && pre.files ? pre : null;
      // the cloud unchanged since the last sync here: it is the base, not downloaded again
      const ver = !given && cfg.base && cfg.ver ? await cloudVer() : '';
      const still = !!ver && ver === cfg.ver;
      if (still && auto && same(stripTime(noPos(local)), stripTime(noPos(cfg.base)))) { cfg.lastSync = Date.now(); lastError = ''; store(); return true; }
      const remote = still ? cfg.base : await readGist(given);
      const merged = remote ? merge(cfg.base, local, remote) : local;
      const localChanged = !same(stripTime(merged), stripTime(local));
      if (localChanged) { apply(merged); render(); document.dispatchEvent(new Event('wai-synced')); } // (v256: the reader and an open benefit follow)
      if (!remote || !same(stripTime(merged), stripTime(remote))) await writeGist(merged);
      // a copy of its own: what was applied shares its inner objects (a goal's ticks, the categories) with S, so an edit
      // made here afterwards changed the base too, and the next sync took it for unchanged and let the cloud's old copy win
      cfg.base = JSON.parse(JSON.stringify(merged));
      cfg.lastSync = Date.now();
      lastError = '';
      store();
      return true;
    } catch (e) {
      lastError = e.message || 'error';
      if (lastError === 'auth') toast('رمز GitHub لم يعد صالحاً. أعد الربط من الإعدادات.');
      return false;
    } finally {
      busy = false;
      refreshStatus();
    }
  }
  const stripTime = (d) => { const { at, ...rest } = d || {}; return rest; };

  // called after every local save
  function schedule() {
    if (typeof SAY !== 'undefined' && SAY) return;
    if (applying || !cfg.token || !cfg.gistId || cfg.auto === false) return;
    clearTimeout(timer);
    timer = setTimeout(() => syncNow(null, true), 4000);
  }

  function statusText() {
    if (!cfg.token) return 'غير مربوطة';
    if (busy) return 'جارٍ المزامنة…';
    const msgs = { offline: 'لا يوجد اتصال بالإنترنت', auth: 'الرمز غير صالح، أعد الربط', ratelimit: 'تجاوزت حد GitHub مؤقتاً، حاول بعد قليل', forbidden: 'الرمز لا يملك صلاحية gist', notfound: 'لم يُعثر على ملف المزامنة، أعد الربط' };
    if (lastError) return msgs[lastError] || 'تعذّرت المزامنة، سنحاول لاحقاً';
    if (cfg.lastSync) return `آخر مزامنة: ${relDate(iso(new Date(cfg.lastSync)))} ${fmtTime(hmOf(new Date(cfg.lastSync).getHours() * 60 + new Date(cfg.lastSync).getMinutes()))}`;
    return 'مربوطة';
  }
  function refreshStatus() {
    const el = document.getElementById('syncStatus');
    if (el) el.textContent = statusText();
  }

  function settingsHTML() {
    if (!cfg.token) {
      return `<section class="panel" id="syncPanel">
        <h2>المزامنة السحابية</h2>
        <p class="note-text explain">احفظ بياناتك في حسابك على GitHub لتظهر على كل أجهزتك ولا تضيع إذا فقدت الجوال. تُحفظ في ملف سرّي (Secret Gist) داخل حسابك، لا يظهر في صفحتك العامة.</p>
        <details class="howto"><summary>كيف أحصل على الرمز؟</summary>
          <ol>
            <li>افتح <a href="https://github.com/settings/tokens/new?scopes=gist&description=%D9%85%D9%87%D8%A7%D9%85%D9%8A" target="_blank" rel="noopener">صفحة إنشاء رمز في GitHub</a> وسجّل الدخول.</li>
            <li>في <b>Expiration</b> اختر <b>No expiration</b> (أو مدة طويلة).</li>
            <li>تأكد أن خانة <b>gist</b> مختارة، ثم انزل واضغط <b>Generate token</b>.</li>
            <li>انسخ الرمز الذي يبدأ بـ <code>ghp_</code> والصقه هنا.</li>
          </ol>
        </details>
        <label class="field"><span>رمز GitHub</span><input type="password" id="syncToken" autocomplete="off" placeholder="ghp_…" dir="ltr"></label>
        <div class="btn-row"><button type="button" class="primary" data-action="sync-connect">ربط ومزامنة</button></div>
        <p class="note-text explain">الصور في «الإلهام» لا تُزامَن، تبقى على الجهاز الذي أضفتها منه.</p>
      </section>`;
    }
    return `<section class="panel" id="syncPanel">
      <h2>المزامنة السحابية</h2>
      <p class="note-text">مربوطة بحساب GitHub: <b dir="ltr">${esc(cfg.login || '')}</b></p>
      <p class="note-text" id="syncStatus">${esc(statusText())}</p>
      <label class="switch"><input type="checkbox" id="syncAuto"${cfg.auto !== false ? ' checked' : ''}><span>مزامنة تلقائية بعد كل تعديل</span></label>
      <div class="btn-row">
        <button type="button" class="primary" data-action="sync-now">زامن الآن</button>
        <button type="button" class="danger" data-action="sync-off">إلغاء الربط</button>
      </div>
      <p class="note-text explain">على جهاز آخر: افتح التطبيق، ثم الإعدادات، والصق نفس الرمز. ستنتقل بياناتك إليه وتُدمج مع ما فيه.</p>
    </section>`;
  }

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action^="sync-"]');
    if (!b) return;
    const a = b.dataset.action;
    if (a === 'sync-connect') {
      const t = (document.getElementById('syncToken') || {}).value || '';
      if (!/^(ghp_|github_pat_|gho_)\w+/.test(t.trim())) { toast('الصق رمز GitHub الذي يبدأ بـ ghp_'); return; }
      b.disabled = true; b.textContent = 'جارٍ الربط…';
      try {
        const r = await connect(t);
        toast(r === 'created' ? 'رُبطت المزامنة وحُفظت بياناتك في حسابك' : 'رُبطت المزامنة ودُمجت بياناتك');
      } catch (err) {
        disconnect();
        toast(err.message === 'auth' ? 'الرمز غير صحيح. انسخه مرة أخرى.' : err.message === 'forbidden' ? 'الرمز لا يملك صلاحية gist. أنشئ رمزاً جديداً واختر gist.' : 'تعذّر الاتصال بـ GitHub. تحقق من الإنترنت وحاول مجدداً.');
      }
      render();
    }
    if (a === 'sync-now') { const ok = await syncNow(); if (ok) toast('تمت المزامنة'); else if (lastError) toast(statusText()); }
    if (a === 'sync-off') {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'تأكيد: تبقى بياناتك على هذا الجهاز'; setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = 'إلغاء الربط'; } }, 3500); return; }
      disconnect(); render(); toast('أُلغي الربط. بياناتك ما زالت على هذا الجهاز وفي حسابك.');
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'syncAuto') { cfg.auto = e.target.checked; store(); if (cfg.auto) schedule(); }
  });
  window.addEventListener('online', () => { lastError = ''; schedule(); });

  // (v256) every 5 seconds while reading, a check asked the cloud whether the other device changed something; removed in
  // v359 (his words: «ما في تلقائية في الكتب بين جهازين، إنما هي اختيارية… بمجرد إني أضغط زر… في القراءة»): the reader's
  // «⟳ زامن» takes it. Returning to the app asks the light question first (syncNow)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && cfg.token) setTimeout(() => syncNow(null, true), 500); });

  return {
    schedule, syncNow, settingsHTML, connected: () => !!cfg.token, status: () => statusText(), busy: () => busy, // (v231 «⟳ زامن» in the reader)
    // (v156) for «مؤلفاتي»'s own cloud: his GitHub key's requests, linked, and synced once (its lock's key is in his settings)
    api: (path, opts) => gh(path, opts), gist: () => cfg.gistId, file: FILE, linked: () => !!(cfg.token && cfg.gistId), synced: () => !!cfg.lastSync,
    inCloud: (k) => !!(cfg.base && cfg.base.settings && k in S.settings && same(cfg.base.settings[k], S.settings[k])), // (a setting as last written to the cloud)
    start: () => { if (cfg.token) setTimeout(() => syncNow(null, true), 1200); },
    // (v321) what the sync file holds, and each collection's normalizer: for «أطلِع Claude على بياناتي» (reminders.js)
    snapshot: () => snapshot(), normOf: (c) => normMap()[c], collections: COLLECTIONS,
    _merge: merge, // exposed for tests
  };
})();
