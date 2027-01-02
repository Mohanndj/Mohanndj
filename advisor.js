'use strict';
// «مستشارك» (v330): a weekly advisor inside the app, on the developers' credit (Claude Opus, his choice:
// «أريد أقصى الذكاء، يعني أوبوس هو الذي يكون لهذه المهمة»). His words: «يحاول أن يكتشف الخلل في سيري، ثم
// يعطيني حلولًا… تتسق مع مهند والمشكلات التي واجهها… يتطلب مني بعض الإجابة على أسئلته… ويعدل بناء على هذه
// الحلول… يريدني منجزا»، «في مكان مريح لي في الأخذ والرد معه»، «له وصول إلى جميع أشيائي… ويضع لي ملف PDF…
// أو صور… في نفس هذا المكان»، «حلولا شاملة كذلك».
// A chat page (tab «advisor»): the button «مستشارك» at the top of every page, and on «اليوم» a card on
// Saturday (and Sunday–Monday for the week before) until that week's review is started. Its edits to «خطِّط»
// are offered with «طبّقه | لا» and only applied by his tap; since v331 what he asks for plainly is done at once with «تراجع», and a delete waits for his tap.
// The chats are S.advisor (synced, so Claude reads what they agreed on); Claude's own instructions for it are
// S.settings.advRules. From «مؤلفاتي» the books' titles, word counts and last edit; since v343 the text of his articles and posts too.

const ADV_MODEL = 'claude-opus-5-5';
const advUi = { chat: '', draft: '', busy: '', err: '', list: false, works: null, live: '' };
const ADV_ACTS = ['days', 'time', 'date', 'title', 'prio', 'add', 'rem', 'shop', 'idea', 'done', 'del', 'book', 'bkst', 'proj', 'goal', 'ygoal', 'note', 'wtitle', 'set'];
// (v335, his choice «أضف الكتب والمشاريع وأهداف خطِّط»: a reading book added or its state changed, a project added, a
// goal of «خطِّط» renamed or closed or reopened, a new year goal under a vision, a note; never the text of «مؤلفاتي»)
const ADV_COLL = { book: 'books', bkst: 'books', proj: 'projects', goal: 'kgoals', ygoal: 'kgoals', note: 'memos' };
const ADV_NEW = ['book', 'proj', 'ygoal', 'note'];
// (v331, his words: «دع له وصولاً… إلى بياناتي في التطبيق… بحيث يستطيع هو أن ينفّذ ما أطلب منه»: what he asks for
// plainly (mode 'do') is done at once with «تراجع»; what the advisor suggests by itself waits for «طبّقه | لا»; a delete
// always waits for his tap)

function normalizeAdvAct(a) {
  a = a && typeof a === 'object' ? a : {};
  const days = Array.isArray(a.days) ? [...new Set(a.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : null;
  return {
    id: a.id || uid(),
    type: ADV_ACTS.includes(a.type) ? a.type : 'title',
    task: typeof a.task === 'string' ? a.task : '',
    title: typeof a.title === 'string' ? a.title : '',
    days: days && days.length ? days : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : '',
    time: /^\d{2}:\d{2}$/.test(a.time || '') ? a.time : '',
    wg: typeof a.wg === 'string' ? a.wg : '',
    why: typeof a.why === 'string' ? a.why : '',
    label: typeof a.label === 'string' ? a.label : '',
    st: a.st === 'ok' || a.st === 'no' ? a.st : '',
    at: Number(a.at) || 0,
    made: typeof a.made === 'string' ? a.made : '', // what an «add»/«rem»/«shop»/«idea» made
    mode: a.mode === 'do' ? 'do' : 'suggest',
    list: typeof a.list === 'string' ? a.list : '',
    text: typeof a.text === 'string' ? a.text : '',
    prev: typeof a.prev === 'string' ? a.prev : '', // the task as it was, for «تراجع»
    auto: !!a.auto,
    undone: !!a.undone,
  };
}
// (the model may write «- »/«١- »/«**…**» in an item: the boxes give their own marks, so these are taken off)
const advClean = (s) => String(s || '').replace(/\*\*|__|`/g, '').replace(/^\s*(?:[-•*▪●◦]+|[0-9٠-٩]+\s*[-.)\u066B:]|\([0-9٠-٩]+\))\s*/, '').trim();
const advList = (x) => (Array.isArray(x) ? x.map(advClean).filter(Boolean) : typeof x === 'string' && x.trim() ? x.split(/\n+/).map(advClean).filter(Boolean) : []);
function normalizeAdvMsg(m) {
  m = m && typeof m === 'object' ? m : {};
  return {
    id: m.id || uid(),
    r: m.r === 'u' ? 'u' : 'a',
    t: String(m.t || '').trim(),
    at: Number(m.at) || Date.now(),
    review: !!m.review,
    done: advList(m.done), missed: advList(m.missed), causes: advList(m.causes),
    questions: advList(m.questions), solutions: advList(m.solutions),
    claude: advList(m.claude), // (v332) what it asks Claude in his project about his life outside the app
    // (v333) Claude's review of the week's review before it reaches him: 'ok' reviewed (crAt when), 'no' not yet; changed: what changed by it
    cr: m.cr === 'ok' || m.cr === 'no' ? m.cr : '', crAt: Number(m.crAt) || 0, changed: advList(m.changed),
    acts: Array.isArray(m.acts) ? m.acts.map(normalizeAdvAct) : [],
    chart: Array.isArray(m.chart) && m.chart.length === 7 ? m.chart.map((n) => Math.max(0, Number(n) || 0)) : null,
  };
}
function normalizeAdvChat(c) {
  c = c && typeof c === 'object' ? c : {};
  return {
    id: c.id || uid(),
    week: /^\d{4}-\d{2}-\d{2}$/.test(c.week || '') ? c.week : weekStartOf(today()),
    created: Number(c.created) || Date.now(),
    updated: Number(c.updated) || Date.now(),
    msgs: Array.isArray(c.msgs) ? c.msgs.map(normalizeAdvMsg) : [],
    // (v333) the hidden draft of the week's review, waiting for Claude; crDone: the Claude review already written in; unread: the badge
    draft: c.draft && typeof c.draft === 'object' ? normalizeAdvMsg(c.draft) : null,
    draftAt: Number(c.draftAt) || 0, crDone: Number(c.crDone) || 0, unread: !!c.unread,
  };
}

const advChat = (id) => S.advisor.find((c) => c.id === id);
const advOfWeek = (wk) => S.advisor.filter((c) => c.week === wk).sort((a, b) => b.updated - a.updated)[0];
const advReviewed = (wk) => S.advisor.some((c) => c.week === wk && c.msgs.some((m) => m.review));
// the week whose review is due: the week before, on Sunday and Monday (v333, his choice: «الأحد، حلو بعد اكتمال الأسبوع»; it was Saturday too)
function advDueWeek() {
  const t0 = today(), wd = parse(t0).getDay(), wk = weekStartOf(t0);
  if (wd === 0 || wd === 1) return addDays(wk, -7);
  return '';
}
const advWeekName = (wk) => `أسبوع ${fmtDate(wk, { day: 'numeric', month: 'long' })} إلى ${fmtDate(addDays(wk, 6), { day: 'numeric', month: 'long' })}`;

// ---------- what he sees ----------
// «اليوم»: the card, while the due week's review has not started
function advTodayHTML() {
  // (v356) the card is for the week's review only; a plain reply he has not read shows on the badge alone
  const un = S.advisor.find((c) => c.unread && c.msgs.length && c.msgs[c.msgs.length - 1].review);
  if (un) return `<section class="adv-today"><h3>مستشارك: مراجعة أسبوعك جاهزة</h3>
    <p class="muted">${esc(advWeekName(un.week))}: راجعها Claude في مشروعك قبل أن تصلك.</p>
    <button type="button" class="primary sm" data-adv="open" data-v="${un.id}">اقرأها</button></section>`;
  const wk = advDueWeek();
  if (!wk || advReviewed(wk)) return '';
  const c = advOfWeek(wk);
  if ((c && c.draft) || advUi.auto === wk) return `<section class="adv-today"><h3>مستشارك: مراجعة أسبوعك عند Claude</h3>
    <p class="muted">${esc(advWeekName(wk))}: ${c && c.draft ? 'كتبها مستشارك، ويراجعها Claude الآن مقابل بياناتك وما يعرفه عنك. تصلك بعد مراجعته.' : 'يكتبها مستشارك الآن، ثم يراجعها Claude قبل أن تصلك.'}</p>
    <button type="button" class="ghost sm" data-adv="start" data-v="${wk}">افتح الحوار</button></section>`;
  return `<section class="adv-today"><h3>مستشارك: حان موعد مراجعة أسبوعك</h3>
    <p class="muted">${esc(advWeekName(wk))}: يقرأ أسبوعك، ويبيّن ما أخفقت فيه وسببه، ثم يقترح حلوله.</p>
    <button type="button" class="primary sm" data-adv="start" data-v="${wk}">افتح الحوار</button></section>`;
}

const ADV_DAYS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
function advChartHTML(ch, wk) {
  const max = Math.max(1, ...ch), t0 = today();
  const cls = (n, i) => (n ? '' : wk && addDays(wk, i) >= t0 ? 'later' : 'zero'); // (today and the days to come, with nothing yet: grey, not red)
  return `<div class="adv-chart">
    <div class="adv-bars">${ch.map((n, i) => `<i class="${cls(n, i)}" style="height:${n ? Math.max(8, Math.round((n / max) * 100)) : 4}%" title="${ADV_DAYS[i]}: ${n}"><b>${n || ''}</b></i>`).join('')}</div>
    <div class="adv-lbl">${ADV_DAYS.map((d) => `<span>${d}</span>`).join('')}</div></div>`;
}
// (v330, his words: «بمربعات بصرياً تكون سهلة قراءتها والاطلاع عليها سريعاً»: each part of a reply in its own box with its heading)
const ADV_NUM = (i) => String(i + 1);
// (v332, his words: «الأسئلة التي يكتبها أستطيع أن أضغط عليها فأعلق عليها، تنتقل إلى الكتابة»: a tap on a line quotes it in the box)
function advBox(kind, head, items, mark, quote) {
  if (!items.length) return '';
  return `<section class="adv-box adv-k-${kind}"><h4>${head}</h4><div class="adv-rows">${items.map((x, i) => `<div class="adv-row${quote ? ' adv-q' : ''}"${quote ? ` data-adv="quote" data-v="${esc(x)}" role="button" tabindex="0"` : ''}><span class="adv-mk">${mark(i)}</span><span class="adv-tx">${esc(x)}</span>${quote ? '<span class="adv-pen" aria-hidden="true">✎</span>' : ''}</div>`).join('')}</div></section>`;
}
function advQuote(x) {
  const box = $('advText');
  const q = `عن قولك: «${String(x).trim()}»\n`;
  const cur = (box ? box.value : advUi.draft) || '';
  advUi.draft = (cur && !cur.endsWith('\n') ? cur + '\n' : cur) + q;
  if (!box) return;
  box.value = advUi.draft;
  box.style.height = 'auto';
  box.style.height = Math.min(160, box.scrollHeight) + 'px';
  box.focus({ preventScroll: true });
  box.setSelectionRange(box.value.length, box.value.length);
  box.scrollIntoView({ block: 'nearest' });
}
const advParas = (t) => String(t || '').split(/\n+/).map((x) => x.replace(/\*\*|__|`/g, '').trim()).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('');
function advActHTML(c, m, a) {
  const v = `${c.id}|${m.id}|${a.id}`;
  const undo = advCanUndo(a) ? `<button type="button" class="ghost sm" data-adv="undo" data-v="${v}">تراجع</button>` : '';
  const st = a.undone ? '<span class="muted">تراجعت عنه</span>' : a.st === 'ok' ? `<div class="btn-row"><span class="adv-ok">✓ ${a.auto ? 'نُفّذ' : a.type === 'del' ? 'حُذفت' : 'طبّقته'}</span>${undo}</div>` : a.st === 'no' ? '<span class="muted">تركته</span>' : '';
  const go = a.type === 'del'
    ? `<button type="button" class="primary sm adv-del" data-adv="ok" data-v="${v}">احذفها</button>`
    : `<button type="button" class="primary sm" data-adv="ok" data-v="${v}">طبّقه</button>`;
  return `<div class="adv-act${a.st ? ' adv-act-' + a.st : ''}"><div class="adv-act-l">${esc(a.label || advActLabel(a))}</div>${a.why ? `<div class="adv-why">${esc(a.why)}</div>` : ''}
    ${st || `<div class="btn-row">${go}<button type="button" class="ghost sm" data-adv="no" data-v="${v}">لا</button></div>`}</div>`;
}
function advActsBox(c, m, f, kind, head) {
  const l = m.acts.filter(f);
  return l.length ? `<section class="adv-box adv-k-${kind}"><h4>${head}</h4>${l.map((a) => advActHTML(c, m, a)).join('')}</section>` : '';
}
function advCrWhen(at) { const d = new Date(at); return `${AR_DN[d.getDay()]} ${fmtMin(d.getHours() * 60 + d.getMinutes())}`; }
function advStamp(c, m) {
  if (!m.review || !m.cr) return '';
  if (m.cr === 'no') return '<div class="adv-stamp adv-stamp-no">لم يراجعها Claude بعد. تصلك نسخته بعد مراجعته.</div>';
  const first = c.msgs.find((x) => x.review) === m;
  return `<div class="adv-stamp">✓ راجعها Claude في مشروعك${first ? ' قبل أن تصلك' : ''}${m.crAt ? ` (${advCrWhen(m.crAt)})` : ''}</div>`;
}
function advMsgHTML(c, m) {
  if (m.r === 'u') return `<div class="adv-m adv-u">${esc(m.t).replace(/\n/g, '<br>')}</div>`;
  const text = advParas(m.t);
  const body = [
    advStamp(c, m),
    text ? (m.review ? `<section class="adv-box adv-k-sum"><h4>أسبوعك باختصار</h4>${text}</section>` : `<div class="adv-lead">${text}</div>`) : '',
    advBox('cr', 'ما تغيّر بمراجعة Claude', m.changed, ADV_NUM, true),
    advBox('good', 'ما أنجزت', m.done, () => '✓', true),
    advBox('bad', 'ما أخفقت فيه', m.missed, () => '✕', true),
    advBox('why', m.causes.length > 1 ? 'الأسباب التي أرجّحها' : 'السبب الذي أرجّحه', m.causes, () => '●', true),
    m.chart ? `<section class="adv-box adv-k-chart"><h4>إنجازك في أيام الأسبوع</h4>${advChartHTML(m.chart, c.week)}</section>` : '',
    advBox('sol', 'الحلول الشاملة', m.solutions, ADV_NUM, true),
    advBox('ask', m.questions.length > 1 ? 'أسئلتي لك' : 'سؤالي لك', m.questions, ADV_NUM, true),
    advBox('ask', 'سألت عنه Claude في مشروعك', m.claude, () => '؟'),
    advActsBox(c, m, (a) => a.auto, 'good', 'ما نفّذته لك'),
    advActsBox(c, m, (a) => !a.auto && a.type === 'del', 'bad', 'ينتظر إذنك'),
    advActsBox(c, m, (a) => !a.auto && a.type !== 'del', 'act', 'ما أقترح تعديله'),
    m.review ? `<button type="button" class="adv-att" data-adv="pdf" data-v="${c.id}"><span class="adv-pdf">PDF</span><span><b>تقرير أسبوعك كاملاً</b><small class="muted">بطراز «أوشال» | افتحه أو احفظه أو أرسله</small></span></button>` : '',
  ].join('');
  const copy = body ? `<div class="adv-copy-row"><button type="button" class="ghost sm adv-copy" data-adv="copy" data-v="${c.id}|${m.id}">⧉ انسخ الرد</button></div>` : '';
  return `<div class="adv-m adv-a">${body || '<p class="muted">لم يصل من مستشارك ردّ مفهوم. أعد السؤال.</p>'}${copy}</div>`;
}
// (v343, his words: «أستطيع أنسخ كلامه بسرعة… بزر»: the reply as he reads it, each box under its heading)
function advMsgText(m) {
  const sec = (h, l, mk) => (l.length ? `${h}\n${l.map((x, i) => `${mk(i)} ${x}`).join('\n')}` : '');
  const nth = (i) => `${digitsOut(i + 1)}-`;
  return [
    m.t,
    sec('ما تغيّر بمراجعة Claude', m.changed, nth),
    sec('ما أنجزت', m.done, () => '✓'),
    sec('ما أخفقت فيه', m.missed, () => '✕'),
    sec(m.causes.length > 1 ? 'الأسباب التي أرجّحها' : 'السبب الذي أرجّحه', m.causes, () => '●'),
    sec('الحلول الشاملة', m.solutions, nth),
    sec(m.questions.length > 1 ? 'أسئلتي لك' : 'سؤالي لك', m.questions, nth),
    sec('سألت عنه Claude في مشروعك', m.claude, () => '؟'),
    sec('التعديلات', m.acts.map((a) => `${a.label || advActLabel(a)} (${advStWord(a)})`), () => '●'),
  ].filter(Boolean).join('\n\n');
}
function advCopy(v) {
  const [cid, mid] = String(v).split('|');
  const c = advChat(cid), m = c && c.msgs.find((x) => x.id === mid);
  if (!m) return;
  (navigator.clipboard ? navigator.clipboard.writeText(advMsgText(m)) : Promise.reject()).then(() => toast('نُسخ الرد'), () => toast('تعذّر النسخ'));
}

function viewAdvisor() {
  if (advUi.list) {
    const l = [...S.advisor].sort((a, b) => b.updated - a.updated);
    return `<div class="adv-head"><button type="button" class="back" data-adv="list-x">${icon('back')} رجوع</button><h2>حواراتي السابقة</h2></div>
      ${l.length ? `<ul class="list adv-chats">${l.map((c) => `<li><button type="button" class="adv-chat-go" data-adv="open" data-v="${c.id}"><b>${esc(advWeekName(c.week))}</b><small class="muted">${plural(c.msgs.length, 'رسالة واحدة', 'رسالتان', 'رسائل', 'رسالة')}${c.msgs.some((m) => m.review) ? ' | فيها مراجعة الأسبوع' : ''}</small></button></li>`).join('')}</ul>` : emptyHTML('لا حوارات بعد', 'حين تحاور مستشارك يُحفظ هنا كل حوار بأسبوعه.')}`;
  }
  let c = advChat(advUi.chat);
  if (!c) { const dw = advDueWeek(); c = S.advisor.find((x) => x.unread) || (dw && advOfWeek(dw) && advOfWeek(dw).draft ? advOfWeek(dw) : null) || advOfWeek(weekStartOf(today())); advUi.chat = c ? c.id : ''; }
  if (c && c.unread) { c.unread = false; setTimeout(save, 0); setTimeout(advBadge, 0); }
  const pend = c && c.draft && !c.msgs.some((m) => m.review)
    ? `<div class="adv-m adv-a"><div class="adv-stamp adv-stamp-no">مراجعة أسبوعك عند Claude</div><p>كتبها مستشارك، ويراجعها Claude الآن في مشروعك مقابل بياناتك وما يعرفه عنك، ثم تصلك وعليها «راجعها Claude».</p>
      <div class="btn-row"><button type="button" class="ghost sm" data-adv="draft-now" data-v="${c.id}">أرنيها الآن قبل مراجعته</button></div></div>` : '';
  const finWait = c && advUi.fin === c.id ? '<div class="adv-m adv-a adv-wait"><span class="spin"></span> يكتب مستشارك النسخة الأخيرة بعد مراجعة Claude… قد يأخذ دقيقة.</div>' : '';
  const autoWait = c && advUi.auto === c.week && !c.draft ? '<div class="adv-m adv-a adv-wait"><span class="spin"></span> يكتب مستشارك مراجعة أسبوعك… قد يأخذ دقيقة.</div>' : '';
  const head = `<div class="adv-head"><h2>مستشارك</h2><span class="spacer"></span>${S.advisor.length ? '<button type="button" class="ghost sm" data-adv="list">حواراتي السابقة</button>' : ''}${c && c.week !== weekStartOf(today()) ? '<button type="button" class="ghost sm" data-adv="now">حوار هذا الأسبوع</button>' : ''}</div>`;
  const noKey = !AI.cfg().key ? `<p class="adv-err">مستشارك يعمل بـClaude Opus. أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».</p>` : '';
  const intro = (!c || !c.msgs.length) && !pend && !autoWait ? `<div class="adv-m adv-a"><p>أنا مستشارك. أقرأ أسبوعك كله: خططك ومهامك وقراءتك وكتابتك وفوائدك، فأبيّن ما أخفقت فيه وسببه، وأسألك إن احتجت، ثم أقترح حلولاً تعالج الجذور، وتعديلات في «خطِّط» لا يُطبَّق منها شيء إلا بضغطتك.</p>
      <div class="btn-row"><button type="button" class="primary sm" data-adv="start" data-v="${weekStartOf(today())}">راجع أسبوعي الآن</button>${advDueWeek() && advDueWeek() !== weekStartOf(today()) && !advReviewed(advDueWeek()) ? `<button type="button" class="ghost sm" data-adv="start" data-v="${advDueWeek()}">راجع الأسبوع الماضي</button>` : ''}</div></div>` : '';
  const busy = advUi.busy && (!c || advUi.busy === c.id || advUi.busy === 'new') ? `<div class="adv-m adv-a adv-wait" id="advLive"><div><span class="spin"></span> <span class="adv-live-h">${advUi.live ? 'يكتب مستشارك…' : 'يفكّر مستشارك… قد يأخذ دقيقة.'}</span></div><p class="adv-live-t">${esc(advUi.live || '')}</p></div>` : '';
  const err = advUi.err ? `<p class="adv-err">${esc(advUi.err)}</p>` : '';
  return `${head}${noKey}<div class="adv-chat">${c ? `<span class="adv-day">${esc(advWeekName(c.week))}</span>` : ''}${intro}${c ? c.msgs.map((m) => advMsgHTML(c, m)).join('') : ''}${pend}${autoWait}${finWait}${busy}${err}</div>
    <form class="adv-in" data-adv-form autocomplete="off"><textarea id="advText" rows="1" dir="rtl" placeholder="اكتب أو أملِ…">${esc(advUi.draft)}</textarea><button type="submit" class="primary adv-send" aria-label="أرسل"${advUi.busy ? ' disabled' : ''}>➤</button></form>
    <button type="button" id="advDown" class="adv-down" data-adv="down" hidden>↓ آخر الحوار</button>`;
}

// ---------- what he gets read: the week, the plan, «مؤلفاتي», what was agreed before ----------
const AR_DN = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
function advChartOf(wk) {
  const ch = [0, 0, 0, 0, 0, 0, 0], end = addDays(wk, 6);
  for (const e of completionEvents()) if (e.d >= wk && e.d <= end) ch[parse(e.d).getDay()]++;
  return ch;
}
const advStWord = (a) => (a.undone ? 'تراجع عنه' : a.st === 'ok' ? (a.auto ? 'نُفّذ' : 'طبّقه') : a.st === 'no' ? 'رفضه' : 'لم يقرر بعد');
function advTaskLine(t, wk) {
  const end = addDays(wk, 6), t0 = today();
  let when;
  if (isRepeat(t)) when = (t.repeat.per ? `متكررة: ${t.repeat.per} أيام في الأسبوع أيّها كان` : `متكررة: ${t.repeat.days.map((d) => AR_DN[d]).join('، ')}`) + (t.repeat.start > today() ? ` | تبدأ ${t.repeat.start}` : '') + (t.repeat.until && t.repeat.until < today() ? ` | انتهت ${t.repeat.until} (لم تعد قائمة)` : '');
  else when = t.due ? `لمرة: ${t.from ? `أي يوم من أسبوع ${t.from}` : t.due}` : 'بلا موعد';
  let wkDone = '';
  if (isRepeat(t)) {
    // (v341) the whole week asked, and what is left of it, as the report counts it (his choice: «الأسبوع كله مع بقي»)
    let req = 0, dn = 0, left = 0;
    for (let d = wk; d <= end; d = addDays(d, 1)) { if (reqOn(t, d) || t.completions[d]) req++; if (t.completions[d]) dn++; else if (reqOn(t, d) && d >= t0) left++; }
    if (req || dn) wkDone = ` | هذا الأسبوع: أُنجز ${dn} من ${req}${left ? ` | بقي ${left}` : ''}`;
  } else if (t.done) wkDone = ` | أُنجزت ${t.doneAt ? iso(new Date(t.doneAt)) : ''}`;
  const g = t.kgoal && kgOf(t.kgoal), role = khRole(khRoleIdOf ? khRoleIdOf(t) : t.roleId);
  const tm = t.time ? ` | الساعة ${t.time}` : t.prayer ? ` | ${t.prayer.name}${t.prayer.offset ? ` ${t.prayer.offset > 0 ? '+' : ''}${t.prayer.offset} د` : ''}` : '';
  const tag = t.bookId ? ' | مهمة كتاب (لا يُعدَّل إلا وقتها)' : t.sciId ? ' | مهمة علم (لا تُعدَّل)' : '';
  return `- [${t.id}] «${t.title}» | ${when}${tm}${t.priority === 'high' ? ' | أهمية قصوى' : ''}${g ? ` | تحت هدف الأسبوع «${g.text}»` : ''}${role ? ` | الدور: ${role.name}` : ''}${wkDone}${hasMin(t) ? ` | الحد الأدنى: ${isCounted(t) ? minN(t) : t.min}${t.max ? ` والأعلى: ${t.max}` : ''} (بلوغ الأدنى يُحسب إنجازاً)` : ''}${tag}`;
}
function advTasksText(wk) {
  const t0 = today(), soon = addDays(t0, 28);
  const live = S.tasks.filter((t) => {
    if (t.left) return false;
    if (isRepeat(t)) return (!t.repeat.until || t.repeat.until >= wk) && (!t.repeat.start || t.repeat.start <= soon); // (one that starts months later, as the year's second half, is not this week's: it read as a duplicate)
    if (t.done) return t.doneAt && iso(new Date(t.doneAt)) >= wk;
    return !t.due || (t.due >= addDays(wk, -14) && t.due <= soon);
  });
  return live.slice(0, 160).map((t) => advTaskLine(t, wk)).join('\n') || '(لا مهام)';
}
function advGoalsText() {
  const t0 = today();
  const ws = S.kgoals.filter((g) => g.level === 'week' && g.status === 'open' && kgYear(g));
  return ws.slice(0, 60).map((g) => { const mg = kgOf(g.parent), yg = kgYear(g); const role = khRole(kgRoleId(g)); return `- [${g.id}] «${g.text}» | هدف السنة «${yg ? yg.text : ''}»${yg && khKeyLabel(yg.period) ? ` (سنة ${khKeyLabel(yg.period)})` : ''}${role ? ` | الدور: ${role.name}` : ''}${mg && khChainEnd(mg) && khChainEnd(mg) < t0 ? ' | انتهت أشهره' : ''}`; }).join('\n') || '(لا أهداف أسابيع)';
}
// (v343, his words: «تأكد من وصوله إلى جميع الأشياء إلا كتاباتي» و«يصل لكل شيء، يستطيع أن يغير كل شيء… ولا يغير إلا بأمري»:
// every other part of the app, item by item with its id, long texts cut and long lists counted; for «set»)
const ADV_ALL = {
  reminders: 'التذكيرات', ideas: 'الأفكار', memos: 'الملاحظات', shop: 'بنود القوائم', lists: 'القوائم', journal: 'يومياتي وتأملاتي',
  jtemplates: 'قوالب اليوميات', benefits: 'الفوائد (الأحدث)', kunnasha: 'كناشة القراءة', inspire: 'الإلهام والتوكيدات', hifz: 'المحفوظ',
  hplans: 'خطط الحفظ', study: 'الدراسة (العلوم)', quits: 'عادات أتركها', people: 'الأحبّة', decisions: 'سجل القرارات', roles: 'الأدوار',
  weeks: 'مراجعات الأسابيع', archive: 'الأرشيف', later: 'الشراء المؤجل', cvs: 'السيرة الذاتية', meals: 'الوجبات',
  finPlans: 'الخطط الشهرية', finDebts: 'الديون', finRights: 'الحقوق وحقوقي', finProjects: 'المشاريع المالية', subs: 'الاشتراكات والفواتير',
  fines: 'المخالفات', finTx: 'المدفوعات والمصروفات (الأحدث)', wrIdeas: 'أفكار «مؤلفاتي» العاجلة',
  tasks: 'المهام (كل الحقول)', projects: 'المشاريع (كل الحقول)', books: 'كتب القراءة (كل الحقول)', kgoals: 'أهداف «خطِّط» (كل الحقول)',
};
const ADV_ALL_MAX = 45000;
const ADV_NOSET = ['id', 'created', 'updated', 'completions', 'readPages', 'hl', 'ask', 'log', 'attempts', 'voices', 'mediaId', 'orig', 'history', 'msgs'];
function advBrief(v, depth = 0) {
  if (typeof v === 'string') return v.length > 160 ? v.slice(0, 160) + '…' : v;
  if (Array.isArray(v)) return v.length > 12 || depth > 1 ? `[${v.length} عنصراً]` : v.map((x) => advBrief(x, depth + 1));
  if (v && typeof v === 'object') {
    const k = Object.keys(v);
    if (depth > 1 || k.length > 30) return `{${k.length} حقلاً}`;
    const o = {};
    for (const x of k) if (!ADV_NOSET.includes(x) || x === 'id') { const b = advBrief(v[x], depth + 1); if (b !== '' && b !== null && b !== false && !(Array.isArray(b) && !b.length)) o[x] = b; }
    return o;
  }
  return v;
}
const advStamp0 = (x) => Number(x.updated || x.created || x.at || 0) || (x.date ? Date.parse(x.date) || 0 : 0);
function advAllText() {
  let room = ADV_ALL_MAX;
  const out = [];
  for (const [c, name] of Object.entries(ADV_ALL)) {
    const l = (S[c] || []).filter((x) => x && x.id);
    if (!l.length) continue;
    const cap = ['benefits', 'finTx'].includes(c) ? 40 : 60;
    const pick = [...l].sort((a, b) => advStamp0(b) - advStamp0(a)).slice(0, cap);
    let t = pick.map((x) => JSON.stringify(advBrief(x))).join('\n');
    if (t.length > room) t = room > 300 ? t.slice(0, room) + '\n…(بقيتها لم تصلك)' : '(لم تصلك لطول ما قبلها)';
    room -= t.length;
    out.push(`### ${name} [${c}]${l.length > pick.length ? ` (${pick.length} من ${l.length})` : ''}\n${t}`);
  }
  return out.join('\n') || '(لا شيء)';
}
// (v343, his words: «كتاباتي يصل إلى المنشورات فقط» و«كذلك يصل إلى المقالات»: the text of his posts and articles, with their
// ids; of his books, the titles and numbers only, as before)
const ADV_WR_MAX = 6000, ADV_WR_ALL = 60000;
const advWorkName = (w) => (w.title || '').trim() || (wrPlain(((w.chapters || [])[0] || {}).html || '').trim().split(/\n/)[0] || '').slice(0, 60) || 'فارغ';
async function advWritingText() {
  try {
    const list = (typeof wrUi !== 'undefined' && wrUi.list) || await WBooks.all();
    advUi.works = list;
    const kinds = { book: 'كتاب', article: 'مقالة', post: 'منشور' };
    let room = ADV_WR_ALL;
    return [...list].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 80).map((w) => {
      const words = (w.chapters || []).reduce((s, c) => s + wrWords(wrPlain(c.html || '')), 0);
      const head = `- [${w.id}] ${kinds[w.kind] || 'عمل'} «${w.title || 'بلا عنوان'}»${w.title ? '' : ` (أوله: ${advWorkName(w)})`} | ${w.status === 'pub' ? 'منشور' : 'مسودة'} | ${words} كلمة | آخر تعديل ${iso(new Date(w.updated))}`;
      if (w.kind === 'book') return head;
      let t = (w.chapters || []).map((c) => wrPlain(c.html || '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (t.length > ADV_WR_MAX) t = t.slice(0, ADV_WR_MAX) + ' …(بقية النص لم تصلك)';
      if (t.length > room) t = room > 200 ? t.slice(0, room) + ' …(بقية النص لم تصلك)' : '(نصه لم يصلك لطول ما قبله)';
      room -= t.length;
      return `${head}\n  نصه:\n${t.split('\n').map((x) => `  ${x}`).join('\n')}`;
    }).join('\n') || '(لا أعمال)';
  } catch { return '(تعذّرت قراءة «مؤلفاتي»)'; }
}
// what was agreed in the chats before this one (his answers, the solutions, the edits he took or left)
function advPastText(c) {
  const past = S.advisor.filter((x) => x.id !== c.id && x.week < c.week).sort((a, b) => b.week.localeCompare(a.week)).slice(0, 3);
  return past.map((x) => {
    const L = [`### ${advWeekName(x.week)}`];
    for (const m of x.msgs) {
      if (m.r === 'u') L.push(`- قال: ${m.t.replace(/\s+/g, ' ').slice(0, 400)}`);
      else {
        if (m.missed.length) L.push(`- أخفق في: ${m.missed.join('؛ ')}`);
        if (m.causes.length) L.push(`- الأسباب: ${m.causes.join('؛ ')}`);
        if (m.solutions.length) L.push(`- الحلول: ${m.solutions.join('؛ ')}`);
        for (const a of m.acts) L.push(`- تعديل ${advStWord(a)}: ${a.label || advActLabel(a)}`);
      }
    }
    return L.join('\n');
  }).join('\n\n') || '(لا حوارات سابقة)';
}
const advNowHM = () => new Date().toTimeString().slice(0, 5);
// (v358) each message with its day and hour, so «بعد ساعة» in a chat he goes back to hours later is read from its own time
const advAtText = (at) => { const d = new Date(at); return `${iso(d)} ${d.toTimeString().slice(0, 5)}`; };
function advTranscript(c) {
  return c.msgs.map((m) => (m.r === 'u' ? `هو (${advAtText(m.at)}): ${m.t}` : `أنت (${advAtText(m.at)}): ${[m.t, m.done.length && `أنجز: ${m.done.join('؛ ')}`, m.missed.length && `أخفق: ${m.missed.join('؛ ')}`, m.causes.length && `الأسباب: ${m.causes.join('؛ ')}`, m.solutions.length && `الحلول: ${m.solutions.join('؛ ')}`, m.questions.length && `أسئلتك: ${m.questions.join('؛ ')}`, m.claude.length && `سألت Claude: ${m.claude.join('؛ ')}`, ...m.acts.map((a) => `${a.auto ? 'نفّذت بطلبه' : 'اقترحت'}: ${a.label || advActLabel(a)} (${advStWord(a)})`)].filter(Boolean).join('\n')}`)).join('\n\n');
}

const ADV_SYSTEM = `أنت «مستشارك»، المستشار والموجّه الشخصي داخل تطبيق «الوعي الشخصي» لصاحبه: رجل باحث ومؤلف عربي مسلم، يقرأ كثيراً ويؤلف كتباً ومقالات ومنشورات. غايتك الوحيدة أن يكون منجزاً، وأن يتقدّم في قراءته وكتابته ونشر كتبه، وتبذل قصارى جهدك لذلك.
أسلوبك: مدير خبير صادق ناصح كصديق يريد له الأكمل. موجز، بالعربية الفصحى السهلة، تخاطبه بالمذكر، ولا تناديه باسمه، بلا مجاملة ولا تبشير ولا وعظ ولا مقدمات.
عملك:
١- تقرأ بيانات أسبوعه كما هي، فلا تخترع شيئاً ليس فيها، وتفرّق بين ما أنجز وما أخفق فيه.
٢- تكشف الخلل في سيره وأسبابه المرجّحة من البيانات نفسها: ثقل أيام دون أيام، والأوقات، وتكرار الإخفاق في المهمة نفسها، وعمل لا يصل إلى خطته، وكتاب أو مسودة متوقفة، وما اتُّفق عليه قبلُ ولم يُعمل به.
٣- لا تسأله إلا ما يلزم السؤال عنه (قوله): سؤالاً لا تستطيع بدونه أن تجيب أو تحلّ، ولا تجده في البيانات ولا في «ما يعرفه عنه Claude» ولا في الحوار. ولا تكرر سؤالاً سألته أو أجاب عنه، ولا تصطنع أسئلة لتختم بها، ولا تسأل لتوسيع الكلام. وأكثر الردود بلا سؤال؛ فإن لزم فواحد أو اثنان محددان يجيب عنهما في سطر.
٤- حلولك شاملة: تعالج جذور الإخفاق وطريقة سيره كلها (توزيع الحمل على الأيام، والأوقات، والأولويات، وبناء الخطة، والعادة التي تسند العمل)، لا مهمة بمهمة فقط؛ وتناسبه هو ومشكلاته كما قالها، لا نصائح عامة.
٥- ثم تقترح تعديلات محددة في خطته في «acts» (mode "suggest")، خمسة على الأكثر في الرد، كلٌّ بمعرّف مهمة موجودة من القائمة (أو «add» لمهمة جديدة)، ولا تقترح حذف شيء من عندك. هذه لا تُطبَّق إلا بضغطته، فلا تقل إنك عدّلتها.
٥أ- أنت تصل إلى كل شيء في تطبيقه، وتستطيع أن تغيّر كل ما يصل إليك، لكنك لا تغيّر شيئاً إلا بأمره (قوله: «يستطيع أن يغير كل شيء… ولا يغير إلا بأمري»): ما أمرك به في رسالته mode "do"، وما تراه أنت mode "suggest" ينتظر ضغطته. ومن «مؤلفاتي» تصلك نصوص المقالات والمنشورات وحدها، والكتب بعناوينها وأرقامها فقط.
٥ب- وإذا طلب منك هو صراحة أن تفعل شيئاً في تطبيقه (يضيف أو يعدّل أو يشطب أو يذكّره أو يضيف إلى قائمة أو فكرة) فاجعله في «acts» بـ mode "do"، كل طلب تعديلاً، فيُنفَّذ فوراً ويُعرض عليه بزر «تراجع»؛ وقل في text إنك نفّذت ما طلب. والحذف (del) لا يكون إلا بطلبه الصريح، ويبقى ينتظر ضغطته فقل إنه ينتظر إذنه. وما لا تقدر عليه بهذه الأنواع فقل له ذلك بصدق، ولا تدّعِ أنك فعلته.
٦- تبني على ما اتُّفق عليه في الأسابيع السابقة، وتذكّره بما وعد ولم يفعل.
٦ب- إن كان الأسبوع لم ينتهِ فقِس ما أنجزه بما مضى من أيامه لا بالأسبوع كله، وقل ذلك. ولا تحكم بتوقّف كتاب أو عمل من آخر تعديل في «مؤلفاتي» وحده: قد يعمل فيه خارجها، فاسأله. ومهمتان باسم واحد في فترتين مختلفتين ليستا تكراراً.
٦ج- أنت محصور في بيانات التطبيق، وClaude في مشروعه يعرف عنه ما خارجه (أعماله في تطبيقات أخرى، وظروفه، وقراراته) ويكتب لك منه ما تحتاجه في «ما يعرفه عنه Claude». فما لا تعرفه البيانات ولا هو، وهو من حياته خارج التطبيق، اكتب سؤالك عنه لـClaude في «claude» (سؤالان على الأكثر)، فيجيبك Claude فيه قبل حوارك التالي؛ وما يجيب عنه هو في سطر اسأله هو في questions.
٧- الأسبوع يبدأ بالأحد. أرقام الأيام: ٠ الأحد … ٦ السبت. التواريخ بصيغة YYYY-MM-DD والساعة HH:MM.
٧أ- الوقت: في أول «المطلوب» اليوم والساعة الآن، وبجانب كل رسالة في الحوار يومها وساعتها. ما يقوله بوقت نسبي («بعد ساعة»، «بعد ربع ساعة»، «بعد ساعتين»، «بعد العصر»، «غداً صباحاً») تحسبه من ساعة رسالته هو التي قاله فيها، وتكتب في التذكير date وtime كليهما دائماً، فإن جاوز منتصف الليل فdate الغد. وإن كانت رسالته قديمة ففات ما طلبه فقل ذلك واسأله عن وقت جديد، ولا تضع وقتاً فائتاً. وإن لم تعرف وقتاً يقصده (كوقت صلاة لا تعرفه) فاسأله. وفي label اكتب الموعد يوماً وساعة («غداً ١٢:١٥ ص»).
أنواع التعديل: days (أيام مهمة متكررة: days)، time (ساعتها: time، أو "" لبلا وقت)، date (يوم مهمة لمرة: date)، title (عنوانها: title، كتقليل الصفحات)، prio (أهمية قصوى)، add (مهمة جديدة: title، ومعها days لمتكررة أو date لمرة، و wg معرّف هدف أسبوع إن كانت في السلسلة)، rem (تذكير في «التذكيرات»: title نصه، وdate وtime إن أراد أن يرنّ)، shop (بند في قائمة: title البند، وlist اسم القائمة)، idea (فكرة: title، وtext تفاصيلها)، done (شطب مهمة: task، وdate إن كان ليوم مضى)، del (حذف مهمة: task، بطلبه وحده)، book (كتاب قراءة جديد: title، وtext مؤلفه، وlist حاله reading|want|read|stalled)، bkst (تغيير حال كتاب: task معرّف الكتاب، وlist حاله الجديد)، proj (مشروع جديد: title اسمه، وtext وصفه)، goal (هدف من «خطِّط»: task معرّفه، وtitle نصه الجديد، أو list حاله open|done|dropped بلا title)، ygoal (هدف سنة جديد: title، وwg معرّف الرؤية، وlist السنة من السنوات الممكنة، وtext لماذا يريده؛ ثم يكمل أشهره في «خطِّط»)، note (ملاحظة جديدة: title، وtext نصها)، wtitle (عنوان مقالة أو منشور في «مؤلفاتي»: task معرّفه، وtitle العنوان الجديد؛ ولمنشورات كثيرة تعديل لكل منشور؛ ولا تكتب في نصوصها ولا في الكتب)، set (تغيير حقول أي عنصر آخر في «كل ما في تطبيقه غير ذلك»: list اسم المجموعة كما بين القوسين، وtask معرّف العنصر، وtext كائن JSON بالحقول وقيمها الجديدة مثل {"text":"…"}، كل حقل موجود فيه وبنوع قيمته نفسه؛ وما له نوع خاص أعلاه فبنوعه لا بـset: أيام المهمة ومواعيدها وشطبها، وحال الكتاب، وحال الهدف ومكانه). مهمة الكتاب لا يُعدَّل إلا وقتها، ومهمة العلم لا تُعدَّل. وفي label اكتب التعديل بجملة عربية قصيرة يفهمها، وفي why سببه في سطر.
اكتب في الحقول نصاً عادياً بلا Markdown ولا نجوم، ولا تختم جملة برقم تليه نقطة (يُقرأ صفراً): اكتب «من أربع» أو أعد ترتيب الجملة. واترك الحقل فارغاً إن لم يكن له شيء.
واترك changed فارغاً دائماً إلا في النسخة الأخيرة بعد ملاحظات Claude.
كل ما تكتبه يُعرض في مربعات بعناوينها، فاكتب كل بند في done وmissed وcauses وsolutions وquestions جملة تامة واحدة أو جملتين مرتبتين، لا كلمات متناثرة، بلا ترقيم ولا شرطة في أوله؛ وفي text فقرة قصيرة أو فقرتين (سطر فارغ بينهما) تلخص الأسبوع أو تجيبه، بلا تكرار لما في المربعات.`;
const ADV_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['text', 'done', 'missed', 'causes', 'solutions', 'questions', 'claude', 'changed', 'acts'],
  properties: {
    text: { type: 'string' },
    done: { type: 'array', items: { type: 'string' } },
    missed: { type: 'array', items: { type: 'string' } },
    causes: { type: 'array', items: { type: 'string' } },
    solutions: { type: 'array', items: { type: 'string' } },
    questions: { type: 'array', items: { type: 'string' } },
    claude: { type: 'array', items: { type: 'string' } },
    changed: { type: 'array', items: { type: 'string' } },
    acts: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['type', 'mode', 'task', 'title', 'days', 'date', 'time', 'wg', 'list', 'text', 'label', 'why'],
        properties: {
          type: { type: 'string', enum: ADV_ACTS },
          mode: { type: 'string', enum: ['do', 'suggest'] },
          list: { type: 'string' }, text: { type: 'string' },
          task: { type: 'string' }, title: { type: 'string' },
          days: { type: 'array', items: { type: 'integer' } },
          date: { type: 'string' }, time: { type: 'string' }, wg: { type: 'string' },
          label: { type: 'string' }, why: { type: 'string' },
        },
      },
    },
  },
};

// (v348) what he has in the app comes first and the same from one message to the next (the prompt cache keeps it an
// hour, so a reply does not wait for all of it to be read again); today, the chat and what is asked now come after it
async function advAsk(c, review, fin, onText) {
  const P = periodOf('week', c.week);
  const rules = String(S.settings.advRules || '').trim();
  const about = String(S.settings.advAbout || '').trim();
  const data = [
    `الأسبوع المعني: ${c.week} إلى ${addDays(c.week, 6)}.`,
    rules ? `## تعليماته لك (يكتبها هو، أو Claude بطلبه): التزمها\n${rules}` : '',
    about ? `## ما يعرفه عنه Claude في مشروعه من خارج التطبيق (يكتبه Claude، وهو أصدق مما تستنتجه من البيانات)\n${about}` : '',
    `## تقرير الأسبوع من التطبيق\n${reportExport(P)}`,
    `## إنجازه في أيام الأسبوع (عدد ما أُنجز، من الأحد إلى السبت)\n${advChartOf(c.week).join('، ')}`,
    `## مهامه في «خطِّط» وغيرها (بمعرّفاتها)\n${advTasksText(c.week)}`,
    `## كتبه ومشاريعه وأهدافه (بمعرّفاتها)\n${advMoreText()}`,
    `## أهداف الأسابيع المفتوحة (لمهمة جديدة في السلسلة)\n${advGoalsText()}`,
    `## كل ما في تطبيقه غير ذلك (لـ set، بمجموعاتها ومعرّفاتها)\n${advAllText()}`,
    `## قوائمه (لـ shop)\n${S.lists.map((l) => `- ${l.name}`).join('\n') || 'لا قوائم'}`,
    `## أعماله في «مؤلفاتي» (الكتب بعناوينها وأرقامها وحدها، والمقالات والمنشورات بنصوصها)\n${await advWritingText()}`,
    `## ما اتُّفق عليه في الأسابيع السابقة\n${advPastText(c)}`,
  ].filter(Boolean).join('\n\n');
  const prompt = [
    // (v358, his words: «أقول له بعد ساعة فلا يعرف متى»): the time now goes with every message, not the date alone
    `اليوم ${today()} (${AR_DN[parse(today()).getDay()]})، والساعة الآن ${advNowHM()} بتوقيت جواله.`,
    c.msgs.length ? `## الحوار حتى الآن\n${advTranscript(c)}` : '',
    fin ? `## مسودتك لمراجعة هذا الأسبوع (كتبتها قبلُ، ${fin.shown ? 'وقرأها هو قبل مراجعة Claude' : 'ولم يرها هو بعد'})\n${advTranscript({ msgs: [fin.base] })}` : '',
    fin ? `## ملاحظات Claude عليها (راجعها في مشروعه مقابل بياناته وما يعرفه عنه، وأجاب عن أسئلتك له)\n${fin.notes.map((x) => `- ${x}`).join('\n')}` : '',
    fin ? 'المطلوب الآن: اكتب له النسخة الأخيرة من مراجعة هذا الأسبوع كاملة بمربعاتها، آخذاً بملاحظات Claude، فهو أعرف به منك بما خارج التطبيق؛ وإن رأيت ملاحظة تخالف البيانات مخالفة بيّنة فاتركها وقل ذلك. وفي changed اكتب ما تغيّر عن مسودتك بمراجعة Claude، كل تغيير جملة تامة، ولا تذكر فيه ما لم يتغير. ولا تقل في text إن Claude راجعها: التطبيق يكتب ذلك.'
    : review ? 'المطلوب الآن: مراجعة هذا الأسبوع: ما أنجز، وما أخفق فيه، والأسباب المرجّحة، وأسئلتك إن احتجت. وإن لم تحتج إلى سؤال فأعطه حلولك الشاملة وتعديلاتك الآن.' : 'المطلوب الآن: أجبه عن رسالته الأخيرة بما يخدم غايته، وإن كفتك أجوبته فأعطه حلولك الشاملة وتعديلاتك.',
  ].filter(Boolean).join('\n\n');
  return AI.ask({ system: ADV_SYSTEM, cache: data, prompt, schema: ADV_SCHEMA, effort: review || fin ? 'high' : 'medium', maxTokens: 12000, model: ADV_MODEL, onText });
}

async function advRun(c, review) {
  if (!AI.cfg().key) { advUi.err = 'مستشارك يعمل بـClaude Opus. أضف مفتاح Claude من «الإعدادات ← الذكاء الاصطناعي».'; render(); return; }
  advUi.busy = c.id; advUi.err = ''; advUi.live = '';
  if (ui.tab === 'advisor') render();
  try {
    let r = await advAsk(c, review, null, advLiveOn);
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = { text: r }; } }
    r = r && typeof r === 'object' ? r : {};
    const live = advChat(c.id);
    if (!live) return;
    const acts = (Array.isArray(r.acts) ? r.acts : []).filter((a) => a && typeof a === 'object').slice(0, 12).map((a) => normalizeAdvAct({ ...a, st: '', auto: false, prev: '', made: '', undone: false })).filter((a) => advActOk(a));
    let did = 0;
    for (const a of acts) {
      if (a.mode !== 'do' || a.type === 'del') continue; // (a delete always waits for his tap)
      if (!advActOk(a) || advApply(a)) continue; // (could not: it stays as a suggestion)
      a.st = 'ok'; a.auto = true; a.at = Date.now(); did++;
    }
    live.msgs.push(normalizeAdvMsg({ r: 'a', t: r.text, done: r.done, missed: r.missed, causes: r.causes, solutions: r.solutions, questions: r.questions, claude: r.claude, acts, review, chart: review ? advChartOf(live.week) : null, cr: review && live.week < weekStartOf(today()) ? 'no' : '' }));
    live.updated = Date.now();
    // (v356, his words: «إذا أرسل رسالة يجي في مؤشر مستشارك فوق علامة، ما يجي شيء حتى لو أرسل»): a reply he is not
    // looking at (another page, another chat, the app in the background) marks the chat unread, as the review does
    live.unread = !(document.visibilityState === 'visible' && ui.tab === 'advisor' && advUi.chat === live.id && !advUi.list);
    save();
  } catch (e) { advUi.err = AI.friendly(e); }
  finally { advUi.busy = ''; advUi.live = ''; if (ui.tab === 'advisor') { render(); advScroll(); } else toast('أجابك مستشارك. افتحه من زر «مستشارك».'); advBadge(); }
}
// (v348) his reply shows while it is written: the answer is JSON whose first field is «text», so what has come of it is read
// as it streams (the boxes after it come with the finished reply)
function advLiveText(raw) {
  const m = /^\s*\{\s*"text"\s*:\s*"/.exec(raw || '');
  if (!m) return '';
  const E = { n: '\n', t: ' ', r: '', b: '', f: '' };
  let out = '', i = m[0].length;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '"') break;
    if (ch !== '\\') { out += ch; i++; continue; }
    const n = raw[i + 1];
    if (n === undefined) break;
    if (n === 'u') { const h = raw.slice(i + 2, i + 6); if (h.length < 4) break; out += String.fromCharCode(parseInt(h, 16) || 32); i += 6; continue; }
    out += n in E ? E[n] : n; i += 2;
  }
  return out;
}
function advLiveOn(raw) {
  const t = advLiveText(raw);
  if (!t || t === advUi.live) return;
  const first = !advUi.live;
  advUi.live = t;
  const el = document.getElementById('advLive');
  if (!el) return;
  const p = el.querySelector('.adv-live-t'), h = el.querySelector('.adv-live-h');
  if (p) p.textContent = t;
  if (h) h.textContent = 'يكتب مستشارك…';
  if (first) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function advScroll() { requestAnimationFrame(() => { const l = document.querySelector('.adv-chat > :last-child'); if (l) l.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); }

function advStart(wk) {
  let c = advOfWeek(wk);
  if (!c) { c = normalizeAdvChat({ week: wk }); S.advisor.push(c); save(); }
  advUi.chat = c.id; advUi.list = false;
  if (ui.tab !== 'advisor') go('advisor');
  if (!advUi.busy && !c.msgs.some((m) => m.review) && !c.draft && advUi.auto !== wk) advRun(c, true);
  else { render(); advScroll(); }
}
function advSend() {
  const el = $('advText'), text = (el ? el.value : advUi.draft).trim();
  if (!text || advUi.busy) return;
  let c = advChat(advUi.chat);
  if (!c) { c = advOfWeek(weekStartOf(today())) || normalizeAdvChat({ week: weekStartOf(today()) }); if (!S.advisor.includes(c)) S.advisor.push(c); advUi.chat = c.id; }
  c.msgs.push(normalizeAdvMsg({ r: 'u', t: text }));
  c.updated = Date.now();
  advUi.draft = '';
  save();
  advRun(c, false);
}

// ---------- the edits: checked, described, applied by his tap only (never a delete) ----------
const advDaysName = (ds) => ds.map((d) => AR_DN[d]).join(' و');
function advActLabel(a) {
  const t = getTask(a.task), n = t ? `«${t.title}»` : 'المهمة';
  switch (a.type) {
    case 'days': return `${n}: أيامها ${advDaysName(a.days || [])}`;
    case 'time': return a.time ? `${n}: الساعة ${a.time}` : `${n}: بلا وقت`;
    case 'date': return `${n}: يومها ${fmtDate(a.date, { weekday: 'long', day: 'numeric', month: 'long' })}`;
    case 'title': return `${n} تصير «${a.title}»`;
    case 'prio': return `${n}: أهمية قصوى`;
    case 'rem': return `تذكير: «${a.title}»${a.date || a.time ? ` | ${a.date ? dueLabel(a.date) : 'اليوم'}${a.time ? ' ' + fmtMin(minutesOf(a.time)) : ''}` : ''}`;
    case 'shop': return `إلى قائمة «${advShopList(a).name}»: ${a.title}`;
    case 'idea': return `فكرة: «${a.title}»`;
    case 'done': return `${n}: أُنجزت ${a.date && a.date !== today() ? dueLabel(a.date) : 'اليوم'}`;
    case 'del': return `حذف ${t && isGoal(t) ? 'الهدف' : 'مهمة'} ${n}`;
    case 'book': return `كتاب جديد «${a.title}» في «${BOOK_STATUS[a.list] || BOOK_STATUS.want}»`;
    case 'bkst': { const b = getBook(a.task); return `«${b ? b.title : 'الكتاب'}» يصير «${BOOK_STATUS[a.list] || ''}»`; }
    case 'proj': return `مشروع جديد «${a.title}»`;
    case 'goal': { const g = kgOf(a.task), gn = g ? `«${g.text}»` : 'الهدف'; return a.list ? `${gn}: ${KH_GSTAT[a.list] || ''}` : `${gn} يصير «${a.title}»`; }
    case 'ygoal': { const v = kgOf(a.wg); return `هدف سنة جديد «${a.title}»${v ? ` تحت رؤية «${v.text}»` : ''} | ${khKeyLabel(advYk(a))}`; }
    case 'note': return `ملاحظة جديدة «${a.title}»`;
    case 'wtitle': { const w = advWork(a.task); return `عنوان ${w && w.kind === 'article' ? 'المقالة' : 'المنشور'} «${w ? advWorkName(w) : ''}» يصير «${a.title.trim()}»`; }
    case 'set': { const x = advSetItem(a), f = advSetFields(a); return `${ADV_ALL[a.list] ? ADV_ALL[a.list].replace(/ \(.*\)$/, '') : 'تعديل'}: «${x ? advItemName(x) : ''}»: ${f ? Object.values(f).map((v) => `«${typeof v === 'string' ? v.slice(0, 80) : JSON.stringify(v)}»`).join('، ') : ''}`; }
    default: return `مهمة جديدة «${a.title}»${a.days ? ` في ${advDaysName(a.days)}` : a.date ? ` يوم ${a.date}` : ''}`;
  }
}
// a list by its name (or a word of it); else the first list
function advShopList(a) {
  const n = String(a.list || '').trim();
  return (n && (S.lists.find((l) => l.name === n) || S.lists.find((l) => l.name.includes(n) || n.includes(l.name)))) || S.lists[0] || { id: 'home', name: 'البيت' };
}
// (v343) a post or an article of «مؤلفاتي» (never a book): the one the page holds, else the one read for this reply
const advWork = (id) => ((typeof wrUi !== 'undefined' && wrUi.list) || advUi.works || []).find((w) => w.id === id) || null;
// (v343) «set»: a field of any item of the app by his order; the fields are JSON in «text», each must be one the item has,
// of the same kind of value, and the collection's own normalizer must keep it
const advSetItem = (a) => (ADV_ALL[a.list] && Array.isArray(S[a.list]) ? S[a.list].find((x) => x && x.id === a.task) : null);
function advSetFields(a) { try { const f = JSON.parse(a.text || ''); return f && typeof f === 'object' && !Array.isArray(f) && Object.keys(f).length ? f : null; } catch { return null; } }
const advItemName = (x) => String(x.title || x.name || x.text || x.q || x.question || x.label || x.id).replace(/<[^>]+>/g, '').slice(0, 50);
// (what has its own type, which keeps the app's links: a task's days and dates, a book's state, a goal's place in the chain)
const ADV_SETOWN = { tasks: ['repeat', 'due', 'from', 'time', 'prayer', 'alarms', 'kgoal', 'bookId', 'sciId', 'done', 'doneAt', 'kind', 'left', 'readOn'], books: ['status', 'start', 'end', 'ygoal', 'rdays'], kgoals: ['status', 'closedAt', 'parent', 'level', 'period', 'months', 'wk', 'ticks'], projects: ['ygoal', 'topic'] };
const advKind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
function advSetTry(a) {
  const x = advSetItem(a), f = advSetFields(a), norm = Sync.normOf(a.list);
  if (!x || !f || !norm) return null;
  const own = ADV_SETOWN[a.list] || [];
  for (const [k, v] of Object.entries(f)) {
    if (ADV_NOSET.includes(k) || own.includes(k) || !(k in x)) return null;
    if (advKind(x[k]) !== advKind(v) && !(advKind(x[k]) === 'null' || advKind(v) === 'null')) return null;
  }
  const y = norm(JSON.parse(JSON.stringify({ ...x, ...f })));
  if (!y || y.id !== x.id) return null;
  if (Object.keys(f).some((k) => JSON.stringify(y[k]) !== JSON.stringify(f[k]))) return null; // (the app did not take the value as given)
  if (Object.keys(f).every((k) => JSON.stringify(x[k]) === JSON.stringify(f[k]))) return null; // (nothing would change)
  return y;
}
function advActOk(a) {
  if (a.type === 'wtitle') { const w = advWork(a.task); return !!w && w.kind !== 'book' && !!a.title.trim() && a.title.trim() !== (w.title || '').trim(); }
  if (a.type === 'set') return !!advSetTry(a);
  if (a.type === 'rem') return !!a.title.trim() && !(a.date && a.date < today()) && !(a.time && (a.date || today()) === today() && minutesOf(a.time) <= minutesOf(new Date().toTimeString().slice(0, 5)));
  if (a.type === 'shop' || a.type === 'idea' || a.type === 'note' || a.type === 'proj') return !!a.title.trim();
  if (a.type === 'book') return !!a.title.trim() && (!a.list || !!BOOK_STATUS[a.list]);
  if (a.type === 'bkst') { const b = getBook(a.task); return !!b && !!BOOK_STATUS[a.list] && b.status !== a.list; }
  if (a.type === 'goal') { const g = kgOf(a.task); return !!g && (a.list ? !!KH_GSTAT[a.list] && g.status !== a.list : !!a.title.trim() && a.title.trim() !== g.text); }
  if (a.type === 'ygoal') { const v = kgOf(a.wg); return !!a.title.trim() && !!v && v.level === 'life' && v.status === 'open' && khYearChoices('').some(([k]) => k === advYk(a)) && advYk(a)[0] === khCt(); } // (the plan's own calendar: one of the other would turn the whole plan to it)
  if (a.type === 'add') {
    if (!a.title.trim() || (a.date && a.date < today())) return false;
    const wg = kgOf(a.wg), mg = wg && wg.level === 'week' ? kgOf(wg.parent) : null;
    if (mg && khChainEnd(mg) && (khChainEnd(mg) < today() || (a.date && a.date > khChainEnd(mg)))) return false; // (its goal's months are over, or the day is after them: it would never show)
    return true;
  }
  const t = getTask(a.task);
  if (!t || t.left || t.sciId) return false;
  if (t.bookId && a.type !== 'time') return false;
  if (a.type === 'done') { const d = a.date || today(); return d <= today() && !doneOn(t, d) && !notYetOn(t, d) && !offDay(t, d); }
  if (a.type === 'del') return true;
  if (a.type === 'days') return isRepeat(t) && !!a.days;
  // a one-time task: a day from today; in the chain, within its own week; a project's task outside the chain has no day (v150)
  if (a.type === 'date') return !isRepeat(t) && !!a.date && a.date >= today() && (t.kgoal ? !t.due || weekStartOf(a.date) === weekStartOf(t.due) : !t.projectId);
  if (a.type === 'title') return !!a.title.trim();
  return true;
}
function advApply(a) {
  if (!advActOk(a)) return a.type === 'rem' ? 'فات موعد هذا التذكير. اطلبه من مستشارك بوقت جديد.' : 'لم يعد هذا التعديل ممكناً: المهمة تغيّرت أو حُذفت.';
  if (a.type === 'rem') {
    const r = normalizeReminder({ text: a.title.trim(), due: a.time ? a.date || today() : a.date, time: a.time });
    S.reminders.push(r); a.made = r.id; S.settings.remShown = Date.now();
    if (r.time) ensureNotifPermission();
    return '';
  }
  if (a.type === 'shop') {
    const l = advShopList(a), ex = S.shop.find((x) => x.name === a.title.trim() && x.cat === l.id);
    if (ex && ex.need) return 'موجود في القائمة.';
    if (ex) { a.prev = JSON.stringify(ex); ex.need = true; ex.updated = Date.now(); a.made = ex.id; return ''; }
    const x = normalizeShop({ name: a.title.trim(), cat: l.id }); S.shop.push(x); a.made = x.id;
    return '';
  }
  if (a.type === 'idea') { const x = normalizeIdea({ text: a.title.trim(), details: a.text || '', created: Date.now() }); S.ideas.push(x); a.made = x.id; return ''; }
  if (ADV_COLL[a.type]) return advApplyMore(a);
  if ((a.type === 'wtitle' || a.type === 'set') && !a.label) a.label = advActLabel(a); // (its name as it was, before the change)
  if (a.type === 'wtitle') { const w = advWork(a.task); a.prev = JSON.stringify({ title: w.title || '' }); w.title = a.title.trim(); wrSave(w, 1500); return ''; }
  if (a.type === 'set') {
    const y = advSetTry(a), i = S[a.list].findIndex((x) => x.id === y.id);
    a.prev = JSON.stringify(S[a.list][i]);
    if ('updated' in y) y.updated = Date.now();
    S[a.list][i] = y;
    return '';
  }
  if (a.type !== 'add') { const t0 = getTask(a.task); a.prev = JSON.stringify(t0); }
  if (a.type === 'done') { toggle(a.task, a.date || today(), true); return doneOn(getTask(a.task), a.date || today()) ? '' : 'لم تُشطب.'; }
  if (a.type === 'del') { dropTask(a.task); return ''; }
  if (a.type === 'add') {
    const wg = kgOf(a.wg), mg = wg && wg.level === 'week' ? kgOf(wg.parent) : null;
    const base = { title: a.title.trim(), time: a.time, alarms: a.time ? [0] : [], priority: 'mid', ...(mg ? { kgoal: wg.id, roleId: kgRoleId(wg) } : {}) };
    const t = a.days
      ? normalize({ ...base, kind: 'goal', repeat: { days: a.days, start: today(), until: mg ? khChainEnd(mg) || '' : '' } })
      : normalize({ ...base, kind: 'task', due: a.date || '' });
    S.tasks.push(t);
    a.made = t.id;
    if (t.alarms.length) ensureNotifPermission();
    return '';
  }
  const t = getTask(a.task), before = khTiming(t);
  if (a.type === 'days') {
    const r = { ...t.repeat, days: [...a.days] };
    delete r.per; delete r.mv; delete r.skip;
    t.repeat = normalizeRepeat(r);
  }
  if (a.type === 'time') { t.time = a.time; t.prayer = null; if (a.time && !t.alarms.length) t.alarms = [0]; if (!a.time) t.alarms = []; }
  if (a.type === 'date') { t.due = a.date; t.from = ''; }
  if (a.type === 'title') t.title = a.title.trim();
  if (a.type === 'prio') t.priority = 'high';
  khUnfire(t, before);
  if (t.alarms.length) ensureNotifPermission();
  return '';
}
// «تراجع»: what was made goes, a task comes back as it was (a deleted one too)
const advCanUndo = (a) => a.st === 'ok' && !a.undone && (!!a.prev || !!a.made);
function advUndo(v) {
  const [cid, mid, aid] = String(v).split('|');
  const c = advChat(cid), m = c && c.msgs.find((x) => x.id === mid), a = m && m.acts.find((x) => x.id === aid);
  if (!a || !advCanUndo(a)) return;
  if (a.type === 'rem') S.reminders = S.reminders.filter((x) => x.id !== a.made);
  else if (a.type === 'idea') S.ideas = S.ideas.filter((x) => x.id !== a.made);
  else if (a.type === 'shop') { if (a.prev) { const i = S.shop.findIndex((x) => x.id === a.made); if (i >= 0) S.shop[i] = normalizeShop(JSON.parse(a.prev)); } else S.shop = S.shop.filter((x) => x.id !== a.made); }
  else if (a.type === 'add') dropTask(a.made);
  else if (a.type === 'wtitle') { const w = advWork(a.task); if (w) { w.title = JSON.parse(a.prev).title; wrSave(w, 1500); } }
  else if (a.type === 'set') { const old = Sync.normOf(a.list)(JSON.parse(a.prev)), i = S[a.list].findIndex((x) => x.id === old.id); if (i >= 0) S[a.list][i] = old; else S[a.list].push(old); }
  else if (ADV_COLL[a.type]) advUndoMore(a);
  else if (a.prev) {
    const old = normalize(JSON.parse(a.prev)), i = S.tasks.findIndex((x) => x.id === old.id), cur = i >= 0 ? S.tasks[i] : null;
    const before = cur ? khTiming(cur) : null;
    if (cur) S.tasks[i] = old; else S.tasks.push(old);
    if (before) khUnfire(old, before);
  }
  a.undone = true; c.updated = Date.now();
  save(); render();
  toast('تراجعت عنه');
}
// (v335) the books, projects, goals of «خطِّط» and notes: added, or changed, by his ask or tap; «تراجع» takes it back
const advYk = (a) => (/^[gh]\d{4}$/.test(a.list || '') ? a.list : khYrKey(today()));
function advApplyMore(a) {
  const col = ADV_COLL[a.type];
  if (ADV_NEW.includes(a.type)) {
    let x;
    if (a.type === 'book') {
      const st = BOOK_STATUS[a.list] ? a.list : 'want';
      x = normalizeBook({ title: a.title.trim(), author: a.text.trim(), status: st, start: st === 'reading' ? today() : '' });
    }
    if (a.type === 'proj') x = normalizeProject({ name: a.title.trim(), desc: a.text.trim(), created: Date.now(), color: PROJECT_COLORS[S.projects.length % PROJECT_COLORS.length][0] });
    if (a.type === 'ygoal') { const v = kgOf(a.wg); x = normalizeKGoal({ level: 'year', roleId: v.roleId, parent: v.id, text: a.title.trim(), why: a.text.trim(), period: advYk(a) }); }
    if (a.type === 'note') x = normalizeMemo({ title: a.title.trim(), html: plainToNoteHTML(a.text.trim()) });
    S[col].push(x); a.made = x.id;
    return '';
  }
  if (a.type === 'bkst') {
    const b = getBook(a.task);
    a.prev = JSON.stringify(b);
    const st = a.list;
    if (st === 'reading') { b.start = b.start || today(); b.end = ''; }
    if (st === 'read') b.end = b.start ? today() : '';
    if (st === 'stalled') b.end = today();
    if (st === 'want') { b.start = ''; b.end = ''; }
    b.status = st;
    return '';
  }
  if (a.type === 'goal') {
    const g = kgOf(a.task);
    a.prev = JSON.stringify(g);
    if (a.list) { g.status = a.list; g.closedAt = a.list === 'open' ? '' : today(); } else g.text = a.title.trim();
    if (!a.list && g.level === 'year') khNameProj(g); // (a project's name follows its year goal, v126)
    return '';
  }
  return 'لا أعرف هذا التعديل.';
}
function advUndoMore(a) {
  const col = ADV_COLL[a.type];
  if (ADV_NEW.includes(a.type)) { S[col] = S[col].filter((x) => x.id !== a.made); if (col === 'kgoals') S.projects.forEach((p) => { if (p.ygoal === a.made) p.ygoal = ''; }); return; }
  if (!a.prev) return;
  const old = JSON.parse(a.prev), i = S[col].findIndex((x) => x.id === old.id);
  const back = col === 'books' ? normalizeBook(old) : normalizeKGoal(old);
  if (i >= 0) S[col][i] = back; else S[col].push(back);
  if (col === 'kgoals' && back.level === 'year') khNameProj(back);
}
// what it gets read of them, with their ids
function advMoreText() {
  const bk = S.books.filter((b) => b.status !== 'read' || (b.end && b.end >= addDays(today(), -60))).slice(0, 80)
    .map((b) => `- [${b.id}] «${b.title}»${b.author ? ` | ${b.author}` : ''} | ${BOOK_STATUS[b.status]}${b.pages ? ` | صفحة ${b.page || 0} من ${b.pages}` : ''}`);
  const pj = S.projects.filter((p) => !p.doneAt).slice(0, 60).map((p) => { const g = kgOf(p.ygoal); return `- [${p.id}] «${p.name}»${g ? ` | هدف السنة «${g.text}»` : ' | ليس هدف سنة بعد'}`; });
  const lv = { life: 'رؤية', year: 'هدف سنة', month: 'هدف شهر', week: 'هدف أسبوع' };
  const gs = S.kgoals.filter((g) => g.level !== 'week' && (g.status === 'open' || (g.closedAt && g.closedAt >= addDays(today(), -30)))).slice(0, 80)
    .map((g) => { const r = khRole(kgRoleId(g) || g.roleId); return `- [${g.id}] ${lv[g.level]} «${g.text}»${g.level === 'year' ? ` | ${khKeyLabel(g.period)}` : g.level === 'month' && kgYear(g) ? ` | سنة ${khKeyLabel(kgYear(g).period)}` : ''}${r ? ` | الدور: ${r.name}` : ''} | ${KH_GSTAT[g.status]}`; });
  const yrs = khYearChoices('').filter(([k]) => k[0] === khCt()).map(([k, l]) => `${k} (${l})`).join('، ');
  return `### كتب القراءة\n${bk.join('\n') || '(لا كتب)'}\n### المشاريع\n${pj.join('\n') || '(لا مشاريع)'}\n### أهداف «خطِّط» (الرؤى وأهداف السنة والشهر؛ وأهداف الأسابيع في القسم التالي)\n${gs.join('\n') || '(لا أهداف)'}\n### السنوات الممكنة لهدف سنة جديد (list)\n${yrs}`;
}
function advDecide(v, ok) {
  const [cid, mid, aid] = String(v).split('|');
  const c = advChat(cid), m = c && c.msgs.find((x) => x.id === mid), a = m && m.acts.find((x) => x.id === aid);
  if (!a || a.st) return;
  if (ok) {
    const bad = advApply(a);
    if (bad) { toast(bad); return; }
    toast(a.type === 'del' ? 'حُذفت' : 'طبّقته');
  }
  a.st = ok ? 'ok' : 'no'; a.at = Date.now();
  c.updated = Date.now();
  save(); render();
}

// ---------- the week's report as a PDF, in the style of «أوشال» (Amiri, Aref Ruqaa, dark red) ----------
function advPdf(cid) {
  const c = advChat(cid);
  if (!c) return;
  const rv = [...c.msgs].reverse().find((m) => m.review && m.cr === 'ok') || c.msgs.find((m) => m.review) || normalizeAdvMsg({});
  const ch = rv.chart || advChartOf(c.week), max = Math.max(1, ...ch);
  const sols = c.msgs.filter((m) => m.r === 'a').flatMap((m) => m.solutions);
  const acts = c.msgs.flatMap((m) => m.acts).filter((a) => a.st === 'ok');
  const qa = c.msgs.filter((m) => m.r === 'u');
  const sec = (k, h, l, mk) => `<section class="apd-box apd-${k}"><h2>${h}</h2>${l.length ? l.map((x, i) => `<div class="apd-row"><span class="apd-mk">${mk(i)}</span><span>${esc(x)}</span></div>`).join('') : '<p class="apd-none">لا شيء</p>'}</section>`;
  let box = document.getElementById('print');
  if (!box) { box = document.createElement('div'); box.id = 'print'; document.body.appendChild(box); }
  let pg = document.getElementById('pageSize');
  if (!pg) { pg = document.createElement('style'); pg.id = 'pageSize'; document.head.appendChild(pg); }
  pg.textContent = '@page{size:170mm 240mm;margin:16mm 15mm}';
  box.className = '';
  box.innerHTML = `<div class="apd" dir="rtl"><h1>تقرير أسبوعك</h1><p class="apd-meta">${esc(advWeekName(c.week))} | من «مستشارك» في «الوعي الشخصي»</p>
    ${rv.t ? `<section class="apd-box apd-sum"><h2>أسبوعك باختصار</h2>${advParas(rv.t)}</section>` : ''}
    <section class="apd-box apd-chart"><h2>إنجازك في أيام الأسبوع</h2><div class="apd-bars">${ch.map((n, i) => `<div><span style="height:${n ? Math.max(6, Math.round((n / max) * 100)) : 2}%"></span><b>${n || ''}</b><small>${ADV_DAYS[i]}</small></div>`).join('')}</div></section>
    ${sec('good', 'ما أنجزت', rv.done, () => '✓')}${sec('bad', 'ما أخفقت فيه', rv.missed, () => '✕')}${sec('why', 'الأسباب المرجّحة', rv.causes, () => '●')}
    ${qa.length ? sec('said', 'ما قلته', qa.map((m) => m.t), () => '●') : ''}
    ${sec('sol', 'الحلول الشاملة', sols, ADV_NUM)}${sec('act', 'ما طبّقته في خطتك', acts.map((a) => a.label || advActLabel(a)), () => '✓')}</div>`;
  toast('اختر «حفظ PDF» من نافذة الطباعة، ثم افتحه أو أرسله');
  setTimeout(() => window.print(), 300);
}

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-adv]');
  if (!el) return;
  const { adv: a, v } = el.dataset;
  if (a === 'start') advStart(v);
  if (a === 'ok' || a === 'no') advDecide(v, a === 'ok');
  if (a === 'pdf') advPdf(v);
  if (a === 'undo') advUndo(v);
  if (a === 'quote') advQuote(v);
  if (a === 'copy') advCopy(v);
  if (a === 'draft-now') advDraftNow(v);
  if (a === 'down') { advToEnd(true); return; }
  if (a === 'list') { advUi.list = true; render(); window.scrollTo({ top: 0 }); }
  if (a === 'list-x') { advUi.list = false; render(); }
  if (a === 'open') { advUi.chat = v; advUi.list = false; if (ui.tab !== 'advisor') go('advisor'); else render(); advScroll(); }
  if (a === 'now') { const c = advOfWeek(weekStartOf(today())); advUi.chat = c ? c.id : ''; render(); }
});
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-adv-form]')) return;
  e.preventDefault();
  advSend();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'advText') return;
  advUi.draft = e.target.value;
  e.target.style.height = 'auto';
  e.target.style.height = Math.min(160, e.target.scrollHeight) + 'px';
});

// ---------- (v333) the week's review goes to Claude first ----------
// His words: «المستشار إذا طلبناه الجلسة الأسبوعية… يتواصل معك ويسألك، يعني يعطيك هو الخلاصة قبل أن يعطيني إياها، ثم أنت
// تقرأها ثم تتناقش أنت وإياه، ثم يكتب لي بناء على ما صار منك، مع إيضاح أنك راجعتها»؛ and the time «الأحد، حلو بعد اكتمال الأسبوع».
// On Sunday or Monday, the first opening writes the week before's review as a hidden draft (c.draft, synced). Claude's weekly
// session in his project reads it and writes its notes in S.settings.advCR = {wk, at, notes} (and its answers in advAbout).
// Then the advisor writes the last version with «راجعها Claude» and «ما تغيّر بمراجعة Claude», the badge on its button and,
// when the app is out of sight, a notification. Before Claude's review he may read the draft, marked «لم يراجعها Claude بعد».
const advCRFor = (wk) => { const r = S.settings.advCR; return r && typeof r === 'object' && r.wk === wk && Array.isArray(r.notes) && r.notes.length ? r : null; };
let advAutoFail = 0;
function advMsgOf(r, review, wk, extra) {
  const acts = (Array.isArray(r.acts) ? r.acts : []).filter((a) => a && typeof a === 'object').slice(0, 12)
    .map((a) => normalizeAdvAct({ ...a, mode: 'suggest', st: '', auto: false, prev: '', made: '', undone: false })).filter((a) => advActOk(a)); // (nobody asked: all wait for his tap)
  return normalizeAdvMsg({ r: 'a', t: r.text, done: r.done, missed: r.missed, causes: r.causes, solutions: r.solutions, questions: r.questions, claude: r.claude, changed: r.changed, acts, review, chart: review ? advChartOf(wk) : null, ...extra });
}
async function advAuto() {
  if (typeof S === 'undefined' || !Array.isArray(S.advisor) || advUi.busy || advUi.auto || advUi.fin || !navigator.onLine || !AI.cfg().key) return;
  const wk = advDueWeek();
  if (!wk) return;
  let c = advOfWeek(wk);
  const rv = c ? c.msgs.filter((m) => m.review) : [];
  const cr = advCRFor(wk);
  if (c && cr && cr.at > c.crDone && !rv.some((m) => m.cr === 'ok')) {
    const base = c.draft || [...rv].reverse().find((m) => m.cr === 'no');
    if (base) return advFinal(c, cr, base, !!rv.length);
  }
  if (rv.length || (c && c.draft) || Date.now() - advAutoFail < 30 * 60000) return;
  advUi.auto = wk;
  if (ui.tab === 'advisor' || ui.tab === 'today') render();
  try {
    let r = await advAsk(c || normalizeAdvChat({ week: wk }), true);
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = { text: r }; } }
    r = r && typeof r === 'object' ? r : {};
    c = advOfWeek(wk);
    if (c && (c.draft || c.msgs.some((m) => m.review))) return; // (made meanwhile, here or on his other device)
    if (!c) { c = normalizeAdvChat({ week: wk }); S.advisor.push(c); }
    c.draft = advMsgOf(r, true, wk, { cr: 'no' });
    c.draftAt = Date.now(); c.updated = Date.now();
    save();
    if (typeof ccdSend === 'function') ccdSend(); // (Claude reads it at once, not in 15 seconds)
  } catch { advAutoFail = Date.now(); }
  finally { advUi.auto = ''; if (ui.tab === 'advisor' || ui.tab === 'today') render(); }
}
async function advFinal(c, cr, base, shown) {
  advUi.fin = c.id;
  if (ui.tab === 'advisor' || ui.tab === 'today') render();
  try {
    let r = await advAsk(c, true, { base, notes: cr.notes.map(String), shown });
    if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = { text: r }; } }
    r = r && typeof r === 'object' ? r : {};
    const live = advChat(c.id);
    if (!live || live.msgs.some((m) => m.review && m.cr === 'ok')) return;
    live.msgs.push(advMsgOf(r, true, live.week, { cr: 'ok', crAt: cr.at }));
    live.crDone = cr.at; live.draft = null; live.updated = Date.now();
    const seen = document.visibilityState === 'visible' && ui.tab === 'advisor' && advUi.chat === live.id && !advUi.list;
    live.unread = !seen;
    save();
    if (document.visibilityState !== 'visible') advNotify();
  } catch { advAutoFail = Date.now(); }
  finally { advUi.fin = ''; if (ui.tab === 'advisor' || ui.tab === 'today') { render(); if (ui.tab === 'advisor') advScroll(); } advBadge(); }
}
function advDraftNow(id) {
  const c = advChat(id);
  if (!c || !c.draft || c.msgs.some((m) => m.review)) return;
  c.msgs.push(normalizeAdvMsg({ ...c.draft, id: uid(), cr: 'no' }));
  c.updated = Date.now();
  save(); render(); advScroll();
}
async function advNotify() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const o = { body: 'راجعها Claude. اضغط لتقرأها.', tag: 'adv', lang: 'ar', dir: 'rtl', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.showNotification('مستشارك | مراجعة أسبوعك جاهزة', o); else new Notification('مستشارك | مراجعة أسبوعك جاهزة', o);
  } catch {}
}
// the badge on «مستشارك»: how many reviews he has not read
function advBadge() {
  const b = document.getElementById('advBadge');
  if (!b || typeof S === 'undefined' || !Array.isArray(S.advisor)) return;
  const n = S.advisor.filter((c) => c.unread).length;
  b.hidden = !n;
  b.textContent = n ? digitsOut(n) : '';
  advOpenAtEnd();
  if (ui.tab === 'advisor') advDownBtn();
}
// (v335, his words: «كل ما طلعت من مستشار ثم رجعت، بدأ بي من الأول… فأنزل لأرى آخر ما جرى»): coming to the page, or to
// another chat, it opens at the last of the talk; and «↓ آخر الحوار» brings him back down when he goes up
let advSeen = '';
function advOpenAtEnd() {
  const at = ui.tab === 'advisor' && !advUi.list ? `c:${advUi.chat}` : '';
  if (at && at !== advSeen) setTimeout(() => { if (ui.tab === 'advisor') advToEnd(false); }, 80);
  advSeen = at;
}
function advToEnd(smooth) {
  const l = document.querySelector('.adv-chat > :last-child');
  if (!l) return;
  const form = document.querySelector('.adv-in'), pad = (form ? form.offsetHeight : 0) + 80;
  window.scrollTo({ top: Math.max(0, l.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + pad), behavior: smooth ? 'smooth' : 'auto' });
}
function advDownBtn() {
  const b = document.getElementById('advDown');
  if (!b) return;
  const l = document.querySelector('.adv-chat > :last-child');
  b.hidden = !(l && l.getBoundingClientRect().bottom - window.innerHeight > window.innerHeight * 0.6);
}
window.addEventListener('scroll', () => { if (ui.tab === 'advisor') advDownBtn(); }, { passive: true });
setTimeout(advAuto, 8000);
setInterval(() => { if (document.visibilityState === 'visible') advAuto(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(advAuto, 3000); });
