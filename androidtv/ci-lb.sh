#!/usr/bin/env bash
# Trying YouTube's own TV page in the TV app on GitHub's emulator (androidtv/, since 2026-12-25): what it shows, the page's
# parts, the remote in it, a video, the related ones; small pictures between TVSHOT lines. Never stops a release: YouTube
# is outside, and may refuse the emulator's address or change its pages.
set -u
APK="$1"
warn() { echo "::warning::tv: $*"; adb logcat -d | grep -iE 'WaiTV|AndroidRuntime' | tail -20; exit 0; }
shot() { adb exec-out screencap -p > s.png; python3 - "$1" <<'PY'
import base64, io, sys
from PIL import Image
im = Image.open("s.png").convert("RGB"); im.thumbnail((640, 640))
b = io.BytesIO(); im.save(b, "JPEG", quality=60)
print(sys.argv[1] + " " + base64.b64encode(b.getvalue()).decode())
PY
}
cdp() { python3 android/ci-cdp.py "$WS" "$1" 2>&1 | cut -c1-1500; }
connect() {
  PID=$(adb shell pidof app.mohanndj.alwaei.tv | tr -d '\r')
  adb forward --remove-all; adb forward tcp:9224 "localabstract:webview_devtools_remote_$PID" > /dev/null
  WS=$(curl -s -m 5 localhost:9224/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'youtube' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
  echo "ws: ${WS:+yes}"
}
guest() { cdp '(function(){var b=[].filter.call(document.querySelectorAll("yt-button-container,ytlr-button,button"),function(e){return /Watch as guest|More options/.test(e.textContent)&&e.offsetWidth});var g=b.filter(function(e){return /guest/.test(e.textContent)})[0]||null;if(g){g.click();return "guest"}return "none "+b.length})()'; }
P='(function(){var t={};[].forEach.call(document.querySelectorAll("*"),function(e){var n=e.tagName.toLowerCase();if(n.indexOf("-")>0)t[n]=(t[n]||0)+1});var f=document.activeElement;return JSON.stringify({url:location.href.slice(0,120),title:document.title,lb:window.__waiLb,ad:window.__waiAd,v:(function(){var v=document.querySelector("video");return v&&{t:v.currentTime,p:v.paused,m:v.muted,rs:v.readyState}})(),focus:f&&(f.tagName+" "+(f.className||"")+" "+(f.textContent||"").slice(0,60)),text:(document.body&&document.body.innerText||"").replace(/\s+/g," ").slice(0,300),tags:Object.keys(t).sort(function(a,b){return t[b]-t[a]}).slice(0,60).join(" ")})})()'
adb install -r "$APK" > /dev/null || { echo "::error::tv: the app did not install"; exit 1; }
adb logcat -c
# (a TV just started may have no network yet: the app is opened once YouTube answers, and once more if its page did not come)
for i in $(seq 1 30); do adb shell ping -c 1 -W 2 www.youtube.com > /dev/null 2>&1 && break; sleep 2; done
for try in 1 2; do
  adb shell am start -W -n app.mohanndj.alwaei.tv/.TvActivity > /dev/null
  sleep 45
  adb logcat -d -s WaiTV:* | grep 'page ' | tail -3 | cut -c1-800
  shot TVSHOT
  connect
  [ -n "$WS" ] && break
  echo "no page at try $try"; adb shell am force-stop app.mohanndj.alwaei.tv; sleep 5
done
[ -n "$WS" ] || warn "no page"
adb logcat -d -s WaiTV:* | grep 'page ' | tail -1 | grep -q 'bridge\\":\\"undefined' || { echo "::error::tv: a bridge in YouTube's page"; exit 1; }
echo "home: $(cdp "$P")"
F='(function(){var f=document.activeElement;return (f&&f.textContent||"").replace(/\s+/g," ").slice(0,40)})()'
T='(document.body.innerText||"").replace(/\s+/g," ").slice(0,200)'
# press the remote until the focus is on the words, then «OK»
press_to() { for k in "" DPAD_DOWN DPAD_DOWN DPAD_DOWN DPAD_RIGHT DPAD_UP DPAD_UP DPAD_LEFT DPAD_DOWN; do
    [ -n "$k" ] && { adb shell input keyevent $k; sleep 1.5; }
    cdp "$F" | grep -q "$1" && { adb shell input keyevent DPAD_CENTER; sleep 6; echo "pressed $1: $(cdp "$T")"; return 0; }
  done; echo "no $1: $(cdp "$F") / $(cdp "$T")"; return 1; }
# YouTube's «who is watching»: the guest's round, right of «add account»
chooser() { local t; t=$(cdp "$T"); echo "chooser: $t" | cut -c1-80
  case "$t" in *"Watch as guest"*) press_to guest ;; *Guest*) adb shell input keyevent DPAD_RIGHT; sleep 1.5; adb shell input keyevent DPAD_CENTER; sleep 6 ;; esac; }
press_to "More options"
shot TVSHOT
press_to "guest" || { adb shell input keyevent DPAD_CENTER; sleep 6; echo "ok: $(cdp "$T")"; press_to "guest"; }
sleep 10
echo "home2: $(cdp "$P")"
shot TVSHOT
# YouTube's search, with the remote: its page and its microphone
press_to "Search"
echo "search: $(cdp "$P")"
echo "mic: $(cdp '(function(){return [].map.call(document.querySelectorAll("*"),function(e){return e.tagName.toLowerCase()}).filter(function(n){return /search|voice|mic|keyboard/.test(n)}).filter(function(n,i,a){return a.indexOf(n)==i}).join(" ")})()')"
shot TVSHOT
# the search a voice gives (the app opens it so)
cdp "location.href='https://www.youtube.com/tv#/search?q=quran';1" > /dev/null; sleep 12
echo "search q: $(cdp "$T")"
shot TVSHOT
# a video
cdp "location.hash='#/watch?v=dQw4w9WgXcQ';1" > /dev/null; sleep 10; chooser; sleep 25
echo "watch: $(cdp "$P")"
# the speech kept and the music lowered (yt_music.js): which way it runs here, and how much of the time it takes
echo "music: $(cdp 'JSON.stringify(window.__waiMusicSt)')"
# the sound's own thread in YouTube's page: does it take a script made in the page, one written as an address, the app's
# own copy (/wai-speech.js); what the page's rules said of each, and the rules themselves
W=$(cat <<'JS'
(function(){var out={ua:(navigator.userAgent.match(/Chrome\/[0-9.]+/)||[""])[0],v:[]};
addEventListener("securitypolicyviolation",function(e){out.v.push(e.violatedDirective+" "+String(e.blockedURI).slice(0,40)+" "+e.disposition)});
var c=new AudioContext();
function code(n){return 'registerProcessor("'+n+'",class extends AudioWorkletProcessor{process(){return false}})'}
function t(n,u){return c.audioWorklet.addModule(u).then(function(){out[n]="ok"},function(e){out[n]=String(e).slice(0,80)})}
return t("made",URL.createObjectURL(new Blob([code("wai-a")],{type:"application/javascript"})))
.then(function(){return t("data","data:application/javascript,"+encodeURIComponent(code("wai-b")))})
.then(function(){return t("own",location.origin+"/wai-speech.js")})
.then(function(){return fetch(location.pathname).then(function(r){out.csp=(r.headers.get("content-security-policy")||"").slice(0,500);out.ro=(r.headers.get("content-security-policy-report-only")||"").slice(0,200)},function(e){out.csp="fetch "+e})})
.then(function(){c.close();return JSON.stringify(out)})})()
JS
)
echo "thread: $(cdp "$W")"
shot TVSHOT
for k in DPAD_DOWN DPAD_DOWN; do adb shell input keyevent $k; sleep 3; done
echo "watch down: $(cdp "$P")"
echo "pivot: $(cdp '(function(){return [].map.call(document.querySelectorAll("ytlr-pivot,ytlr-shelf-renderer,ytlr-horizontal-list-renderer,[class*=pivot],[class*=endscreen],[class*=autoplay],[class*=upnext]"),function(e){var r=e.getBoundingClientRect();return e.tagName+"."+(e.className||"").slice(0,30)+" "+Math.round(r.width)+"x"+Math.round(r.height)+" "+(e.textContent||"").replace(/\s+/g," ").slice(0,80)}).slice(0,12).join(" | ")})()')"
shot TVSHOT
cdp '(function(){var v=document.querySelector("video");if(v&&v.duration)v.currentTime=v.duration-6;return 1})()' > /dev/null; sleep 20
echo "after end: $(cdp "$P")"
shot TVSHOT
sleep 15; echo "later: $(cdp "$P")"
shot TVSHOT
cdp "location.hash='#/watch?v=dQw4w9WgXcQ';1" > /dev/null; sleep 12; chooser; sleep 8
echo "watch again: $(cdp 'location.hash')"
echo "music again: $(cdp 'JSON.stringify(window.__waiMusicSt)')"
adb shell input keyevent BACK; sleep 4; echo "back1: $(cdp 'location.hash')"
adb shell input keyevent BACK; sleep 4; echo "back2: $(cdp 'location.hash')"
adb shell input keyevent BACK; sleep 4; echo "back3: $(cdp 'location.hash')"
shot TVSHOT
# on the first page «رجوع» asks: the settings or leave (the window is ours, so read from the screen's parts)
for i in 1 2 3; do adb logcat -d -s WaiTV:* | grep -q 'leave ask' && break; adb shell input keyevent BACK; sleep 4; done
echo "leave ask: $(adb logcat -d -s WaiTV:* | grep -c 'leave ask')"
adb shell uiautomator dump /sdcard/u.xml > /dev/null; adb shell cat /sdcard/u.xml | grep -o 'text="[^"]*"' | grep -v 'text=""' | head -8
shot TVSHOT
adb shell input keyevent DPAD_CENTER; sleep 3
adb shell dumpsys activity activities | grep -m1 -oE 'mResumedActivity[^}]*' ; shot TVSHOT
adb shell input keyevent DPAD_CENTER; sleep 2; shot TVSHOT
adb shell input keyevent BACK; sleep 3
adb shell pidof app.mohanndj.alwaei.tv > /dev/null && echo "after settings: still open" || echo "after settings: closed"
adb logcat -d | grep -E 'AndroidRuntime' | tail -5
adb logcat -d -s WaiTV:* | grep 'page ' | tail -4 | cut -c1-800
adb logcat -d -s WaiTV:* | grep -cE 'music (slow|fail)' | sed 's/^/music slow or fail told: /'
exit 0
