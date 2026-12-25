// The TV app (2026-12-25), the owner: «هل تستطيع أن تزيل الموسيقى من كل مقطع أشغله؟», «أ: نعم، جرّبه بعد الحالي» on
// «مرشّحاً بسيطاً يخفّف الموسيقى ويُبقي الكلام», and «واجعل ذلك خيارا عاما ألغيه من الاعدادات». A simple filter on the
// video's sound: its middle kept (the voice is in the middle; music spread to the two sides goes), and only the band of
// speech; on unless the app's setting says off (window.__waiMusic = false, set by the app before this runs).
(function () {
  if (window.__waiMusicSt) { window.__waiMusicSt.apply(); return; }
  var st = window.__waiMusicSt = { on: false, el: 0, err: '' };
  var ctx, src, chain, el;
  function build(v) {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    src = ctx.createMediaElementSource(v);
    var split = ctx.createChannelSplitter(2), mid = ctx.createGain();
    mid.gain.value = 0.5; // (left + right) / 2: what is the same in both sides
    split.connect(mid, 0); split.connect(mid, 1);
    // Stronger (his choice «ب: جرّب مرشّحاً أقوى»): only the band of a phone call, 300 to 3400, with two steps on each
    // side so what is outside falls fast; then the speech made clearer and even, and louder for what was taken out.
    var last = mid;
    function filt(type, f, q, g) {
      var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (g) b.gain.value = g;
      last.connect(b); last = b;
    }
    filt('highpass', 300, 0.707); filt('highpass', 300, 0.707);
    filt('lowpass', 3400, 0.707); filt('lowpass', 3400, 0.707);
    filt('peaking', 1800, 1, 3);
    var even = ctx.createDynamicsCompressor();
    even.threshold.value = -30; even.knee.value = 10; even.ratio.value = 4; even.attack.value = 0.005; even.release.value = 0.2;
    last.connect(even);
    var loud = ctx.createGain(); loud.gain.value = 2.2;
    even.connect(loud);
    chain = { split: split, out: loud };
    el = v; st.el++;
  }
  function route() {
    try { src.disconnect(); chain.out.disconnect(); } catch (e) {}
    if (window.__waiMusic !== false) { src.connect(chain.split); chain.out.connect(ctx.destination); st.on = true; }
    else { src.connect(ctx.destination); st.on = false; }
    if (ctx.state === 'suspended') ctx.resume();
  }
  st.apply = function () {
    try {
      var v = document.querySelector('video');
      if (!v) return;
      if (v !== el) {
        if (window.__waiMusic === false && !el) return; // (off, and never touched: the video as it is)
        build(v);
      }
      route();
    } catch (e) { st.err = String(e).slice(0, 80); }
  };
  setInterval(function () {
    var v = document.querySelector('video');
    if (v && (v !== el || (ctx && ctx.state === 'suspended' && !v.paused))) st.apply();
  }, 1000);
  st.apply();
})();
