'use strict';
// «مراجعة الأسبوع لما تدرسه» (v354): a lesson card for each science he studied this week, in «اليوم».
// His request (from his project «كبسولات معرفية», 1 Jan 2027): a card for each science, moved between by a sideways
// swipe, with its main concepts and a review question, once a week, in the page «اليوم». After the previews he asked:
// «اجمع بين الجميع» (a line of circles in «اليوم» → a page of cards that turn over: a question with choices, then the answer),
// «أكثر سلاسة وخصوصية بالنسبة للعلم، ولكل علم لون بحيث يتمايز», «لا أريد صفحة فرعية منزاحة، أريد فرعية ثابتة» (a whole page,
// not a sheet sliding up), «معلومات مركزة… كدرس» (the card is a lesson) and «أسطراً قليلة ما يجب حفظه»; then «نفذ».
// The cards are written by Claude (from his sessions in «كبسولات معرفية») into S.sciRev through «أطلِع Claude على بياناتي»
// ({"op":"put","c":"sciRev","item":{…}}); his answer to each question is kept in the card (synced).
// A card shows from its day (by default the Saturday of its week) to the end of its week.

const SR_LOOK = [ // a science's colour and drawing, found by its name
  [/فيزياء|فيزيا/, '#1d4ed8', 'phy'], [/كيمياء/, '#7c3aed', 'chem'], [/أحياء|احياء|بيولوج/, '#15803d', 'bio'],
  [/جغرافيا/, '#0284c7', 'geo'], [/تاريخ/, '#b45309', 'his'], [/اجتماع/, '#ea580c', 'soc'], [/نفس/, '#be185d', 'psy'],
  [/فلك/, '#4338ca', 'star'], [/رياضيات|حساب|جبر|هندسة/, '#0f766e', 'math'], [/اقتصاد/, '#a16207', 'eco'], [/فلسف|منطق/, '#6d28d9', 'phil'],
];
const SR_MORE = ['#0e7490', '#9d174d', '#4d7c0f', '#c2410c', '#1e40af', '#86198f']; // for a science not in the list, by its name
const SR_ICONS = {
  phy: '<circle cx="12" cy="12" r="1.8" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
  chem: '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>',
  bio: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 19 14 10"/>',
  geo: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c3 3 3 16 0 19M12 2.5c-3 3-3 16 0 19"/>',
  his: '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
  soc: '<circle cx="12" cy="7" r="2.6"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/><path d="M7.5 20c0-3 2-5.5 4.5-5.5s4.5 2.5 4.5 5.5M1.5 19c0-2.5 1.5-4.5 3.5-4.5M22.5 19c0-2.5-1.5-4.5-3.5-4.5"/>',
  psy: '<path d="M15 21v-3h2a2 2 0 0 0 2-2v-3l2-1-2-4a7 7 0 1 0-12 5v8"/><path d="M11 9a2 2 0 1 1 2 2v1.5"/>',
  star: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  math: '<path d="M4 7h7M7.5 3.5v7M14 7h6M4 17l5-5M4 12l5 5M14 15h6M14 19h6"/>',
  eco: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  phil: '<path d="M4 6h16M4 12h10M4 18h13"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/>',
};
function srLook(x) {
  const hit = SR_LOOK.find(([re]) => re.test(x.sci));
  const c = /^#[0-9a-f]{6}$/i.test(x.c) ? x.c : hit ? hit[1] : SR_MORE[[...x.sci].reduce((n, ch) => n + ch.charCodeAt(0), 0) % SR_MORE.length];
  const k = SR_ICONS[x.k] ? x.k : hit ? hit[2] : 'book';
  return { c, k };
}
const srSvg = (k, cls = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${SR_ICONS[k] || SR_ICONS.book}</svg>`;

const srIso = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const srStr = (v) => (v == null ? '' : String(v)).trim();
function normalizeSciRev(x) {
  x = x && typeof x === 'object' ? x : {};
  const o = (Array.isArray(x.o) ? x.o : []).map(srStr).filter(Boolean).slice(0, 6);
  const a = Number.isInteger(x.a) && x.a >= 0 && x.a < o.length ? x.a : -1;
  const day = srIso(x.day), created = Number(x.created) || Date.now();
  const week = srIso(x.week) ? weekStartOf(x.week) : weekStartOf(day || iso(new Date(created)));
  return {
    id: srStr(x.id) || uid(),
    sci: srStr(x.sci) || 'علم',
    c: /^#[0-9a-f]{6}$/i.test(x.c) ? x.c : '',
    k: SR_ICONS[x.k] ? x.k : '',
    week, day,
    sub: srStr(x.sub), // a line under its name (its session, its date)
    big: srStr(x.big), // «الفكرة الجامعة»
    ls: (Array.isArray(x.ls) ? x.ls : []).map((l) => (Array.isArray(l) ? { t: l[0], p: l[1], l: l[2] } : l || {}))
      .map((l) => ({ t: srStr(l.t), p: srStr(l.p), l: srStr(l.l) })).filter((l) => l.t || l.p),
    why: srStr(x.why), // «لماذا هذه هي الأساس؟»
    mem: (Array.isArray(x.mem) ? x.mem : []).map(srStr).filter(Boolean), // «ما يجب حفظه»
    q: srStr(x.q), o, a, e: srStr(x.e),
    pick: Number.isInteger(x.pick) && x.pick >= 0 && x.pick < o.length ? x.pick : null,
    at: Number(x.at) || 0, // when he answered
    qs: srQsOf(x, o, a), // (v360) its questions, one after another; the single q/o/a/e above is the first, for older versions
    created,
  };
}
// (v360) his request: «أسئلة أكثر من سؤال واحد… أسئلة ذكية تكشف فعلاً إذا أنا عرفت وفهمت»
function srQsOf(x, o1, a1) {
  const one = (q) => {
    q = q && typeof q === 'object' ? q : {};
    const o = (Array.isArray(q.o) ? q.o : []).map(srStr).filter(Boolean).slice(0, 6);
    const a = Number.isInteger(q.a) && q.a >= 0 && q.a < o.length ? q.a : -1;
    return { q: srStr(q.q), o, a, e: srStr(q.e), pick: Number.isInteger(q.pick) && q.pick >= 0 && q.pick < o.length ? q.pick : null, at: Number(q.at) || 0 };
  };
  const qs = (Array.isArray(x.qs) ? x.qs : []).map(one).filter((q) => q.q && q.o.length > 1 && q.a >= 0).slice(0, 12);
  if (qs.length) return qs;
  const q = one({ q: x.q, o: o1, a: a1, e: x.e, pick: x.pick, at: x.at });
  return q.q && q.o.length > 1 && q.a >= 0 ? [q] : [];
}
const srFrom = (x) => x.day || addDays(x.week, 6); // its first day in «اليوم»: its day, or the Saturday of its week
function srCards(d = today()) {
  return (S.sciRev || []).filter((x) => x.week === weekStartOf(d) && srFrom(x) <= d).sort((a, b) => a.created - b.created);
}
const srHasQ = (x) => x.qs.length > 0;
const srDone = (x) => x.qs.every((q) => q.pick !== null);
const srNextQ = (x) => x.qs.findIndex((q) => q.pick === null); // -1: all answered
function srSync1(x) { const q = x.qs[0]; if (q) { x.q = q.q; x.o = q.o; x.a = q.a; x.e = q.e; x.pick = q.pick; x.at = q.at; } } // what an older version reads

// ---------- in «اليوم»: a line of circles, one for each science ----------
function sciRevTodayHTML() {
  const list = srCards();
  if (!list.length) return '';
  const q = list.filter(srHasQ), done = q.filter(srDone).length, nx = list.find((x) => !srDone(x));
  const cnt = q.length ? (done === q.length ? 'راجعتها كلها ✓' : `راجعت ${done ? done : 'صفر'} من ${q.length}`) : '';
  return todayBlock('مراجعة الأسبوع', '', `<div class="sr-circles">${list.map((x) => {
    const L = srLook(x);
    return `<button type="button" class="sr-circ${srDone(x) && srHasQ(x) ? ' done' : ''}${x === nx ? ' next' : ''}" data-sr="open" data-v="${esc(x.id)}" style="--c:${L.c}"><span class="sr-ring">${srSvg(L.k)}</span>${esc(x.sci)}</button>`;
  }).join('')}</div>`, cnt ? ` <small class="sr-cnt">${cnt}</small>` : '');
}

// ---------- the page: the cards side by side, one for each science ----------
const SR_LETTERS = 'أبجدهو';
let srCur = 0;
function srPage() {
  let d = $('srPage');
  if (d) return d;
  d = document.createElement('dialog');
  d.id = 'srPage'; d.className = 'fullscreen sr-page'; d.setAttribute('aria-label', 'مراجعة الأسبوع');
  document.body.append(d);
  d.addEventListener('close', () => render());
  return d;
}
function srDotsHTML(x, cur) { // a circle for each question: ✓ right, ✕ wrong, its number otherwise
  if (x.qs.length < 2) return '';
  return `<div class="sr-qdots">${x.qs.map((q, k) => q.pick === null ? `<i class="${k === cur ? 'cur' : ''}">${k + 1}</i>` : q.pick === q.a ? '<i class="ok">✓</i>' : '<i class="no">✕</i>').join('')}</div>`;
}
function srQNo(x, k) { return x.qs.length > 1 ? `سؤال ${k + 1} من ${x.qs.length}` : 'سؤال المراجعة'; }
function srBackHTML(x, k) {
  const q = x.qs[k], ok = q.pick === q.a, last = srNextQ(x) < 0;
  return `<div class="sr-qt">${srQNo(x, k)}</div>${srDotsHTML(x, -1)}
    <div class="sr-res ${ok ? 'ok' : 'bad'}">${ok ? '✓ أصبت' : '✗ لم تُصب هذه المرة'}</div>
    ${ok ? '' : `<div class="sr-my">اخترت: ${esc(q.o[q.pick] || '')}</div>`}
    <div class="sr-right"><b>الجواب:</b> ${esc(q.o[q.a])}</div>
    ${q.e ? `<div class="sr-why"><b>لماذا؟</b> ${esc(q.e)}</div>` : ''}
    ${x.qs.length > 1 ? `<button type="button" class="sr-next" data-sr="next" data-v="${esc(x.id)}">${last ? 'نتيجتك ←' : 'السؤال التالي ←'}</button>`
      : `<button type="button" class="sr-again" data-sr="again" data-v="${esc(x.id)}">↺ أجب مرة أخرى</button>`}`;
}
function srSumHTML(x) { // after the last question: how many he got, and which to go back to
  const bad = x.qs.map((q, k) => (q.pick === q.a ? 0 : k + 1)).filter(Boolean), n = x.qs.length - bad.length;
  return `<div class="sr-sum"><div class="sr-qt">نتيجتك في ${esc(x.sci)}</div>${srDotsHTML(x, -1)}
    <div class="sr-score">${n === x.qs.length ? `أصبت فيها كلها ✓` : `أصبت ${n ? n : 'صفر'} من ${x.qs.length}`}</div>
    ${bad.length ? `<div class="sr-why"><b>راجع:</b> ${bad.length > 1 ? 'الأسئلة' : 'السؤال'} ${bad.join(' و')}، ثم أعدها.</div>` : ''}
    <button type="button" class="sr-again" data-sr="again" data-v="${esc(x.id)}">↺ أعد الأسئلة</button></div>`;
}
function srQuizHTML(x, back) { // back: the answer of the question just picked is showing
  const nx = srNextQ(x);
  if (nx < 0 && x.qs.length > 1 && back == null) return srSumHTML(x);
  const k = back != null ? back : nx < 0 ? 0 : nx, q = x.qs[k];
  return `<div class="sr-flip${back != null || nx < 0 ? ' on' : ''}" id="srf-${esc(x.id)}" data-k="${k}"><div class="sr-inner">
    <div class="sr-side sr-f"><div class="sr-qt">${srQNo(x, k)}</div>${srDotsHTML(x, k)}<div class="sr-q">${esc(q.q)}</div>
      ${q.o.map((t, j) => `<button type="button" class="sr-opt" data-sr="pick" data-v="${esc(x.id)}" data-k="${j}"><b>${SR_LETTERS[j]}</b><span>${esc(t)}</span></button>`).join('')}</div>
    <div class="sr-side sr-b" id="srb-${esc(x.id)}">${back != null || nx < 0 ? srBackHTML(x, k) : ''}</div></div></div>`;
}
function srSlideHTML(x) {
  const L = srLook(x);
  const lesson = x.big || x.ls.length || x.why || x.mem.length ? `<div class="sr-lesson">
    ${x.big ? `<div class="sr-big"><b>الفكرة الجامعة</b>${esc(x.big)}</div>` : ''}
    ${x.ls.map((l, i) => `<div class="sr-ls"><div class="sr-lh"><span class="sr-n">${i + 1}</span><b>${esc(l.t)}</b></div>${l.p ? `<p>${esc(l.p)}</p>` : ''}${l.l ? `<div class="sr-link"><b>ربط:</b> ${esc(l.l)}</div>` : ''}</div>`).join('')}
    ${x.why ? `<div class="sr-big"><b>لماذا هذه هي الأساس؟</b>${esc(x.why)}</div>` : ''}
    ${x.mem.length ? `<div class="sr-mem"><b>ما يجب حفظه</b>${x.mem.map((m, i) => `<div class="sr-mi"><span class="sr-n">${i + 1}</span><span>${esc(m)}</span></div>`).join('')}</div>` : ''}
    ${srHasQ(x) ? '<div class="sr-qhead">اختبر فهمك</div>' : ''}</div>` : '';
  const quiz = srHasQ(x) ? `<div class="sr-quiz" id="srq-${esc(x.id)}">${srQuizHTML(x)}</div>` : '';
  return `<div class="sr-slide" style="--c:${L.c}">
    <div class="sr-hero">${srSvg(L.k, 'sr-wm')}<h3>${srSvg(L.k)}${esc(x.sci)}</h3>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>
    <div class="sr-body">${lesson}${quiz}</div></div>`;
}
function srDraw() {
  const d = $('srPage');
  if (!d) return;
  const list = srCards();
  if (!list.length) { srClose(); return; }
  srCur = Math.max(0, Math.min(list.length - 1, srCur));
  d.innerHTML = `<div class="sr-wrap">
    <div class="sr-head"><button type="button" class="sr-back" data-sr="close">${icon('back')} رجوع</button><b>مراجعة الأسبوع</b><span class="sr-pos"></span></div>
    <div class="sr-track">${list.map(srSlideHTML).join('')}</div>
    ${list.length > 1 ? `<div class="sr-foot"><div class="sr-dots">${list.map((x) => `<i style="--c:${srLook(x).c}"></i>`).join('')}</div>
      <div class="sr-nav"><button type="button" data-sr="go" data-v="-1">السابق</button><span class="muted">اسحب بإصبعك</span><button type="button" data-sr="go" data-v="1">التالي</button></div></div>` : ''}
  </div>`;
  d.querySelector('.sr-track').addEventListener('scroll', srScrolled, { passive: true });
  srMark();
}
function srMark() {
  const d = $('srPage'), list = srCards();
  if (!d || !list[srCur]) return;
  d.querySelector('.sr-wrap').style.setProperty('--cc', srLook(list[srCur]).c);
  d.querySelector('.sr-pos').textContent = list.length > 1 ? `${srCur + 1} من ${list.length}` : '';
  d.querySelectorAll('.sr-dots i').forEach((e, i) => e.classList.toggle('on', i === srCur));
  d.querySelectorAll('[data-sr="go"]').forEach((b) => { b.disabled = Number(b.dataset.v) < 0 ? srCur === 0 : srCur === list.length - 1; });
}
let srScrollT;
function srScrolled(e) {
  const tr = e.currentTarget;
  requestAnimationFrame(() => srDepth(tr));
  clearTimeout(srScrollT);
  srScrollT = setTimeout(() => { srCur = Math.round(Math.abs(tr.scrollLeft) / Math.max(1, tr.clientWidth)); srMark(); }, 60);
}
function srDepth(tr) { // the card beside shrinks a little as it is swiped away
  const w = Math.max(1, tr.clientWidth);
  [...tr.children].forEach((s, i) => { const f = Math.min(1, Math.abs(Math.abs(tr.scrollLeft) - i * w) / w); s.style.transform = f ? `scale(${1 - f * 0.05})` : ''; s.style.opacity = f ? String(1 - f * 0.35) : ''; });
}
function srGo(i, smooth) {
  const tr = $('srPage') && $('srPage').querySelector('.sr-track');
  if (!tr || !tr.children.length) return;
  srCur = Math.max(0, Math.min(tr.children.length - 1, i));
  tr.children[srCur].scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', inline: 'center', block: 'nearest' });
  srMark();
}
function srOpen(id) {
  const list = srCards(), i = list.findIndex((x) => x.id === id);
  srCur = i < 0 ? 0 : i;
  const d = srPage();
  srDraw();
  if (!d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
  requestAnimationFrame(() => srGo(srCur, false));
}
function srClose() { const d = $('srPage'); if (d && d.open) { if (typeof d.close === 'function') d.close(); else { d.removeAttribute('open'); render(); } } }

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sr]');
  if (!b) return;
  const v = b.dataset.v, x = (S.sciRev || []).find((y) => y.id === v);
  switch (b.dataset.sr) {
    case 'open': if (x) srOpen(v); break;
    case 'close': srClose(); break;
    case 'go': srGo(srCur + Number(v), true); break;
    case 'pick': {
      const f = $(`srf-${v}`);
      if (!x || !f || f.classList.contains('on')) break;
      const k = Number(f.dataset.k), q = x.qs[k];
      if (!q || q.pick !== null) break;
      q.pick = Number(b.dataset.k); q.at = Date.now(); srSync1(x);
      save();
      b.classList.add('pick');
      $(`srb-${v}`).innerHTML = srBackHTML(x, k);
      setTimeout(() => { f.classList.add('on'); haptic(); }, 220);
      break;
    }
    case 'next': { // the next question, or the result after the last
      const w = $(`srq-${v}`);
      if (!x || !w) break;
      w.innerHTML = srQuizHTML(x);
      w.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      break;
    }
    case 'again': {
      const w = $(`srq-${v}`);
      if (!x || !w) break;
      x.qs.forEach((q) => { q.pick = null; q.at = 0; }); srSync1(x);
      save();
      w.innerHTML = srQuizHTML(x);
      break;
    }
  }
});
document.addEventListener('keydown', (e) => {
  const d = $('srPage');
  if (!d || !d.open) return;
  if (e.key === 'ArrowLeft') srGo(srCur + 1, true);
  if (e.key === 'ArrowRight') srGo(srCur - 1, true);
});
