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
    var low = ctx.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 140; low.Q.value = 0.7;
    var high = ctx.createBiquadFilter(); high.type = 'lowpass'; high.frequency.value = 4800; high.Q.value = 0.7;
    var clear = ctx.createBiquadFilter(); clear.type = 'peaking'; clear.frequency.value = 2200; clear.gain.value = 4; clear.Q.value = 1;
    var loud = ctx.createGain(); loud.gain.value = 1.6; // (what was taken out made it quieter)
    mid.connect(low); low.connect(high); high.connect(clear); clear.connect(loud);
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
