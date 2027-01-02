#!/usr/bin/env bash
# One-off check (1 Jan 2027, his «افحص قبل لا أنزل»): a task's minimum ticked in Claude's plan window while the app's
# page is not running, then the next plan reminder rings: the task must still be there, half (not gone).
set -u
fail() { echo "::error::plan: $*"; adb logcat -d -b crash | tail -30; adb logcat -d | grep -iE 'WaiClaude|AndroidRuntime|alwaei' | tail -40; exit 1; }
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
im = Image.open(n + ".png").convert("RGB"); im.thumbnail((360, 720))
b = io.BytesIO(); im.save(b, "JPEG", quality=60)
print("PLANSHOT " + n + " " + base64.b64encode(b.getvalue()).decode())
PY
}
top() { adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | head -1; }
center() { python3 -c "
import re,sys
x=open(sys.argv[1]+'.xml',encoding='utf-8').read()
m=re.search(r'text=\"[^\"]*'+re.escape(sys.argv[2])+r'[^\"]*\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"', x)
print('' if not m else '%d %d' % ((int(m.group(1))+int(m.group(3)))//2, (int(m.group(2))+int(m.group(4)))//2))" "$1" "$2"; }
adb uninstall app.mohanndj.alwaei > /dev/null 2>&1 || true
adb install -r app-debug.apk || fail "the test build did not install"
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard > /dev/null 2>&1 || true
adb shell pm grant app.mohanndj.alwaei android.permission.POST_NOTIFICATIONS
adb shell appops set app.mohanndj.alwaei SYSTEM_ALERT_WINDOW allow
adb shell settings put global animator_duration_scale 1
adb shell settings put global window_animation_scale 1
adb logcat -c
attach() {
  adb shell am start -W -n app.mohanndj.alwaei/.MainActivity > /dev/null
  PID=""
  for i in $(seq 1 30); do sleep 2; PID=$(adb shell pidof app.mohanndj.alwaei | tr -d '\r'); [ -n "$PID" ] && break; done
  [ -n "$PID" ] || return 1
  sleep 8
  adb forward tcp:9223 "localabstract:webview_devtools_remote_$PID" > /dev/null || return 1
  WS=""
  for i in $(seq 1 10); do
    WS=$(curl -s -m 5 localhost:9223/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'mohanndj' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
    [ -n "$WS" ] && return 0; sleep 3
  done
  return 1
}
WS=""
sleep 30
for t in 1 2 3 4 5; do attach && break; adb forward --remove tcp:9223 > /dev/null 2>&1; sleep 10; done
[ -n "$WS" ] || fail "the page's debugging is not open"
page() { python3 android/ci-cdp.py "$WS" "$1"; }
CODE=$(page "(() => { localStorage.setItem('mahami-claude', 'ciTestCode_1234567890'); WaiNative.claudeCode('ciTestCode_1234567890'); return WaiNative.claudeCodeNow(); })()")
[ "$CODE" = '"ciTestCode_1234567890"' ] || fail "the code was not given to the app"
# his tasks as on 1 Jan: K (ورد الختمة) and I (مهمة العبادة) with a minimum and a maximum, open; B with its minimum
# reached in the app (half); W counted (٢ من ٨, minimum ٥)
page "(() => { const d = today();
  S.tasks.push(normalize({ id: 'tK', kind: 'goal', title: 'ورد الختمة', repeat: { days: [0,1,2,3,4,5,6], start: addDays(d, -3), until: null }, min: '٥ صفحات', max: '١٥ صفحة' }),
    normalize({ id: 'tI', kind: 'goal', title: 'مهمة العبادة', repeat: { days: [0,1,2,3,4,5,6], start: addDays(d, -3), until: null }, min: 'الأذكار', max: 'كاملة' }),
    normalize({ id: 'tB', kind: 'goal', title: 'اقرأ من الكتاب', repeat: { days: [0,1,2,3,4,5,6], start: addDays(d, -3), until: null }, min: '١٠ صفحات', max: '٣٠ صفحة' }),
    normalize({ id: 'tW', kind: 'goal', title: 'شرب الماء', repeat: { days: [0,1,2,3,4,5,6], start: addDays(d, -3), until: null }, target: 8, unit: 'أكواب', min: '٥' }));
  toggle('tB', d, true); setCount(getTask('tW'), d, 2); save(); return S.tasks.length; })()"
sleep 4
# two plan reminders now: the first (its window ticks the minimums), the second two minutes later, as the 20:00 batch
# sent it (K already half there, I as a task still open)
SEC=$(page "(() => { const at1 = Math.ceil((Date.now() + 50000) / 60000) * 60000, at2 = at1 + 120000, d = iso(new Date(at1));
  const hm = (at) => { const t = new Date(at); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  const send = (id, at, items) => { const r = { id, text: 'باق عليك اليوم', due: d, time: hm(at), times: [hm(at)], by: 'claude', nobox: true, plan: { day: d, items } };
    WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify([{ key: 'rem:' + id + '|' + d + '|0', id: 'rem:' + id, at, title: 'منبه', body: r.text, cc: true }]) })); };
  send('cp1', at1, [{ id: 'tW', t: 'شرب الماء', m: true }, { id: 'tB', t: 'اقرأ من الكتاب', m: true, h: true }, { id: 'tK', t: 'ورد الختمة', m: true }, { id: 'tI', t: 'مهمة العبادة', m: true }]);
  send('cp2', at2, [{ id: 'tW', t: 'شرب الماء', m: true }, { id: 'tI', t: 'مهمة العبادة', m: true }, { id: 'tB', t: 'اقرأ من الكتاب', m: true, h: true }, { id: 'tK', t: 'ورد الختمة', m: true, h: true }]);
  return Math.round((at1 - Date.now()) / 1000); })()")
echo "the first plan reminder rings in $SEC s"
adb forward --remove tcp:9223 > /dev/null 2>&1
adb shell input keyevent KEYCODE_HOME
# the page stops before the first ring too (his phone at 19:30: the app closed in the background), so no page takes the ticks
sleep 3; adb shell am kill app.mohanndj.alwaei; sleep 2
echo "app process before the first ring: [$(adb shell pidof app.mohanndj.alwaei | tr -d '\r')]"
sleep $(( SEC + 1 ))
top | grep -q 'AlarmActivity' || { look p1x; fail "the first window did not come up"; }
look p1
for n in 'ورد الختمة' 'مهمة العبادة' 'شرب الماء' 'اقرأ من الكتاب'; do grep -q "$n" p1.xml || fail "the first window lacks «$n»"; done
# a finger held on K and on I: their minimums
for n in 'ورد الختمة' 'مهمة العبادة'; do
  P=$(python3 -c "
import re,sys
x=open('p1.xml',encoding='utf-8').read()
m=re.search(r'content-desc=\"أنجزت: '+re.escape(sys.argv[1])+r'\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"', x)
print('' if not m else '%d %d' % (int(m.group(3))-30, (int(m.group(2))+int(m.group(4)))//2))" "$n")
  [ -n "$P" ] || fail "no row «$n»"
  echo "hold on «$n» at $P"
  adb shell input swipe $P $P 1500; sleep 2
  adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedWindow" | head -2
done
look p1b
[ "$(grep -o 'بلغت الحد الأدنى' p1b.xml | wc -l)" -ge 3 ] || fail "the minimums did not show half in the same window"
B=$(center p1b 'قرأت النص'); [ -n "$B" ] || fail "no «قرأت النص»"
adb shell input tap $B; sleep 3
# the app's page stops, as when Android closes it in the background: only the second window reads what is kept
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell am kill app.mohanndj.alwaei; sleep 3
echo "app process after kill: [$(adb shell pidof app.mohanndj.alwaei | tr -d '\r')]"
sleep 110
T=$(top); echo "on top: $T"
echo "$T" | grep -q 'AlarmActivity' || { look p2x; fail "the second window did not come up"; }
look p2
for n in 'ورد الختمة' 'مهمة العبادة' 'شرب الماء' 'اقرأ من الكتاب'; do grep -q "$n" p2.xml || fail "the second window lacks «$n» (gone instead of half)"; done
H=$(grep -o 'بلغت الحد الأدنى' p2.xml | wc -l); echo "half rows in the second window: $H"
[ "$H" -eq 3 ] || fail "the second window has $H half rows, not 3 (ورد الختمة، مهمة العبادة، اقرأ من الكتاب)"
# then the app opens: its page takes the two ticks, and its word: K and I at their minimum, not their maximum
adb shell input keyevent KEYCODE_HOME; sleep 2
WS=""; for t in 1 2 3; do attach && break; adb forward --remove tcp:9223 > /dev/null 2>&1; sleep 5; done
[ -n "$WS" ] || fail "the page's debugging is not open again"
sleep 3
ST=$(page "(() => { const d = today(); return ['tK','tI','tW','tB'].map((id) => { const t = getTask(id); return id + ':' + (doneOn(t, d) ? 'done' : 'open') + (fullOn(t, d) ? '-full' : '') + (isCounted(t) ? '-' + countOn(t, d) : ''); }).join(' '); })()")
echo "page after opening: $ST"
echo "$ST" | grep -q 'tK:done ' || fail "the page did not take K's minimum"
echo "$ST" | grep -q 'tK:done-full' && fail "K was taken as its maximum"
echo "$ST" | grep -q 'tI:done ' || fail "the page did not take I's minimum"
if adb logcat -d -b crash | grep -q 'app.mohanndj.alwaei'; then fail "the app crashed"; fi
echo "plan check passed"
