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
P='(function(){var t={};[].forEach.call(document.querySelectorAll("*"),function(e){var n=e.tagName.toLowerCase();if(n.indexOf("-")>0)t[n]=(t[n]||0)+1});var f=document.activeElement;return JSON.stringify({url:location.href.slice(0,120),title:document.title,lb:window.__waiLb,ad:window.__waiAd,v:(function(){var v=document.querySelector("video");return v&&{t:v.currentTime,p:v.paused,m:v.muted,rs:v.readyState}})(),focus:f&&(f.tagName+" "+(f.className||"")+" "+(f.textContent||"").slice(0,60)),text:(document.body&&document.body.innerText||"").replace(/\s+/g," ").slice(0,300),tags:Object.keys(t).sort(function(a,b){return t[b]-t[a]}).slice(0,60).join(" ")})})()'
adb install -r "$APK" > /dev/null || { echo "::error::tv: the app did not install"; exit 1; }
adb logcat -c
adb shell am start -W -n app.mohanndj.alwaei.tv/.TvActivity > /dev/null
sleep 45
adb logcat -d -s WaiTV:* | grep 'page ' | tail -3 | cut -c1-800
shot TVSHOT
connect
[ -n "$WS" ] || warn "no page"
echo "home: $(cdp "$P")"
# the remote: right, down, OK
for k in DPAD_DOWN DPAD_RIGHT; do adb shell input keyevent $k; sleep 2; done
echo "after keys: $(cdp "$P")"
shot TVSHOT
# YouTube's search: its page, the microphone's presence
cdp "location.hash='#/search';1" > /dev/null; sleep 8
echo "search: $(cdp "$P")"
echo "voice btn: $(cdp '(function(){var b=[].filter.call(document.querySelectorAll("*"),function(e){return /voice|mic/i.test((e.className||"")+" "+(e.getAttribute("aria-label")||""))});return b.slice(0,8).map(function(e){return e.tagName+" "+e.className}).join(" | ")})()')"
shot TVSHOT
# a video
cdp "location.hash='#/watch?v=dQw4w9WgXcQ';1" > /dev/null; sleep 30
echo "watch: $(cdp "$P")"
shot TVSHOT
adb shell input keyevent DPAD_DOWN; sleep 3
echo "watch down: $(cdp "$P")"
shot TVSHOT
# near its end: what comes next
cdp '(function(){var v=document.querySelector("video");if(v&&v.duration)v.currentTime=v.duration-8;return 1})()' > /dev/null; sleep 25
echo "after end: $(cdp "$P")"
shot TVSHOT
# back, as the remote's
adb shell input keyevent BACK; sleep 4
echo "back1: $(cdp "$P")"
adb shell input keyevent BACK; sleep 4
echo "back2: $(cdp "$P")"
shot TVSHOT
adb shell input keyevent BACK; sleep 4
adb shell pidof app.mohanndj.alwaei.tv > /dev/null && echo "after back x3: still open" || echo "after back x3: closed"
shot TVSHOT
adb logcat -d | grep -E 'AndroidRuntime' | tail -5
adb logcat -d -s WaiTV:* | grep 'page ' | tail -4 | cut -c1-800
exit 0
