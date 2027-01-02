#!/usr/bin/env bash
# Run by GitHub on the emulator after ci-alarm.sh (the same helpers as there).
set -u
why() {
  echo "--- the screen's activity"; adb shell dumpsys activity activities | grep -iE 'mResumedActivity|topResumedActivity' | head -3
  echo "--- the app's stops"; adb logcat -d -b crash | tail -40
  echo "--- the phone's log about it"; adb logcat -d | grep -iE 'WaiClaude|Firebase|alwaei|AndroidRuntime|WaiApp|NotificationService|FullScreen' | tail -60
}
fail() { echo "::error::claude: $*"; why; exit 1; }
look() {
  adb shell uiautomator dump /sdcard/a.xml > /dev/null 2>&1
  adb pull /sdcard/a.xml "$1.xml" > /dev/null 2>&1 || : > "$1.xml"
  adb exec-out screencap -p > "$1.png"
  python3 - "$1" <<'PY'
import sys, re, base64, io
from PIL import Image
n = sys.argv[1]
x = open(n + ".xml", encoding="utf-8").read()
print(n + " text: " + " ¦ ".join(t for t in re.findall(r'(?:text|content-desc)="([^"]+)"', x) if t.strip()))
im = Image.open(n + ".png").convert("RGB")
im.thumbnail((360, 720))
b = io.BytesIO(); im.save(b, "JPEG", quality=60)
print("CLAUDESHOT " + n + " " + base64.b64encode(b.getvalue()).decode())
PY
}
top() { adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | head -1; }
# the test build (its page can be reached, and it takes a message as from Claude)
adb uninstall app.mohanndj.alwaei > /dev/null 2>&1 || true
adb install -r app-debug.apk || fail "the test build did not install"
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard > /dev/null 2>&1 || true
adb logcat -c
# the app opened and its page reached (tried three times, as in ci-widget.sh)
attach() {
  adb shell am start -W -n app.mohanndj.alwaei/.MainActivity > /dev/null
  PID=""
  for i in $(seq 1 30); do
    sleep 2
    PID=$(adb shell pidof app.mohanndj.alwaei | tr -d '\r')
    [ -n "$PID" ] && break
  done
  echo "app pid: $PID"
  [ -n "$PID" ] || return 1
  sleep 8
  adb forward tcp:9223 "localabstract:webview_devtools_remote_$PID" > /dev/null || return 1
  WS=""
  for i in $(seq 1 10); do
    WS=$(curl -s -m 5 localhost:9223/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'mohanndj' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
    [ -n "$WS" ] && return 0
    sleep 3
  done
  return 1
}
WS=""
for t in 1 2 3; do
  attach && break
  echo "::warning::the app or its page was not reached (try $t): started again"
  adb forward --remove tcp:9223 > /dev/null 2>&1
  sleep 5
done
[ -n "$WS" ] || fail "the page's debugging is not open"
page() { python3 android/ci-cdp.py "$WS" "$1"; }
adb shell pm grant app.mohanndj.alwaei android.permission.POST_NOTIFICATIONS
adb shell appops set app.mohanndj.alwaei SYSTEM_ALERT_WINDOW allow
page "(() => { localStorage.setItem('mahami-claude', 'ciTestCode_1234567890'); WaiNative.claudeCode('ciTestCode_1234567890'); return 1; })()" > /dev/null
tapOn() { python3 -c "
import re,sys
x=open(sys.argv[1]+'.xml',encoding='utf-8').read()
m=re.search(r'text=\"[^\"]*'+re.escape(sys.argv[2])+r'\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"', x)
print('' if not m else '%d %d' % ((int(m.group(1))+int(m.group(3)))//2, (int(m.group(2))+int(m.group(4)))//2))" "$1" "$2"; }
# a reminder shaped as the plan batches: times half an hour apart, each in its own message, with a plan list
send() { page "(() => { const m1 = Math.ceil((Date.now() + 40000) / 60000) * 60000, d = iso(new Date(m1)), hm = (x) => { const t = new Date(x); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  const ts = [m1, m1 + 1800000], id = '$1';
  const r = { id, text: 'باقٍ عليك اليوم: العواصم', due: d, time: hm(ts[0]), times: ts.map(hm), by: 'claude', plan: { day: d, items: [{ id: 'px1', t: 'اقرأ من العواصم', say: '' }, { id: 'px2', t: 'المشي', say: '' }], head: '', tail: '', all: '' } };
  for (const at of ts) WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify([{ key: 'rem:' + id + '@' + hm(at).replace(':', '') + '|' + d + '|0', id: 'rem:' + id + '@' + hm(at).replace(':', ''), at, title: 'منبه', body: r.text, cc: true }]) }));
  return Math.round((m1 - Date.now()) / 1000); })()"; }
watchit() { # $1 name, $2 seconds
  local n=0 seen=0
  while [ $n -lt $2 ]; do sleep 10; n=$((n+10)); T=$(top); if echo "$T" | grep -q AlarmActivity; then echo "SNOOZE-BUG $1: the window is back $n s after «غفوة»"; seen=1; look "$1back$n"; break; fi; done
  echo "$1: page snoozed: $(page "JSON.stringify(S.snoozed)") fired: $(page "JSON.stringify(Object.keys(S.fired).filter(k=>k.startsWith('rem:')))")"
  echo "$1: phone alarms: $(adb shell dumpsys alarm | grep -A2 'app.mohanndj.alwaei' | grep -oE 'wai://[^ ]+' | sort | uniq | head -20)"
  echo "--- $1 log:"; adb logcat -d | grep -E 'AlarmActivity|WaiVoice|WaiClaude|START u0' | tail -30
  adb logcat -c
  return $seen
}
snooze1() { # $1 name, $2 home|front
  S1=$(send "$1"); echo "$1 rings in $S1 s ($2)"
  [ "$2" = home ] && adb shell input keyevent KEYCODE_HOME
  sleep $(( S1 + 8 ))
  top | grep -q AlarmActivity || { look "${1}x"; echo "::warning::$1 did not ring"; return; }
  look "$1"
  B=$(tapOn "$1" 'غفوة'); [ -n "$B" ] || { echo "no غفوة"; return; }
  adb logcat -c
  adb shell input tap $B
  sleep 2
  top | grep -q AlarmActivity && echo "$1: window still there 2 s after «غفوة»"
  watchit "$1" 200
}
snooze1 sa home
snooze1 sb front
echo "snooze check done"
