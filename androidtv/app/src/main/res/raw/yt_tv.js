// The TV app «يوتيوب الهادئ» (2026-12-24), the owner: «عندي تلفزيون من شركة tcl نظام قوقل هل يمكن أن أشغل اليوتيوب فيه
// بدون إعلانات؟ … أقصد نفس ما سوينا في الوعي الشخصي؟», and «أ: نعم، ابنه بهذا الشكل» on the two pictures shown to him
// (tv-youtube/home.png, watch.png). Run in YouTube's page in the TV app (TvActivity) after yt_noads.js, yt_calm.js and
// yt_keep.js (the phone app's own, unchanged), once a page; no bridge to anything. It adds what a TV needs:
// the first page is ours (a search box, a voice search, and his list «للاستماع» from yt_keep's storage, each with where he
// stopped); a video's page is the video alone on the whole screen with big buttons (⏪ ١٠ ث، إيقاف، ⏩ ١٠ ث، ＋ للاستماع);
// and every page is moved through with the remote's arrows (the nearest thing in that direction) and «موافق».
(function () {
  if (window.__waiTv) return;
  var st = window.__waiTv = { home: false, watch: false, keys: 0, focus: '', list: 0, played: 0 };
  if (!/(^|\.)youtube\.com$/.test(location.hostname)) return; // (Google's sign-in pages are left as they are)
  var POS = 'wai-pos', LIST = 'wai-list';
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v || d; } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { st.err = 'store'; } }
  var AR = '٠١٢٣٤٥٦٧٨٩';
  function ar(s) { return String(s).replace(/\d/g, function (d) { return AR[d]; }); }
  function clock(t) {
    t = Math.max(0, Math.floor(t || 0));
    var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60, two = function (n) { return (n < 10 ? '0' : '') + n; };
    return ar(h ? h + ':' + two(m) + ':' + two(s) : m + ':' + two(s));
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function vid() { if (location.pathname !== '/watch') return ''; var m = /[?&]v=([\w-]{6,})/.exec(location.search); return m ? m[1] : ''; }
  function video() { return document.querySelector('video'); }
  function ad() { return !!document.querySelector('.ad-showing, .ad-interrupting'); }
  function title() { return (document.title || '').replace(/\s*[-–]\s*YouTube\s*$/i, '').trim(); }

  // sizes in parts of the screen's height: a TV's page is wide and its pixels many
  var CSS = 'html.wai-tv #wai-keep,html.wai-tv #wai-sheet,html.wai-tv #wai-home{display:none!important}'
    + 'html.wai-tv :focus{outline:.6vh solid #5eead4!important;outline-offset:.3vh!important}'
    + '#wai-tvh,#wai-tvw{font-family:Roboto,Arial,sans-serif;direction:rtl;color:#e8f1ef;z-index:2147483600}'
    // the first page
    + '#wai-tvh{position:fixed;inset:0;background:#0b1514;overflow:auto;padding:4vh 5vw 10vh;box-sizing:border-box;display:none}'
    + 'html.wai-tvhome #wai-tvh{display:block}html.wai-tvhome body{overflow:hidden!important}'
    + '#wai-tvh .tvh-top{display:flex;justify-content:space-between;align-items:center}'
    + '#wai-tvh .tvh-brand{font-size:4.2vh;font-weight:bold;color:#5eead4}#wai-tvh .tvh-tag{font-size:2.4vh;color:#8aa39f}'
    + '#wai-tvh form{display:flex;gap:1.5vw;align-items:center;margin:7vh auto 0;width:62vw;background:#13312d;border-radius:6vh;padding:1.2vh 1.2vh 1.2vh 2vw;box-sizing:border-box}'
    + '#wai-tvh input{flex:1;min-width:0;font-size:3.8vh;padding:1.4vh 1.5vw;border:0;border-radius:4vh;background:transparent;color:#e8f1ef}'
    + '#wai-tvh input::placeholder{color:#8aa39f}'
    + '#wai-tvh form button{font-size:2.8vh;padding:1.4vh 2vw;border:0;border-radius:4vh;background:#1d4a44;color:#e8f1ef;white-space:nowrap}'
    + '#wai-tvh h2{font-size:3.6vh;margin:7vh 0 2.4vh;font-weight:bold}'
    + '#wai-tvh .tvh-row{display:flex;flex-wrap:wrap;gap:2vw}'
    + '#wai-tvh .tvh-card{width:20.5vw;display:flex;flex-direction:column;gap:.8vh}'
    + '#wai-tvh .tvh-go{display:block;width:100%;border:0;border-radius:2vh;background:#132522;color:inherit;padding:0;overflow:hidden;text-align:right;font:inherit}'
    + '#wai-tvh .tvh-th{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#1f3b37}'
    + '#wai-tvh .tvh-bar{display:block;height:.9vh;background:#2a3b39}#wai-tvh .tvh-bar i{display:block;height:100%;background:#ef4444;margin-right:0}'
    + '#wai-tvh .tvh-t{display:block;font-size:2.6vh;padding:1.4vh 1.2vw .4vh;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '#wai-tvh .tvh-s{display:block;font-size:2.1vh;color:#8aa39f;padding:0 1.2vw 1.6vh}'
    + '#wai-tvh .tvh-done .tvh-t{text-decoration:line-through;color:#8aa39f}'
    + '#wai-tvh .tvh-del{align-self:flex-start;font-size:2vh;padding:.6vh 1.4vw;border:0;border-radius:3vh;background:#1d3532;color:#cfe7e2}'
    + '#wai-tvh .tvh-del.arm{background:#b91c1c;color:#fff}'
    + '#wai-tvh .tvh-empty{font-size:2.6vh;color:#8aa39f}'
    + '#wai-tvh .tvh-foot{position:fixed;bottom:3vh;right:5vw;display:flex;gap:3vw;font-size:2.2vh;color:#8aa39f}'
    + '#wai-tvh .tvh-foot b{background:#1d3532;color:#e8f1ef;border-radius:1vh;padding:.3vh 1vw;margin-left:.6vw;font-weight:normal}'
    // a video's page: the video alone on the whole screen, and our buttons
    + 'html.wai-tvwatch,html.wai-tvwatch body{overflow:hidden!important;background:#000!important}'
    + 'html.wai-tvwatch #player-container-id,html.wai-tvwatch .player-container,html.wai-tvwatch #movie_player,html.wai-tvwatch .html5-video-player{position:fixed!important;'
    + 'top:0!important;left:0!important;width:100vw!important;height:100vh!important;max-height:none!important;margin:0!important;padding:0!important;'
    + 'transform:none!important;z-index:2147483500!important;background:#000!important}'
    + 'html.wai-tvwatch video{position:fixed!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;object-fit:contain!important;'
    + 'transform:none!important;z-index:2147483501!important;background:#000!important}'
    + '#wai-tvw{position:fixed;inset:0;pointer-events:none;display:none}html.wai-tvwatch #wai-tvw{display:block}'
    + '#wai-tvw .tvw-title,#wai-tvw .tvw-ctl{transition:opacity .3s}#wai-tvw.off .tvw-title,#wai-tvw.off .tvw-ctl{opacity:0}'
    + '#wai-tvw .tvw-title{position:absolute;top:5vh;right:5vw;left:30vw;font-size:3.6vh;text-shadow:0 .2vh .8vh #000;color:#fff}'
    + '#wai-tvw .tvw-note{position:absolute;top:13vh;left:5vw;background:rgba(15,118,110,.92);font-size:2.4vh;padding:1.4vh 1.4vw;border-radius:1.4vh;line-height:1.6;color:#fff;display:none}'
    + '#wai-tvw .tvw-note.on{display:block}'
    + '#wai-tvw .tvw-ctl{position:absolute;bottom:0;left:0;right:0;padding:12vh 5vw 3vh;background:linear-gradient(transparent,rgba(0,0,0,.9))}'
    + '#wai-tvw .tvw-time{display:flex;justify-content:space-between;font-size:2.8vh;color:#fff}'
    + '#wai-tvw .tvw-prog{height:1.1vh;background:#444;border-radius:1vh;margin-top:1.6vh;position:relative}'
    + '#wai-tvw .tvw-prog i{position:absolute;top:0;bottom:0;right:0;background:#ef4444;border-radius:1vh}'
    + '#wai-tvw .tvw-btns{display:flex;gap:1.6vw;justify-content:center;margin-top:3vh;pointer-events:auto}'
    + '#wai-tvw .tvw-btns button{font-size:2.6vh;padding:1.2vh 2.2vw;border:.4vh solid transparent;border-radius:4vh;background:rgba(255,255,255,.14);color:#fff;font-family:inherit}'
    + '#wai-tvw .tvw-btns button.in{background:#065f46}'
    + 'html.wai-tv #wai-tvw .tvw-btns button:focus{border-color:#5eead4!important;background:rgba(94,234,212,.28);outline:0!important}';
  function css() {
    if (document.getElementById('wai-tv-css') || !(document.head || document.documentElement)) return;
    var s = document.createElement('style');
    s.id = 'wai-tv-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  // ---- the first page: search, voice, and «للاستماع» ----
  var home = null, homeKey = '', input = null;
  function search(q) { q = (q || '').trim(); if (q) location.href = '/results?search_query=' + encodeURIComponent(q); }
  function buildHome() {
    home = el('div'); home.id = 'wai-tvh';
    var top = el('div', 'tvh-top');
    top.appendChild(el('div', 'tvh-brand', '▶ يوتيوب الهادئ'));
    top.appendChild(el('div', 'tvh-tag', 'بلا إعلانات | بلا مقترحات | بلا Shorts'));
    home.appendChild(top);
    var f = el('form'), mic = el('button', 'tvh-mic', '🎙 بصوتك');
    input = el('input');
    input.type = 'search'; input.placeholder = '🔍 ابحث في يوتيوب…'; input.autocomplete = 'off'; input.setAttribute('aria-label', 'ابحث في يوتيوب');
    mic.type = 'button';
    // (the app hears it: a page of ours it never opens, and asks the TV's voice search instead)
    mic.addEventListener('click', function () { location.href = '/?wai-voice=1'; });
    f.appendChild(input); f.appendChild(mic);
    f.addEventListener('submit', function (e) { e.preventDefault(); search(input.value); });
    home.appendChild(f);
    home.appendChild(el('h2'));
    home.appendChild(el('div', 'tvh-row'));
    var foot = el('div', 'tvh-foot');
    [['◀ ▶ ▲ ▼', 'تنقّل'], ['موافق', 'افتح'], ['رجوع', 'ارجع']].forEach(function (k) { var d = el('div'); d.appendChild(el('b', '', k[0])); d.appendChild(document.createTextNode(k[1])); foot.appendChild(d); });
    home.appendChild(foot);
    document.body.appendChild(home);
  }
  function drawHome() {
    if (!home) buildHome();
    if (!home.isConnected) document.body.appendChild(home);
    var list = load(LIST, []), pos = load(POS, {}), key = JSON.stringify([list, list.map(function (x) { return pos[x.id] || 0; })]);
    if (key === homeKey) return;
    homeKey = key;
    st.list = list.length;
    var had = document.activeElement && home.contains(document.activeElement) ? document.activeElement.dataset.k || '' : '';
    home.querySelector('h2').textContent = 'للاستماع' + (list.length ? ' (' + ar(list.length) + ')' : '');
    var row = home.querySelector('.tvh-row');
    while (row.firstChild) row.removeChild(row.firstChild);
    if (!list.length) row.appendChild(el('div', 'tvh-empty', 'لا شيء بعد. افتح مقطعاً واضغط «＋ للاستماع».'));
    list.forEach(function (it) {
      var p = pos[it.id] || {}, card = el('div', 'tvh-card' + (p.done ? ' tvh-done' : '')), go = el('button', 'tvh-go');
      go.type = 'button'; go.dataset.k = 'go:' + it.id;
      var img = el('img', 'tvh-th'); img.alt = ''; img.onerror = function () { img.style.visibility = 'hidden'; }; img.src = 'https://i.ytimg.com/vi/' + encodeURIComponent(it.id) + '/mqdefault.jpg';
      var bar = el('span', 'tvh-bar'), fill = el('i');
      fill.style.width = (p.done ? 100 : p.d && p.t ? Math.min(100, Math.round(p.t / p.d * 100)) : 0) + '%';
      bar.appendChild(fill);
      go.appendChild(img); go.appendChild(bar);
      go.appendChild(el('span', 'tvh-t', it.title || p.title || 'مقطع'));
      go.appendChild(el('span', 'tvh-s', p.done ? 'أتممته' : p.t > 5 ? 'توقفت عند ' + clock(p.t) + (p.d ? ' من ' + clock(p.d) : '') : 'لم تبدأه'));
      go.addEventListener('click', function () { location.href = '/watch?v=' + encodeURIComponent(it.id); });
      var del = el('button', 'tvh-del', 'حذف');
      del.type = 'button'; del.dataset.k = 'del:' + it.id;
      del.addEventListener('click', function () {
        if (del.dataset.arm !== '1') {
          del.dataset.arm = '1'; del.textContent = 'متأكد؟ اضغط مرة أخرى'; del.classList.add('arm');
          setTimeout(function () { if (del.isConnected) { del.dataset.arm = ''; del.textContent = 'حذف'; del.classList.remove('arm'); } }, 4000);
          return;
        }
        store(LIST, load(LIST, []).filter(function (x) { return x.id !== it.id; }));
        homeKey = '';
        drawHome();
        var first = home.querySelector('.tvh-go') || input;
        focusOn(first);
      });
      card.appendChild(go); card.appendChild(del);
      row.appendChild(card);
    });
    if (had) { var back = home.querySelector('[data-k="' + had + '"]'); if (back) focusOn(back); }
  }

  // ---- a video's page ----
  var wat = null, wTitle, wNote, wCur, wDur, wFill, bPlay, bAdd, hideAt = 0, curVid = '', resumedSeen = 0, playedFor = '', curSrc = '';
  function buildWatch() {
    wat = el('div'); wat.id = 'wai-tvw';
    wTitle = el('div', 'tvw-title'); wNote = el('div', 'tvw-note');
    var ctl = el('div', 'tvw-ctl'), time = el('div', 'tvw-time'), prog = el('div', 'tvw-prog'), btns = el('div', 'tvw-btns');
    wCur = el('span'); wDur = el('span'); time.appendChild(wCur); time.appendChild(wDur);
    wFill = el('i'); prog.appendChild(wFill);
    function btn(text, fn) { var b = el('button', '', text); b.type = 'button'; b.addEventListener('click', function () { fn(); wake(); }); btns.appendChild(b); return b; }
    btn('⏪ ١٠ ث', function () { seek(-10); });
    bPlay = btn('⏸ إيقاف', function () { toggle(); });
    btn('⏩ ١٠ ث', function () { seek(10); });
    bAdd = btn('＋ للاستماع', addToList);
    ctl.appendChild(time); ctl.appendChild(prog); ctl.appendChild(btns);
    wat.appendChild(wTitle); wat.appendChild(wNote); wat.appendChild(ctl);
    document.body.appendChild(wat);
  }
  function seek(s) { var v = video(); if (v && !ad() && isFinite(v.duration)) v.currentTime = Math.max(0, Math.min(v.duration - 1, v.currentTime + s)); }
  // (YouTube's own player is asked first: before its first start the video has nothing to play, and only the player
  // gives it its media)
  function player() { var mp = document.getElementById('movie_player'); return mp && typeof mp.playVideo === 'function' ? mp : null; }
  // before its first start YouTube's player on this site waits for a real touch, which a remote has not: our layer is
  // put aside a moment, and the app touches YouTube's own «play» for him (it hears «wai-tap» in the page's console)
  var tapAt = 0, tapUntil = 0;
  function tap() {
    if (Date.now() - tapAt < 4000) return;
    tapAt = Date.now(); tapUntil = tapAt + 1500; st.taps = (st.taps || 0) + 1;
    document.documentElement.classList.remove('wai-tvwatch');
    setTimeout(function () {
      var at = null;
      [].some.call(document.querySelectorAll('.ytmVideoPlayerOverlayPlayButton, .ytp-large-play-button, .player-controls-play-button, button.ytp-play-button, button[aria-label^="Play"], button[aria-label^="تشغيل"], #movie_player, #player-container-id, .player-container'), function (e) {
        var r = e.getBoundingClientRect();
        if (r.width < 10 || r.height < 10 || r.bottom < 0 || r.top > innerHeight) return false;
        at = { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight }; return true;
      });
      if (at) console.log('wai-tap:' + at.x.toFixed(3) + ',' + at.y.toFixed(3));
    }, 400);
  }
  function play() {
    var mp = player(), v = video();
    if (v && v.currentSrc) { try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} return; }
    // (as the phone app's check starts it: YouTube's own «play» pressed, its player and its video asked)
    var big = document.querySelector('.ytmVideoPlayerOverlayPlayButton, .ytp-large-play-button');
    if (big) { try { big.click(); } catch (e) {} }
    if (mp) { try { mp.playVideo(); } catch (e) {} }
    if (v) { try { var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {}); } catch (e) {} }
    tap();
  }
  var userPaused = false, kickAt = 0, kicks = 0;
  function pause() { userPaused = true; var mp = player(), v = video(); if (mp) { try { mp.pauseVideo(); } catch (e) {} } if (v) v.pause(); }
  function toggle() { var v = video(); if (!v) return; if (v.paused || v.ended) { userPaused = false; if (v.ended) v.currentTime = 0; play(); } else pause(); }
  function inList(id) { return load(LIST, []).some(function (x) { return x.id === id; }); }
  function addToList() {
    var id = vid(); if (!id) return;
    var list = load(LIST, []);
    if (list.some(function (x) { return x.id === id; })) return;
    list.push({ id: id, title: title() || (load(POS, {})[id] || {}).title || '', at: Date.now() });
    store(LIST, list);
  }
  function controlsOn() { return wat && !wat.classList.contains('off'); }
  // the buttons shown for a while after any key, and always while the video is stopped
  function wake() { hideAt = Date.now() + 5000; if (wat) wat.classList.remove('off'); }
  function drawWatch() {
    if (!wat) buildWatch();
    if (!wat.isConnected) document.body.appendChild(wat);
    var id = vid(), v = video();
    if (id !== curVid) {
      curVid = id; wake(); playedFor = ''; userPaused = false; kicks = 0;
      resumedSeen = (window.__waiKeep || {}).resumed || 0;
      wNote.classList.remove('on');
      if (bPlay && wat.classList.contains('off') === false) focusOn(bPlay);
    }
    wTitle.textContent = title();
    var has = id && inList(id);
    bAdd.textContent = has ? '✓ في «للاستماع»' : '＋ للاستماع';
    bAdd.className = has ? 'in' : '';
    if (!v) return;
    // (another media in the player since: the start by itself asked again)
    if (v.currentSrc !== curSrc) { curSrc = v.currentSrc; if (!ad()) playedFor = ''; }
    var d = v.duration, t = v.currentTime, isAd = ad();
    wCur.textContent = isAd ? 'إعلان يُتخطّى…' : clock(t);
    wDur.textContent = isFinite(d) && d > 0 && !isAd ? clock(d) : '';
    wFill.style.width = isFinite(d) && d > 0 && !isAd ? Math.min(100, t / d * 100) + '%' : '0';
    bPlay.textContent = v.ended ? '▶ من البداية' : v.paused ? '▶ تشغيل' : '⏸ إيقاف';
    // (yt_keep.js took him back to where he stopped: said for a few seconds)
    var r = (window.__waiKeep || {}).resumed || 0;
    if (r > resumedSeen) {
      resumedSeen = r;
      wNote.textContent = 'أكمل من حيث توقفت: ' + clock(t) + '\nوعند انتهاء المقطع يقف ولا يبدأ غيره.';
      wNote.style.whiteSpace = 'pre-line';
      wNote.classList.add('on');
      setTimeout(function () { wNote.classList.remove('on'); }, 6000);
    }
    // (the video started once by itself when its page opens: with a remote there is no tap to start it)
    // (once its player is there, or its media is: tried again every half second for a few seconds if it still stands)
    st.v = { rs: v.readyState, src: !!v.currentSrc, paused: v.paused, t: Math.floor(t), mp: !!player() };
    if (playedFor !== id && !v.paused) playedFor = id;
    else if (playedFor !== id && !v.ended && (player() || v.readyState >= 2)) {
      st.tries = (st.tries || 0) + 1;
      play();
      if (st.tries % 8 === 0) { playedFor = id; st.played++; } // (four seconds of asking, then left to him)
    }
    // (YouTube starts a video it starts by itself without its sound, «Tap to unmute»: its sound back, never during an
    // ad, which yt_noads.js keeps muted)
    if (!isAd && v.muted && !v.paused) { var mp = player(); try { if (mp && mp.unMute) mp.unMute(); } catch (e) {} v.muted = false; st.unmuted = (st.unmuted || 0) + 1; }
    // (YouTube's own window over the video, «Get the best experience» and the like: closed, it stops the video)
    [].forEach.call(document.querySelectorAll('[role="dialog"], ytm-bottom-sheet-renderer, bottom-sheet-container, tp-yt-paper-dialog'), function (d) {
      var r = d.getBoundingClientRect(); if (r.width < 5 || r.height < 5) return;
      st.dialog = (d.textContent || '').trim().slice(0, 60);
      var b = [].filter.call(d.querySelectorAll('button, [role="button"]'), function (x) { return /not now|no thanks|dismiss|close|cancel|skip|ليس الآن|لا، شكر|إغلاق|إلغاء|تخط/i.test((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')); })[0];
      if (b) { b.click(); st.closed = (st.closed || 0) + 1; }
    });
    // (stopped not by him, after it started: started again, a few times)
    if (playedFor === id && v.paused && !v.ended && !isAd && !userPaused && v.currentSrc && kicks < 6 && Date.now() - kickAt > 2000) {
      kickAt = Date.now(); kicks++; st.kicks = (st.kicks || 0) + 1; play();
    }
    if (v.paused || v.ended) wake();
    if (Date.now() > hideAt && controlsOn()) {
      wat.classList.add('off');
      if (document.activeElement && wat.contains(document.activeElement)) document.activeElement.blur();
    }
  }

  // ---- the remote's arrows: the nearest thing in that direction ----
  var SEL = 'a[href], button, input, textarea, select, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
  function shown(e) {
    var r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight * 4 || r.right < 0 || r.left > innerWidth) return null;
    var cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || e.disabled) return null;
    return r;
  }
  function places() {
    var scope = document;
    if (st.watch && wat) scope = wat.querySelector('.tvw-btns');
    else if (st.home && home) scope = home;
    var out = [], hrefs = {};
    [].forEach.call(scope.querySelectorAll(SEL), function (e) {
      if (!st.home && !st.watch && (e.closest('#wai-tvh, #wai-tvw, #wai-keep, #wai-sheet, #wai-home'))) return;
      var r = shown(e); if (!r) return;
      // (a result has its picture, its name and its channel as links: one stop for each place it leads to)
      var h = e.tagName === 'A' ? e.getAttribute('href') : '';
      if (h && hrefs[h]) { var o = hrefs[h]; if (r.width * r.height > o.r.width * o.r.height) { o.e = e; o.r = r; } return; }
      var it = { e: e, r: r };
      if (h) hrefs[h] = it;
      out.push(it);
    });
    return out;
  }
  function focusOn(e) {
    if (!e) return;
    if (e.tabIndex < 0 && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) e.tabIndex = 0;
    try { e.focus({ preventScroll: true }); } catch (x) { e.focus(); }
    if (st.home) e.scrollIntoView({ block: 'nearest' }); else if (!st.watch) e.scrollIntoView({ block: 'center', inline: 'nearest' });
    st.focus = (e.tagName + ' ' + (e.textContent || e.getAttribute('aria-label') || '')).trim().slice(0, 40);
  }
  function move(dir) {
    var all = places(), ae = document.activeElement, cur = null;
    for (var i = 0; i < all.length; i++) if (all[i].e === ae || all[i].e.contains(ae)) { cur = all[i]; break; }
    if (!cur) {
      // nothing chosen yet: the first thing seen on the screen
      var top = all.filter(function (x) { return x.r.top >= 0 && x.r.bottom <= innerHeight; });
      top.sort(function (a, b) { return a.r.top - b.r.top || b.r.right - a.r.right; });
      if (top[0] || all[0]) focusOn((top[0] || all[0]).e);
      return;
    }
    var c = cur.r, cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2, best = null, bs = Infinity;
    all.forEach(function (x) {
      if (x === cur) return;
      var r = x.r, x2 = (r.left + r.right) / 2, y2 = (r.top + r.bottom) / 2, main, side;
      if (dir === 'down') { if (r.top < c.bottom - 2 && y2 <= cy + 2) return; if (y2 <= cy) return; main = Math.max(0, r.top - c.bottom); side = Math.max(0, Math.max(r.left, c.left) - Math.min(r.right, c.right)) || Math.abs(x2 - cx) / 4; }
      else if (dir === 'up') { if (y2 >= cy) return; main = Math.max(0, c.top - r.bottom); side = Math.max(0, Math.max(r.left, c.left) - Math.min(r.right, c.right)) || Math.abs(x2 - cx) / 4; }
      else if (dir === 'left') { if (x2 >= cx || r.left >= c.left) return; main = Math.max(0, c.left - r.right); side = Math.max(0, Math.max(r.top, c.top) - Math.min(r.bottom, c.bottom)) * 3; }
      else { if (x2 <= cx || r.right <= c.right) return; main = Math.max(0, r.left - c.right); side = Math.max(0, Math.max(r.top, c.top) - Math.min(r.bottom, c.bottom)) * 3; }
      var s = main + side * 2;
      if (s < bs) { bs = s; best = x; }
    });
    if (best) focusOn(best.e);
    else if (!st.home && !st.watch && (dir === 'down' || dir === 'up')) window.scrollBy(0, (dir === 'down' ? 1 : -1) * innerHeight * 0.4); // (more of the page, and more results below)
  }
  var DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  document.addEventListener('keydown', function (e) {
    var dir = DIRS[e.key];
    st.keys++;
    if (st.watch) {
      // the buttons hidden: a key shows them, on «إيقاف»
      if (!controlsOn() || !wat.contains(document.activeElement)) {
        if (dir || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); wake(); focusOn(bPlay); }
        return;
      }
      wake();
      if (dir === 'up' || dir === 'down') { e.preventDefault(); e.stopPropagation(); return; }
    }
    if (!dir) return;
    var ae = document.activeElement;
    // (in the search box the arrows left and right move in its text)
    if (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && (dir === 'left' || dir === 'right') && ae.value) return;
    e.preventDefault(); e.stopPropagation();
    move(dir);
  }, true);

  // ---- asked by the app ----
  // «رجوع»: the video's buttons hidden first; 'done' when the page took it, or the app goes back
  window.__waiTvBack = function () {
    if (st.watch && controlsOn() && wat.contains(document.activeElement)) { wat.classList.add('off'); hideAt = 0; document.activeElement.blur(); return 'done'; }
    return 'no';
  };
  // the remote's own keys for playing: play/stop, forward, back
  window.__waiTvMedia = function (k) {
    if (!st.watch) return;
    if (k === 'pp') toggle(); else if (k === 'play') { userPaused = false; play(); } else if (k === 'pause') pause();
    else if (k === 'ff') seek(10); else if (k === 'rw') seek(-10);
    wake();
  };

  function tick() {
    if (!document.documentElement || !document.body) return;
    css();
    var p = location.pathname, h = p === '/' || p === '', w = p === '/watch';
    st.home = h; st.watch = w;
    var root = document.documentElement;
    root.classList.add('wai-tv');
    root.classList.toggle('wai-tvhome', h);
    root.classList.toggle('wai-tvwatch', w && Date.now() > tapUntil);
    if (h) {
      drawHome();
      if (!home.contains(document.activeElement)) focusOn(home.querySelector('.tvh-go') || input);
    }
    if (w) drawWatch();
  }
  function safe() { try { tick(); } catch (e) { st.err = String(e && e.message || e).slice(0, 120); } } // (in the build's log)
  safe();
  setInterval(safe, 500);
})();
