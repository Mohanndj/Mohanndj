// «التعديلات»: لصق النص المراجَع، ثم عرض كل تعديل، ثم تطبيق ما وُوفق عليه وحده.
// العلامة: ⟦القديم ← الجديد ¦ السبب⟧
const TM_CHAT = 'https://claude.ai/code/project/chan_01EfXBWmLQnnHuFWr8ik3VXv?thread=cmsg_01EfXBWmLQnnHuFWr8ik3VXvNJg6dhDNcH8ho6CAR3hxph';
const Tm = (() => {
  const words = (s) => [...s.matchAll(/\S+/g)].map((m) => ({ w: m[0], a: m.index, z: m.index + m[0].length }));
  const mark = (name, ranges) => { if (window.CSS && CSS.highlights && window.Highlight) { if (ranges) CSS.highlights.set(name, new Highlight(...ranges)); else CSS.highlights.delete(name); } };
  let st = null, endBar = () => {};

  // نص التحديد، وموضع كل حرف منه في الصفحة (تُترك أرقام الحواشي)
  // «root»: نص الصفحة، أو خانة الحاشية التي فيها التحديد
  function textNodes(root) {
    if (root.id === 'wrBody') return wrTextNodes();
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), out = [];
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  function read(range, root) {
    const nodes = []; let s = '', last = null, prev = null;
    for (const n of textNodes(root)) {
      if (!range.intersectsNode(n)) continue;
      const a = n === range.startContainer ? range.startOffset : 0, z = n === range.endContainer ? range.endOffset : n.length;
      if (a >= z) continue;
      const block = n.parentNode.closest('p, h2, h3, li, blockquote, td, th');
      // a new line at a new paragraph, or at a line break inside one
      if (prev && (block !== last || [...(block || root).querySelectorAll('br')].some((br) => (prev.compareDocumentPosition(br) & 4) && (br.compareDocumentPosition(n) & 4)))) s += '\n';
      last = block; prev = n;
      // (the hidden mark the editor keeps for the cursor's look, \u200B, is left out of what is read)
      let k = a;
      for (let q = a; q <= z; q++) {
        if (q < z && n.data[q] !== '\u200B') continue;
        if (q > k) { nodes.push({ n, a: k, at: s.length, len: q - k }); s += n.data.slice(k, q); }
        k = q + 1;
      }
    }
    return { s, nodes, raw: nodes.map((t) => t.n.data.slice(t.a, t.a + t.len)).join('') };
  }
  function parse(text) {
    const toks = [], eds = []; let i = 0;
    const plain = (s) => toks.push(...words(s).map((x) => ({ w: x.w, e: -1 })));
    for (const m of text.matchAll(/⟦([^⟦⟧←]*)←([^⟦⟧¦]*)(?:¦([^⟦⟧]*))?⟧/g)) {
      // marks touching the edit with no space («⟦كتابا ← كتابًا⟧.») belong to its word on both sides
      const pre = m[1].trim() ? text.slice(i, m.index).match(/[^\s⟧]*$/)[0] : '';
      const post = m[1].trim() ? text.slice(m.index + m[0].length).match(/^[^\s⟦]*/)[0] : '';
      if (!m[1].trim()) { plain(text.slice(i, m.index)); plain(m[2]); i = m.index + m[0].length; continue; } // (an addition alone: shown as an addition)
      plain(text.slice(i, m.index - pre.length));
      const old = pre + m[1].trim() + post, neu = m[2].trim() ? pre + m[2].trim() + post : pre + post;
      eds.push({ old, neu, why: (m[3] || '').trim() });
      toks.push(...words(old).map((x) => ({ w: x.w, e: eds.length - 1 })));
      i = m.index + m[0].length + post.length;
    }
    plain(text.slice(i));
    return { toks, eds };
  }
  // المقارنة كلمة كلمة: المعلَّم يُعرض بسببه، وكل اختلاف سواه يظهر «بلا علامة»
  function compare(S0, pasted) {
    const A = words(S0), { toks: B, eds } = parse(pasted), n = A.length, m = B.length;
    if (!n || !m) return null;
    if (n * m > 2.5e7) return 'long';
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i].w === B[j].w ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    if (L[0][0] < 0.5 * Math.max(n, m)) return null;
    const list = [], hit = eds.map(() => []); let i = 0, j = 0, ua = [], ub = [];
    const flush = () => {
      const un = ub.filter((b) => b.e < 0), neu = un.map((b) => b.w).join(' ');
      if (ua.length && (un.length || !ub.length)) list.push({ kind: 'un', a: ua[0].a, z: ua[ua.length - 1].z, neu });
      else if (un.length) {
        // (an addition at a paragraph's start goes before its first word, not at the end of the one before)
        const before = i < n && (!i || S0.slice(A[i - 1].z, A[i].a).includes('\n'));
        const at = before ? A[i].a : i ? A[i - 1].z : 0;
        list.push({ kind: 'un', a: at, z: at, neu: before ? `${neu} ` : ` ${neu}` });
      }
      ua = []; ub = [];
    };
    while (i < n || j < m) {
      if (i < n && j < m && A[i].w === B[j].w) { flush(); if (B[j].e >= 0) hit[B[j].e].push(i); i++; j++; }
      else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) ua.push(A[i++]); else ub.push(B[j++]);
    }
    flush();
    eds.forEach((e, k) => {
      const h = hit[k]; // (its words, one after the other in the text with nothing between them)
      if (h.length && h.length === words(e.old).length && h[h.length - 1] - h[0] === h.length - 1) list.push({ kind: 'ok', a: A[h[0]].a, z: A[h[h.length - 1]].z, neu: e.neu, why: e.why });
      else list.push({ kind: 'dead', old: e.old, neu: e.neu, a: 1e9 });
    });
    const out = [];
    for (const x of list.sort((p, q) => p.a - q.a)) {
      x.v = null;
      if (x.kind !== 'dead') {
        if (!x.neu.trim() && x.z > x.a) { if (S0[x.z] === ' ') x.z++; else if (S0[x.a - 1] === ' ') x.a--; } // (a deletion takes one space with it)
        x.old = S0.slice(x.a, x.z);
        if (x.old.trim() === x.neu.trim() && x.old.trim()) continue; // (nothing to change)
        if (x.old.includes('\n')) x.cross = true; // (across two lines: shown, not applied)
      }
      out.push(x);
    }
    return out;
  }

  function open() {
    if (typeof wrState === 'undefined' || !wrState) return;
    const sel = getSelection(), body = $('wrBody');
    const r = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
    const top = r && (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentNode);
    const note = top && top.closest('#wrNotes .wr-fn-ed'), root = note || (top && body.contains(top) ? body : null);
    if (!root) { toast('حدِّد النص أولًا'); return; }
    const range = r.cloneRange(), m = read(range, root), w = words(m.s);
    if (!w.length) { toast('حدِّد النص أولًا'); return; }
    st = { m, list: null, note, ws: wrState };
    endBar(); mark('tmsel', [range]); $('tm')?.remove();
    const d = document.createElement('dialog'); d.id = 'tm'; d.setAttribute('aria-label', 'التعديلات');
    const brief = w.length > 9 ? `${w.slice(0, 5).map((x) => x.w).join(' ')} … ${w.slice(-3).map((x) => x.w).join(' ')}` : m.s;
    d.innerHTML = `<div class="w"><div class="h"><b>الصق التعديلات</b><button type="button" data-tm="x">إلغاء</button></div>
      <div class="b"><p class="lab">${note ? 'المحدد من الحاشية' : 'النص المحدد'} (${wrNum(w.length)} كلمة)</p><p class="sel">${esc(brief)}</p>
      <label class="lab" for="tmIn">الصق هنا النص بعد المراجعة</label><textarea id="tmIn" dir="rtl" placeholder="اضغط مطوّلًا ثم «لصق»"></textarea>
      <button type="button" class="tm-chat" data-tm="chat">💬 افتح محادثة «مراجعة تعديلات كتاباتي» في Claude</button>
      <p class="err" id="tmErr" role="alert" hidden></p><p class="lab">لا يتغير شيء في نصك الآن. ترى التعديلات أولًا.</p></div>
      <div class="f"><button type="button" class="go" data-tm="show">اعرض التعديلات</button></div></div>`;
    document.body.append(d);
    d.addEventListener('close', () => { d.remove(); mark('tmsel'); });
    d.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tm]'); if (!t) return;
      const a = t.dataset.tm;
      if (a === 'x') d.close();
      // (v343, his words: «أضف خانة أضغط عليها، أتوجه إلى محادثة موجودة هنا، في مشروع تأليف»: its chat for reviewing his edits)
      else if (a === 'chat') window.open(S.settings.wrChat || TM_CHAT, '_blank', 'noopener');
      else if (a === 'show') {
        const text = $('tmIn').value, err = (s) => { $('tmErr').textContent = s; $('tmErr').hidden = false; };
        if (!text.trim()) return err('الصق النص أولًا.');
        const l = compare(st.m.s, text);
        if (l === 'long') return err('النص المحدد طويل. حدِّد جزءًا أقصر.');
        if (!l) return err('النص الملصق ليس هو النص المحدد. لم يتغير شيء.');
        if (!l.length) return err('لا فرق بين النصين، ولا تعديل معلَّم.');
        st.list = l; show(d);
      } else if (a === 'all') { for (const x of st.list) if (x.kind === 'ok' && !x.cross) x.v = true; show(d); }
      else if (a === 'y' || a === 'z') { const x = st.list[t.dataset.k], v = a === 'y'; if (x.cross) return; x.v = x.v === v ? null : v; show(d); }
      else if (a === 'go') apply(d);
    });
    d.showModal();
  }
  function show(d) {
    const s = st.m.s, old = d.querySelector('.b'), top = d.querySelector('.t') ? old.scrollTop : 0;
    let h = '', i = 0;
    st.list.forEach((x, k) => {
      if (x.kind === 'dead') return;
      h += `${esc(s.slice(i, x.a))}<span class="${x.v === false ? 'no' : ''}"><span class="n">${wrNum(k + 1)}</span>${x.old ? `<s>${esc(x.old)}</s>` : ''} <ins>${esc(x.neu)}</ins></span>`;
      i = x.z;
    });
    h += esc(s.slice(i));
    const yes = st.list.filter((x) => x.v).length, wait = st.list.some((x) => x.kind === 'ok' && !x.cross && !x.v);
    d.querySelector('.w').innerHTML = `<div class="h"><b>التعديلات (${wrNum(st.list.length)})</b><button type="button" data-tm="x">إلغاء</button></div>
      <div class="b"><p class="t">${h}</p>${wait && st.list.filter((x) => x.kind === 'ok').length > 1 ? '<button type="button" class="all" data-tm="all">وافق على المعلَّم كله</button>' : ''}
      ${st.list.map((x, k) => `<div class="c ${x.kind}"><span class="x">${wrNum(k + 1)}. ${x.old ? `<s>${esc(x.old)}</s>` : '(زيادة)'} ← <b>${esc(x.neu.trim()) || '(حذف)'}</b></span>
        <small>${x.cross ? 'يمتد على سطرين، فلا يُطبَّق. عدّله بيدك.' : x.kind === 'ok' ? esc(x.why) : x.kind === 'un' ? 'اختلاف بلا علامة' : 'لم أجده في نصك الحالي، فلا يُطبَّق'}</small>
        ${x.kind === 'dead' || x.cross ? '' : `<span class="q"><button type="button" class="y" data-tm="y" data-k="${k}" aria-pressed="${x.v === true}">موافق</button><button type="button" class="z" data-tm="z" data-k="${k}" aria-pressed="${x.v === false}">لا</button></span>`}</div>`).join('')}</div>
      <div class="f"><button type="button" class="go" data-tm="go"${yes ? '' : ' disabled'}>طبّق ما وافقت عليه (${wrNum(yes)})</button></div>`;
    d.querySelector('.b').scrollTop = top;
  }
  function apply(d) {
    // the text under the window must still be the one read when it opened
    if (wrState !== st.ws || st.m.nodes.some((t) => !t.n.isConnected || t.n.length < t.a + t.len) || st.m.nodes.map((t) => t.n.data.slice(t.a, t.a + t.len)).join('') !== st.m.raw) { $('tmErr')?.remove(); const p = document.createElement('p'); p.className = 'err'; p.id = 'tmErr'; p.textContent = 'تغيّر النص منذ فتحت هذه النافذة، فلم يتغير شيء. أغلقها وحدِّد النص من جديد.'; d.querySelector('.b').prepend(p); d.querySelector('.b').scrollTop = 0; return; }
    wrMark();
    const snap0 = wrState.hist[wrState.hi], done = [], ok = st.list.filter((x) => x.v).sort((x, y) => y.a - x.a);
    for (const x of ok) {
      // لا يُمس من الكلمة إلا ما اختلف منها، فيبقى تنسيقها
      let p = 0, q = 0; const o = x.old, w = x.neu;
      while (p < o.length && p < w.length && o[p] === w[p]) p++;
      while (q < o.length - p && q < w.length - p && o[o.length - 1 - q] === w[w.length - 1 - q]) q++;
      const a = x.a + p, z = x.z - q, put = w.slice(p, w.length - q);
      const at = z > a ? st.m.nodes.filter((t) => t.at < z && t.at + t.len > a) : [st.m.nodes.find((t) => t.at < a && t.at + t.len >= a) || st.m.nodes.find((t) => t.at >= a)];
      at.map((t, i) => [t, i]).reverse().forEach(([t, i]) => { // (last piece first: pieces of one text node keep their places)
        const b = Math.max(0, a - t.at) + t.a, e = Math.max(b, Math.min(t.len, z - t.at) + t.a);
        t.n.replaceData(b, e - b, i ? '' : put);
        if (!i) { const r = document.createRange(); r.setStart(t.n, Math.max(0, b - p)); r.setEnd(t.n, Math.min(t.n.length, b + put.length + q)); done.push(r); }
      });
    }
    d.close(); d.remove(); getSelection().removeAllRanges();
    if (st.note) { const keep = wrState.noteEd; wrState.noteEd = st.note; wrNoteRead(st.note); wrState.noteEd = keep; } // نص الحاشية إلى الفصل، كما يفعل «استبدل الكل»
    wrDirty(); wrMark();
    endBar();
    if (wrState.hist[wrState.hi] === snap0) { toast('لم يتغير شيء في نصك.'); return; }
    mark('tmdone', done);
    const ws = wrState, live = new AbortController();
    const bar = document.createElement('div'); bar.id = 'tmBar'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>طُبّق ${wrNum(ok.length)}، وبقي سائر ${st.note ? 'الحاشية' : 'النص'} كما هو</span><span class="acts"><button type="button" data-b="undo">تراجع</button><button type="button" data-b="x" aria-label="إغلاق">×</button></span>`;
    const end = () => { live.abort(); bar.remove(); mark('tmdone'); if (endBar === end) endBar = () => {}; };
    // «تراجع» here takes back the changes alone: if anything changed after them, it says so and touches nothing
    bar.querySelector('[data-b="undo"]').onclick = () => {
      // (the step before them; only the changes and the page's own layout came after it, as any other touch closes this bar)
      const i = wrState === ws ? wrState.hist.indexOf(snap0) : -1;
      end();
      if (i >= 0) { wrMark(); wrHistory(wrState.hist.indexOf(snap0) - wrState.hi); } else toast('تغيّر النص بعد التعديلات، فلم أتراجع. استعمل «تراجع» في أدوات الكتابة.');
    };
    bar.querySelector('[data-b="x"]').onclick = end;
    for (const id of ['wrBody', 'wrNotes']) $(id).addEventListener('input', end, { signal: live.signal });
    $('wrEditor').addEventListener('close', end, { signal: live.signal });
    // (any tool used after them closes this bar too, so its «تراجع» never takes back more than the changes)
    $('wrEditor').addEventListener('pointerdown', (e) => { if (e.target.closest('#wrTools, #wrBubble, #wrFabMenu, #wrFloat, #wrPal, #wrFind, #wrNotes button, .me-head') && !e.target.closest('#tmBar')) end(); }, { signal: live.signal, capture: true });
    endBar = end;
    $('wrEditor').append(bar);
  }
  function setup() {
    const face = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6v3H9zM9 5.5H6V20h12V5.5h-3M9 13.5l2.2 2.2 4-4.4"/></svg>التعديلات';
    for (const id of ['wrBubble', 'wrTools']) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tm-open'; b.innerHTML = face; b.onclick = open;
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      $(id).prepend(b);
    }
  }
  return { setup, compare, open };
})();
