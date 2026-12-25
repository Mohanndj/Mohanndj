// The TV app (2026-12-25), the owner: «أريده كاليوتيوب العادي تمامًا إلا مقاطع ذات الصلة», and «أ: نعم، هذا ما أريد» on
// «يوتيوب التلفزيون العادي نفسه بلا إعلانات وبلا مقاطع ذات صلة». Run in YouTube's own TV page (youtube.com/tv) after
// yt_noads.js: the videos YouTube would show with a video (under it, and next after it) taken out of its data, and the
// voice search of its own microphone done by the TV (the app's «wai-voice», its words back by __waiVoice).
(function () {
  if (window.__waiLb) return;
  var st = window.__waiLb = { cut: 0, seen: {}, voice: 0 };
  // a video's own page data: the related ones are its «next» lists, and the video to play after it
  var DROP = ['autoplay', 'autoplayVideo', 'autoplayEndpoint', 'nextVideo', 'endscreen', 'pivotVideoListRenderer'];
  function note(o) { try { Object.keys(o).slice(0, 12).forEach(function (k) { st.seen[k] = (st.seen[k] || 0) + 1; }); } catch (e) {} }
  function walk(o, d) {
    if (!o || typeof o !== 'object' || d > 14) return;
    for (var i = 0; i < DROP.length; i++) if (Object.prototype.hasOwnProperty.call(o, DROP[i])) { delete o[DROP[i]]; st.cut++; }
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && o[k] && typeof o[k] === 'object') walk(o[k], d + 1);
  }
  function prune(r) {
    if (!r || typeof r !== 'object') return r;
    if (r.contents || r.playerOverlays || r.onResponseReceivedActions) note(r);
    if (r.contents && (r.contents.singleColumnWatchNextResults || r.contents.twoColumnWatchNextResults || r.currentVideoEndpoint)) {
      st.next = (st.next || 0) + 1; walk(r, 0);
      // (the TV page's lists of related videos, under the video when the remote goes down)
      var w = r.contents.singleColumnWatchNextResults;
      if (w && w.pivot) { delete w.pivot; st.cut++; st.pivot = (st.pivot || 0) + 1; }
      if (w) st.wkeys = Object.keys(w).join(',');
    }
    if (r.playerOverlays) walk(r.playerOverlays, 0);
    return r;
  }
  var parse = JSON.parse;
  JSON.parse = function () { var r = parse.apply(this, arguments); try { prune(r); } catch (e) {} return r; };
  if (window.Response && Response.prototype.json) {
    var rj = Response.prototype.json;
    Response.prototype.json = function () { return rj.apply(this, arguments).then(function (r) { try { prune(r); } catch (e) {} return r; }); };
  }
  // (their empty places under the video, too)
  function css() {
    if (document.getElementById('wai-lb') || !(document.head || document.documentElement)) return;
    var c = document.createElement('style'); c.id = 'wai-lb';
    c.textContent = 'ytlr-watch-page ytlr-pivot,ytlr-watch-default ytlr-pivot{display:none!important}';
    (document.head || document.documentElement).appendChild(c);
  }
  css(); setInterval(css, 2000);
  // YouTube's microphone: the TV listens (no web speech in a web view)
  function Rec() { this.lang = 'ar-SA'; this.continuous = false; this.interimResults = false; st.voice++; }
  Rec.prototype.start = function () { window.__waiRec = this; console.log('wai-voice'); if (this.onstart) try { this.onstart({}); } catch (e) {} if (this.onaudiostart) try { this.onaudiostart({}); } catch (e) {} };
  Rec.prototype.stop = Rec.prototype.abort = function () {};
  Rec.prototype.addEventListener = function (t, f) { this['on' + t] = f; };
  Rec.prototype.removeEventListener = function () {};
  window.SpeechRecognition = window.webkitSpeechRecognition = Rec;
  window.__waiVoice = function (text) {
    var r = window.__waiRec; window.__waiRec = null;
    if (!r) return 'none';
    if (text) {
      var alt = { transcript: text, confidence: 0.9 }, res = [alt]; res.isFinal = true; res.item = function () { return alt; };
      var list = [res]; list.item = function () { return res; };
      try { if (r.onresult) r.onresult({ results: list, resultIndex: 0 }); } catch (e) {}
    } else try { if (r.onnomatch) r.onnomatch({}); } catch (e) {}
    try { if (r.onend) r.onend({}); } catch (e) {}
    return 'done';
  };
})();
