// The TV app: a video's speech kept and the music with it taken down, by a small model that tells speech from all else
// (RNNoise). The owner (2026-12-25): «هل تستطيع أن تزيل الموسيقى من كل مقطع أشغله؟» and «واجعل ذلك خيارا عاما ألغيه من
// الاعدادات»; of the two tone filters that were here before: «ما يفيد بشيء إزالة الموسيقى»; then «أ: جرّب عازل كلام», and
// after hearing a sample of it: «حاول بأبلغ ما لديك، ما في الصوتية تقدم جيد». On unless the app's setting says off
// (window.__waiMusic = false, set by the app before this runs); and the app's setting is off unless he turns it on, since
// on his TV music as loud as the speaker chopped the speech («سيئ، كله تقطيع», then «أ: أبقها مطفأة أصلاً»): the models
// come from the app only once it is on. Two builds of the model come from the app as text, and
// nothing is fetched from outside: the big one (window.__waiRnn, the one whose sample he heard), and a small one (window.__waiRnnS,
// two and a half times lighter, harder on the music and on the speech too) for a TV that cannot keep up with the big.
// Measured here on speech mixed with music, not on a TV: between the sentences the music falls by 25 dB and more; under
// the speech itself part of it stays. It lowers music, it does not delete every note.
(function () {
  // What the model asks of the one who runs it: more memory, and copying inside it (the builds of @jitsi/rnnoise-wasm).
  // host() and core() take nothing from outside themselves: their text is also what the sound's own thread is given.
  function host() {
    var h = { mem: null };
    h.imp = { a: {
      a: function (size) { try { h.mem.grow(((size >>> 0) - h.mem.buffer.byteLength + 65535) >>> 16); return 1; } catch (e) { return 0; } },
      b: function (d, s, n) { new Uint8Array(h.mem.buffer).copyWithin(d, s, s + n); }
    } };
    h.start = function (inst) { var x = inst.exports; h.mem = x.c; x.d(); return x; };
    return h;
  }

  // The work on the sound: one channel at 48000 samples a second, 480 of them (10 ms) at a time; what comes out is
  // 30 ms behind what went in (10 gathered, 20 the big model's own; the small model's own is 10). The two builds name
  // their parts differently. Gives run(left, right, outLeft, outRight, n), for any n.
  function core(x, say, small) {
    var F = 480, PUSH = small ? 1 : 2.5, m = small ? x.f(0) : x.h(0), pi = (small ? x.g : x.e)(F * 4), po = (small ? x.g : x.e)(F * 4);
    var heap = new Float32Array(x.c.buffer);
    var inb = new Float32Array(F), fill = 0, ring = new Float32Array(F * 2), rd = 0, wr = F;
    var e1 = 0, e2 = 0, g = 1, busy = 0, ran = 0, hot = 0;
    function frame() {
      var i, v, ex = 0, ey = 0, a = pi >> 2, b = po >> 2;
      for (i = 0; i < F; i++) ex += inb[i] * inb[i];
      if (!ex) { // (no sound at all, a video stopped or none: the model is not asked)
        for (i = 0; i < F; i++) { ring[wr] = 0; wr = (wr + 1) % ring.length; }
        e2 = e1; e1 = 0;
        return;
      }
      var t0 = Date.now();
      if (heap.buffer !== x.c.buffer) heap = new Float32Array(x.c.buffer); // (the memory may have been moved when it grew)
      for (i = 0; i < F; i++) heap[a + i] = inb[i] * 32768; // (the model counts as 16-bit sound does)
      x.j(m, po, pi);
      if (heap.buffer !== x.c.buffer) heap = new Float32Array(x.c.buffer);
      for (i = 0; i < F; i++) { v = heap[b + i] / 32768; ey += v * v; }
      if (!(ey < 1e9)) throw new Error('the model gave no number'); // (caught by the one who runs this: the sound as it is)
      // The big model's own answer pushed further: where it kept little of what it heard (music alone), less still is
      // let through; where it kept nearly all (speech), nearly nothing changes. Its answer is for the sound two pieces
      // back. (The small model is hard enough as it is: PUSH 1 leaves its answer alone.)
      var t = Math.pow(Math.min(1, ey / ((small ? e1 : e2) + 1e-9)), (PUSH - 1) / 2), g2 = g + (t - g) * (t > g ? 1 : 0.35), d = (g2 - g) / F;
      for (i = 0; i < F; i++) { ring[wr] = heap[b + i] / 32768 * (g + d * i); wr = (wr + 1) % ring.length; }
      g = g2; e2 = e1; e1 = ex;
      // how much of the time the model takes (1 = all of it): told every two seconds of sound, and when the TV cannot keep up
      busy += Date.now() - t0;
      if (++ran < 200) return;
      var load = busy / (ran * 10);
      busy = ran = 0; hot = load > 0.6 ? hot + 1 : 0;
      say(hot >= 3 ? { load: load, slow: 1 } : { load: load });
    }
    return function (L, R, oL, oR, n) {
      for (var i = 0, v; i < n; i++) {
        inb[fill++] = L ? (R ? (L[i] + R[i]) * 0.5 : L[i]) : 0; // (what is the same in both sides: speech is in the middle)
        if (fill === F) { fill = 0; frame(); }
        v = ring[rd]; rd = (rd + 1) % ring.length;
        oL[i] = v; if (oR) oR[i] = v;
      }
    };
  }

  // The same work in the sound's own thread, away from the page's (a page busy drawing does not make the sound stutter
  // there). A piece that breaks passes as it came, and so does all after it, until the page takes the model off.
  function thread() {
    registerProcessor('wai-speech', class extends AudioWorkletProcessor {
      constructor(o) {
        super();
        var t = this, p = t.port, q = o.processorOptions, h;
        p.onmessage = function () { t.run = null; t.dead = 1; };
        try {
          h = host();
          t.run = core(h.start(new WebAssembly.Instance(new WebAssembly.Module(q.model), h.imp)), function (m) { p.postMessage(m); }, q.small);
          p.postMessage({ ok: 1 });
        } catch (e) { p.postMessage({ err: String(e) }); }
      }
      process(i, o) {
        var a = i[0], b = o[0], k;
        if (this.run) try { this.run(a[0], a[1], b[0], b[1], b[0].length); return true; } catch (e) { this.run = null; this.port.postMessage({ broke: String(e) }); }
        for (k = 0; k < b.length; k++) if (a[k] || a[0]) b[k].set(a[k] || a[0]);
        return !this.dead;
      }
    });
  }
  // This file is also what the app gives that thread (TvActivity answers /wai-speech.js of the page's own address with
  // it; YouTube's page refuses a script made in the page): there, only the part above runs.
  if (typeof registerProcessor === 'function' && typeof AudioWorkletProcessor === 'function') { thread(); return; }

  if (window.__waiMusicSt) { window.__waiMusicSt.apply(); return; }
  var st = window.__waiMusicSt = { on: false, el: 0, err: '', mode: '', size: '', why: '', own: '', load: -1, slow: false, rate: 0 };
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx, src, el, chain, mod, trying = false, failed = false, small = false;
  var srcs = window.WeakMap ? new WeakMap() : null; // (a video's sound can be taken only once: kept, for a video that comes back)
  var code = 'var host=' + host + ',core=' + core + ';(' + thread + ')()';

  function note(e) { st.err = String(e && e.message || e).slice(0, 120); }
  // the model cannot run here: the sound as it is from here on (the app tells the viewer once)
  function fail(e) { failed = true; note(e); console.log('wai-fail'); }
  // the model taken off the sound, and its thread told to end
  function drop() {
    var old = chain;
    chain = null;
    if (!old) return;
    try { old.inp.disconnect(); } catch (e) {}
    try { old.out.disconnect(); } catch (e) {}
    old.stop();
  }
  function model() {
    var s = small ? window.__waiRnnS : window.__waiRnn, b, u, i;
    if (!s) return null;
    b = atob(s); u = new Uint8Array(b.length);
    for (i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  // The model hears 48000 samples a second; the speakers are fed in bigger pieces, so that a slow TV does not stutter.
  function context() {
    try { return new AC({ sampleRate: 48000, latencyHint: 'playback' }); } catch (e) { return new AC(); }
  }

  // The model put on this video's sound. Until it is ready, and if it cannot be made, the sound passes as it is.
  function isolate(s) {
    var u = model();
    if (!u) { st.err = 'no model'; return; } // (asked again by the clock below)
    if (ctx.sampleRate < 44100 || ctx.sampleRate > 48000) { fail('rate ' + ctx.sampleRate); return; }
    trying = true;
    var me = {}, tiny = small;
    function heard(m) {
      if (!chain || chain.me !== me) return;
      if (m.broke) { drop(); fail(m.broke); route(); return; } // (the model broke while running)
      if (m.load != null) st.load = Math.round(m.load * 100);
      if (!m.slow) return;
      // The TV cannot keep up with the model: the small one in place of the big; and if not even that, the sound as it
      // is from here on (the app tells the viewer once).
      drop();
      if (!small && window.__waiRnnS) small = true; else { st.slow = true; console.log('wai-slow'); }
      st.apply();
    }
    function done(node, mode, stop) {
      trying = false;
      if (s !== src) { stop(); return; }
      // below the voice: what is left of the bass and the drum goes (two steps at 120, each flat above it: for this
      // kind of filter the browser's Q is in dB, and -3 is the flat one)
      var h1 = ctx.createBiquadFilter(), h2 = ctx.createBiquadFilter();
      h1.type = h2.type = 'highpass'; h1.frequency.value = h2.frequency.value = 120; h1.Q.value = h2.Q.value = -3;
      node.connect(h1); h1.connect(h2);
      chain = { inp: node, out: h2, me: me, stop: stop }; st.mode = mode; st.size = tiny ? 'small' : 'big'; st.err = '';
      route();
    }
    // the sound's own thread refused (an old browser, or the page's rules): the same work in the page, in bigger pieces
    function inPage(why) {
      st.why = String(why && why.message || why).slice(0, 120);
      var h = host();
      WebAssembly.instantiate(u, h.imp).then(function (r) {
        var node = ctx.createScriptProcessor(2048, 2, 2), run = core(h.start(r.instance), heard, tiny);
        node.onaudioprocess = function (e) {
          var a = e.inputBuffer, b = e.outputBuffer, k;
          try {
            run(a.getChannelData(0), a.numberOfChannels > 1 ? a.getChannelData(1) : null, b.getChannelData(0), b.numberOfChannels > 1 ? b.getChannelData(1) : null, b.length);
          } catch (x) { // (the model broke: this piece as it came)
            for (k = 0; k < b.numberOfChannels; k++) b.getChannelData(k).set(a.getChannelData(Math.min(k, a.numberOfChannels - 1)));
            heard({ broke: x });
          }
        };
        done(node, 'page', function () { node.onaudioprocess = null; });
      }).catch(function (e) { trying = false; fail(e); });
    }
    if (!ctx.audioWorklet || !window.AudioWorkletNode) { inPage('no worklet'); return; }
    try {
      // the thread's script, asked for once a page: this same file from the page's own address, where the app answers
      // with it; and where nobody answers (st.own says how), one made here, which YouTube's page refuses
      mod = mod || ctx.audioWorklet.addModule(location.origin + '/wai-speech.js').catch(function (e) {
        st.own = String(e && e.message || e).slice(0, 80);
        return ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
      });
      mod.then(function () {
        var node = new AudioWorkletNode(ctx, 'wai-speech', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
          channelCount: 2, channelCountMode: 'explicit', processorOptions: { model: u, small: tiny } });
        var at = 0; // (0 waiting for its word, 1 running, 2 given up for the page's way)
        function stop() { node.port.postMessage(0); }
        function giveUp(why) { if (at) return; at = 2; stop(); inPage(why); }
        node.port.onmessage = function (e) {
          var m = e.data;
          if (m.ok) { if (!at) { at = 1; done(node, 'thread', stop); } } else if (m.err) giveUp(m.err); else heard(m);
        };
        node.onprocessorerror = function () { if (at === 1) heard({ broke: 'the sound thread stopped' }); else giveUp('the sound thread stopped'); };
      }).catch(inPage);
    } catch (e) { inPage(e); }
  }

  function route() {
    if (!src) return;
    try { src.disconnect(); if (chain) chain.out.disconnect(); } catch (e) {}
    var on = !!chain && window.__waiMusic !== false && !st.slow;
    if (on) { src.connect(chain.inp); chain.out.connect(ctx.destination); } else src.connect(ctx.destination);
    st.on = on;
    if (ctx.state === 'suspended') ctx.resume();
  }
  function wanted() { return !chain && !trying && !failed && !st.slow && window.__waiMusic !== false; }
  st.apply = function () {
    try {
      var v = document.querySelector('video');
      if (!v) return;
      if (v !== el) {
        if (window.__waiMusic === false && !el) return; // (off, and never touched: the video as it is)
        ctx = ctx || context();
        var s = srcs && srcs.get(v);
        if (!s) { s = ctx.createMediaElementSource(v); if (srcs) srcs.set(v, s); }
        // another video in the page: the model off the one before it, whose sound, if it still plays, passes as it is
        drop();
        if (src) try { src.disconnect(); src.connect(ctx.destination); } catch (e) {}
        src = s; el = v; st.el++; st.rate = ctx.sampleRate;
      }
      route();
      if (wanted()) isolate(src);
    } catch (e) { note(e); }
  };
  setInterval(function () {
    var v = document.querySelector('video');
    if (v && (v !== el || (ctx && ctx.state === 'suspended' && !v.paused) || wanted())) st.apply();
  }, 1000);
  st.apply();
})();
