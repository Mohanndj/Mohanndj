#!/usr/bin/env bash
# Run by GitHub on an emulator (.github/workflows/tv.yml): the TV app «يوتيوب الهادئ» installs and opens, YouTube's page
# has the scripts and not any bridge, the remote's arrows move in it; with small pictures between TVSHOT lines.
# Only the app itself failing (not installed, not started, a bridge in YouTube's page) stops its release: YouTube is
# outside, and may refuse the emulator's address or change its pages.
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
adb install -r "$APK" > /dev/null || { echo "::error::tv: the app did not install"; exit 1; }
adb logcat -c
adb shell am start -W -n app.mohanndj.alwaei.tv/.TvActivity > /dev/null
PID=""
for i in $(seq 1 30); do sleep 2; PID=$(adb shell pidof app.mohanndj.alwaei.tv | tr -d '\r'); [ -n "$PID" ] && break; done
[ -n "$PID" ] || { echo "::error::tv: the app did not start"; adb logcat -d | grep -iE 'AndroidRuntime' | tail -20; exit 1; }
sleep 40
LOG=$(adb logcat -d -s WaiTV:* | grep 'page ' | tail -3)
echo "$LOG"
adb logcat -d | grep -E 'AndroidRuntime' | tail -5
shot TVSHOT
echo "$LOG" | grep -q 'youtube' || warn "YouTube's page was not reached"
echo "$LOG" | grep -q 'bridge\\":\\"undefined' || { echo "::error::tv: a bridge in YouTube's page"; exit 1; }
echo "$LOG" | grep -q 'tv\\":{\\"home\\":true' || warn "the TV's first page is not ours"
# the remote: up to the search box, «موافق», a search typed and sent
for k in DPAD_UP DPAD_CENTER; do adb shell input keyevent $k; sleep 2; done
adb shell input text "quran"; sleep 1; adb shell input keyevent ENTER; sleep 15
shot TVSHOT
adb logcat -c
# the first result opened with the remote, and played
for k in DPAD_DOWN DPAD_DOWN DPAD_CENTER; do adb shell input keyevent $k; sleep 3; done
sleep 30
adb shell input keyevent DPAD_CENTER; sleep 2
# the video, asked of the page (the test build's debugging): as it stands, then after «موافق» on «تشغيل»
PID=$(adb shell pidof app.mohanndj.alwaei.tv | tr -d '\r')
adb forward tcp:9224 "localabstract:webview_devtools_remote_$PID" > /dev/null
WS=$(curl -s -m 5 localhost:9224/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'youtube.com' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
V='(function(){var v=document.querySelector("video");return JSON.stringify({url:location.pathname+location.search,v:v&&{rs:v.readyState,src:!!v.currentSrc,paused:v.paused,t:v.currentTime,muted:v.muted},focus:(document.activeElement||{}).textContent,tv:window.__waiTv&&window.__waiTv.v,taps:window.__waiTv&&window.__waiTv.taps,ov:!!document.querySelector(".ytmVideoPlayerOverlayPlayButton"),dlg:window.__waiTv&&[window.__waiTv.dialog,window.__waiTv.closed,window.__waiTv.kicks,window.__waiTv.unmuted],err:(document.querySelector(".ytp-error,.player-error,ytm-player-error-message-renderer")||{}).textContent})})()'
[ -n "$WS" ] && echo "video before: $(python3 android/ci-cdp.py "$WS" "$V")"
adb shell input keyevent DPAD_CENTER; sleep 15
[ -n "$WS" ] && echo "video after OK: $(python3 android/ci-cdp.py "$WS" "$V")"
shot TVSHOT
# another video (the one the phone app's check plays), opened from the page
if [ -n "$WS" ]; then
  python3 android/ci-cdp.py "$WS" "location.href='/watch?v=dQw4w9WgXcQ', 1" > /dev/null; sleep 30
  echo "video 2: $(python3 android/ci-cdp.py "$WS" "$V")"
  sleep 20
  echo "video 2 later: $(python3 android/ci-cdp.py "$WS" "$V")"
  shot TVSHOT
fi
adb logcat -d -s WaiTV:* | grep 'page ' | grep -o 'tv.*' | tail -2 | cut -c1-600
adb shell input keyevent BACK; sleep 3; adb shell input keyevent BACK; sleep 3
adb shell pidof app.mohanndj.alwaei.tv > /dev/null && echo "after back: still open" || echo "after back: closed"
adb logcat -d | grep -E 'AndroidRuntime' | tail -5
adb logcat -d -s WaiTV:* | grep tapped | tail -3
exit 0
