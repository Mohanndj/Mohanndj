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
# a reminder shaped as the plan batches (each time in its own message, a plan list), its times $2 s apart
send() { page "(() => { const m1 = Math.ceil((Date.now() + 40000) / 60000) * 60000, d = iso(new Date(m1)), hm = (x) => { const t = new Date(x); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  const ts = [m1, m1 + $2 * 1000, m1 + 2 * $2 * 1000], id = '$1';
  const r = { id, text: 'باقٍ عليك اليوم: العواصم', due: d, time: hm(ts[0]), times: ts.map(hm), by: 'claude' };
  for (const at of ts) WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify([{ key: 'rem:' + id + '@' + hm(at).replace(':', '') + '|' + d + '|0', id: 'rem:' + id + '@' + hm(at).replace(':', ''), at, title: 'منبه | ' + hm(at), body: r.text, cc: true }]) }));
  return Math.round((m1 - Date.now()) / 1000); })()"; }
wins() { adb shell dumpsys activity activities | grep -c 'AlarmActivity' ; }
nots() { adb shell cmd notification list 2>/dev/null | grep -c 'alwaei|.*rem:' ; }
FAILS=0
bad() { echo "::warning::SNOOZE-BUG $*"; FAILS=$((FAILS+1)); }
waitWin() { local n=0; while [ $n -lt $1 ]; do sleep 5; n=$((n+5)); top | grep -q AlarmActivity && return 0; done; return 1; }
noWin() { local n=0; while [ $n -lt $1 ]; do sleep 10; n=$((n+10)); if top | grep -q AlarmActivity; then look "$2back$n"; return 1; fi; done; return 0; }
# 1. a plan reminder (its times ten minutes apart here, half an hour in his): snoozed a minute after it rang, its next
# time comes inside the snooze and does not ring; the snooze rings at its end, one window
S1=$(send sa 600); echo "sa rings in $S1 s"
adb shell input keyevent KEYCODE_HOME
waitWin $(( S1 + 20 )) || { look sax; bad "sa did not ring"; }
sleep 45; look sa
B=$(tapOn sa 'غفوة'); [ -n "$B" ] && adb shell input tap $B
T0=$(date +%s)
noWin 560 sa || bad "sa: a window came inside the snooze ($(( $(date +%s) - T0 )) s after «غفوة»)"
waitWin 90 || bad "sa: the snooze did not ring at its end"
look sa2; echo "sa: the snooze rang $(( $(date +%s) - T0 )) s after «غفوة»; windows $(wins)"
B=$(tapOn sa2 'قرأت النص'); [ -n "$B" ] && adb shell input tap $B
sleep 4; top | grep -q AlarmActivity && bad "sa: a window stayed after «قرأت النص»"
echo "--- sa log: $(adb logcat -d | grep -E 'WaiAlarm' | tail -6)"
adb logcat -d | grep -q 'in a snooze, not rung rem:sa' || bad "sa: its next time was not held back"
# 2. Fajr (times five minutes apart, «حتى أقول استيقظت»): «غفوة» drops none of them: the next time rings
S2=$(send fj 300); echo "fj rings in $S2 s"
waitWin $(( S2 + 20 )) || { look fjx; bad "fj did not ring"; }
look fj; B=$(tapOn fj 'غفوة'); [ -n "$B" ] && adb shell input tap $B
T0=$(date +%s)
sleep 20
waitWin 300 || bad "fj: the next five-minute time did not ring after «غفوة»"
look fj2; echo "fj: rang again $(( $(date +%s) - T0 )) s after «غفوة»"
B=$(tapOn fj2 'قرأت النص'); [ -n "$B" ] && adb shell input tap $B
sleep 4
adb forward --remove tcp:9223 > /dev/null 2>&1; attach || bad "the page was not reached again"
# 2. two times of one reminder: the second rings while the first still shows unanswered: one window, one notification
S2=$(send sb 60); echo "sb rings in $S2 s"
sleep $(( S2 + 8 ))
top | grep -q AlarmActivity || { look sbx; bad "sb did not ring"; }
sleep 62
look sb2
echo "sb: windows $(wins), notifications $(nots)"; echo "--- replaced: $(adb logcat -d | grep -E 'WaiAlarm: replaced' | tail -2)"; adb logcat -d | grep -q "WaiAlarm: replaced rem:sb" || bad "sb: the second time did not take the first one's place"
B=$(tapOn sb2 'قرأت النص'); [ -n "$B" ] && adb shell input tap $B
sleep 4
top | grep -q AlarmActivity && { look sb3; echo "sb: a window still there after «قرأت النص»: $(wins) windows"; B=$(tapOn sb3 'قرأت النص'); [ -n "$B" ] && adb shell input tap $B; bad "sb: two windows for one reminder"; }
sleep 70
# 3. snooze, then «قرأت النص» on the snoozed ring (the test's snooze is ten minutes: not waited here)
echo "--- sb log: $(adb logcat -d | grep -E 'WaiAlarm' | tail -8)"
echo "snooze check done: $FAILS problems"
[ $FAILS -eq 0 ] || exit 1
