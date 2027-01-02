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
# «Claude مديرك» (29 Dec 2026): a reminder Claude sends (as ClaudeMsg takes it) joins «التذكيرات» marked «من Claude»,
# rings in its window with the word that inspires him in its amber box, and «قرأت النص» there ticks it in the page
adb shell pm grant app.mohanndj.alwaei android.permission.POST_NOTIFICATIONS
adb shell appops set app.mohanndj.alwaei SYSTEM_ALERT_WINDOW allow
adb shell pm grant app.mohanndj.alwaei android.permission.RECORD_AUDIO
# the site may not be published yet (this check runs before the others): then the app's part alone
NEW=$(page "typeof ccTake === 'function'")
echo "the site has «Claude مديرك»: $NEW"
CODE=$(page "(() => { localStorage.setItem('mahami-claude', 'ciTestCode_1234567890'); WaiNative.claudeCode('ciTestCode_1234567890'); return WaiNative.claudeCodeNow(); })()")
echo "the app listens to: $CODE"
[ "$CODE" = '"ciTestCode_1234567890"' ] || fail "the code was not given to the app"
# a message with another code is not taken
page "(() => { WaiNative.claudeTest(JSON.stringify({ code: 'someoneElse_123456789', r: JSON.stringify({ id: 'ccx', text: 'ليس لك' }), alarms: '[]' })); return 1; })()" > /dev/null
SEC=$(page "(() => { let at = Math.ceil((Date.now() + 45000) / 60000) * 60000; const t = new Date(at), d = iso(t), tm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
  const r = { id: 'cc1', text: 'اتصل بأبي وسلّم عليه', insp: 'البرّ باب من أبواب الجنة', due: d, time: tm, times: [tm], by: 'claude' };
  WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify([{ key: 'rem:cc1|' + d + '|0', id: 'rem:cc1', at, title: 'منبه', body: r.text, insp: r.insp, cc: true }]) }));
  return Math.round((at - Date.now()) / 1000); })()")
echo "Claude's reminder rings in $SEC s"
sleep 3
GOT=$(page "JSON.stringify(S.reminders.map((x) => [x.id, x.by, x.insp]))")
echo "page reminders: $GOT"
if [ "$NEW" = "true" ]; then
  echo "$GOT" | grep -q 'cc1' || fail "the reminder from Claude did not reach the page"
  echo "$GOT" | grep -q 'ccx' && fail "a message with another code was taken"
  page "(() => { ui.tab = 'reminders'; render(); return 1; })()" > /dev/null
  sleep 2
  MK=$(page "[...document.querySelectorAll('.rem-by')].map((e) => e.textContent).join('|')")
  echo "page marks: $MK"
  echo "$MK" | grep -q 'من Claude' || fail "the reminder is not marked «من Claude»"
fi
echo "the phone's alarms of the app: $(adb shell dumpsys alarm | grep -c 'app.mohanndj.alwaei')"
echo "--- $(adb logcat -d | grep -E 'WaiClaude' | tail -5)"
adb shell input keyevent KEYCODE_HOME
sleep 20
echo "the phone's alarms of the app after leaving it: $(adb shell dumpsys alarm | grep -c 'app.mohanndj.alwaei')"
sleep $(( SEC - 12 ))
T=$(top)
echo "on top: $T"
echo "$T" | grep -q 'AlarmActivity' || { look c1x; fail "the reminder's window did not come up"; }
look c1
grep -q 'اتصل بأبي وسلّم عليه' c1.xml || fail "the window does not show its text"
grep -q 'البرّ باب من أبواب الجنة' c1.xml || fail "the window does not show the inspiring word"
# v320: «🎙 علّق لـClaude» stays in this window (no app opened): the box with «أرسله» and «أعد»
tapOn() { python3 -c "
import re,sys
x=open(sys.argv[1]+'.xml',encoding='utf-8').read()
m=re.search(r'text=\"[^\"]*'+re.escape(sys.argv[2])+r'\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"', x)
print('' if not m else '%d %d' % ((int(m.group(1))+int(m.group(3)))//2, (int(m.group(2))+int(m.group(4)))//2))" "$1" "$2"; }
M=$(tapOn c1 'علّق لـClaude')
[ -n "$M" ] || fail "no «🎙 علّق لـClaude» on the window"
adb shell input tap $M
sleep 4
top | grep -q 'AlarmActivity' || { look c2x; fail "«🎙 علّق لـClaude» left the window"; }
look c2
grep -q 'text="أرسله"' c2.xml || fail "no «أرسله» after «🎙 علّق لـClaude»"
grep -q 'text="أعد"' c2.xml || fail "no «أعد» after «🎙 علّق لـClaude»"
B=$(python3 -c "
import re
x=open('c2.xml',encoding='utf-8').read()
m=re.search(r'text=\"قرأت النص\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"', x)
print('' if not m else '%d %d' % ((int(m.group(1))+int(m.group(3)))//2, (int(m.group(2))+int(m.group(4)))//2))")
[ -n "$B" ] || fail "no «قرأت النص» on the window"
adb shell input tap $B
sleep 5
sleep 1
top | grep -q 'AlarmActivity' && fail "the window stayed after «قرأت النص»"
if [ "$NEW" = "true" ]; then
  DONE=$(page "S.reminders.find((x) => x.id === 'cc1').done")
  echo "page: Claude's reminder done: $DONE"
  [ "$DONE" = "true" ] || fail "«قرأت النص» did not tick it"
fi
# (2 Jan 2027, his ask «اذا… قلت أوقفوا كذا يوقفون مباشرة») Claude's «stop», the app in the background: the time
# ringing now goes (its window), the times left do not ring, not even when the page sets them again, and another
# reminder of Claude's rings as before
if [ "$NEW" = "true" ]; then
R2=$(page "(() => { const m1 = Math.ceil((Date.now() + 40000) / 60000) * 60000, d = iso(new Date(m1)), hm = (x) => { const t = new Date(x); return String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  const ts = [m1, m1 + 60000, m1 + 120000], r = { id: 'cc2', text: 'قم للوتر', due: d, time: hm(ts[0]), times: ts.map(hm), by: 'claude' };
  const al = ts.map((at) => ({ key: 'rem:cc2@' + hm(at).replace(':', '') + '|' + d + '|0', id: 'rem:cc2@' + hm(at).replace(':', ''), at, title: 'منبه', body: r.text, cc: true }));
  WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify(al) }));
  const at3 = m1 + 180000, r3 = { id: 'cc3', text: 'تذكير آخر باقٍ', due: iso(new Date(at3)), time: hm(at3), times: [hm(at3)], by: 'claude' };
  WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r3), alarms: JSON.stringify([{ key: 'rem:cc3|' + r3.due + '|0', id: 'rem:cc3', at: at3, title: 'منبه', body: r3.text, cc: true }]) }));
  return Math.round((m1 - Date.now()) / 1000); })()")
echo "stop: cc2 first rings in $R2 s"
adb shell input keyevent KEYCODE_HOME
sleep $(( R2 + 8 ))
top | grep -q 'AlarmActivity' || { look s1x; fail "cc2's first time did not ring"; }
look s1
grep -q 'قم للوتر' s1.xml || fail "the window is not cc2's"
page "(() => { WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', stop: 'cc2' })); return 1; })()" > /dev/null
sleep 5
top | grep -q 'AlarmActivity' && { look s2x; fail "cc2's window stayed after «stop»"; }
echo "--- $(adb logcat -d | grep -E 'WaiClaude.*stopped' | tail -2)"
adb logcat -d | grep -q 'stopped cc2 alarms 2' || fail "«stop» did not drop cc2's two times left"
# the page, not told, sets them again: they still do not ring
page "(() => { save(); return 1; })()" > /dev/null
sleep 180
T=$(top); echo "after cc2's times: $T"
look s3
grep -q 'قم للوتر' s3.xml && fail "cc2 rang after «stop»"
echo "$T" | grep -q 'AlarmActivity' || fail "cc3 (not stopped) did not ring"
grep -q 'تذكير آخر باقٍ' s3.xml || fail "the window is not cc3's"
B3=$(tapOn s3 'قرأت النص'); [ -n "$B3" ] && adb shell input tap $B3
sleep 3
echo "stop check passed"
# (2 Jan 2027, his complaint «ما فيه إرسال للنص» with a picture): a plan reminder with a long list of tasks, then
# «🎙 علّق لـClaude»: «أرسله» and the 🎙 button stay on the screen, the keyboard open too
R4=$(page "(() => { const at = Math.ceil((Date.now() + 40000) / 60000) * 60000, d = iso(new Date(at)), t = new Date(at), tm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
  const items = []; for (let i = 1; i <= 12; i++) { const n = 'مهمة طويلة رقم ' + i; S.tasks.push(normalize({ id: 'pt' + i, kind: 'goal', title: n, repeat: { days: [0,1,2,3,4,5,6], start: addDays(d, -3), until: null } })); items.push({ id: 'pt' + i, t: n + ': عشر دقائق على الأقل، وتمامها ثلاثون دقيقة', say: '' }); }
  save();
  const r = { id: 'cc4', text: 'باقٍ عليك اليوم من خططك', due: d, time: tm, times: [tm], by: 'claude', plan: { day: d, items, head: '', tail: '', all: '' } };
  WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify([{ key: 'rem:cc4|' + d + '|0', id: 'rem:cc4', at, title: 'منبه', body: r.text, cc: true, silent: true }]) }));
  return Math.round((at - Date.now()) / 1000); })()")
echo "long list: cc4 rings in $R4 s"
sleep 5
adb shell input keyevent KEYCODE_HOME
sleep $(( R4 + 8 ))
top | grep -q 'AlarmActivity' || { look p0x; fail "cc4's window did not come up"; }
look p0
grep -q 'مهمة طويلة رقم 12' p0.xml || echo "note: the 12th task is not in the dump (below the list's scroll)"
grep -q 'مهمة طويلة رقم 1' p0.xml || fail "the long list is not in cc4's window"
M4=$(tapOn p0 'علّق لـClaude')
[ -n "$M4" ] || fail "no «🎙 علّق لـClaude» on the long window (below the screen?)"
adb shell input tap $M4
sleep 4
look p1
H=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | cut -dx -f2)
inSight() { python3 - "$1" "$2" "$3" <<'PY'
import re, sys
x = open(sys.argv[1] + '.xml', encoding='utf-8').read()
m = re.search(r'text="' + re.escape(sys.argv[2]) + r'"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x)
print('none' if not m else ('yes' if int(sys.argv[3]) >= int(m.group(4)) > int(m.group(2)) else 'below %s>%s' % (m.group(4), sys.argv[3])))
PY
}
boxAt() { python3 - "$1" <<'PY'
import re, sys
x = open(sys.argv[1] + '.xml', encoding='utf-8').read()
for n in re.findall(r'<node [^>]*>', x):
    if 'EditText' in n:
        m = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        print('%d %d' % ((int(m.group(1)) + int(m.group(3))) // 2, (int(m.group(2)) + int(m.group(4))) // 2)); break
PY
}
S1=$(inSight p1 'أرسله' "$H"); echo "«أرسله» after opening the box: $S1 (screen $H)"
[ "$S1" = "yes" ] || fail "«أرسله» is not on the screen with a long list ($S1)"
grep -q 'اضغط مطوّلاً وتكلّم' p1.xml || fail "no 🎙 button with a long list"
W=$(boxAt p1)
[ -n "$W" ] || fail "no comment box"
adb shell input tap $W
sleep 3
adb shell input text "ok"
sleep 2
look p2
KB=$(adb shell dumpsys input_method | grep -c 'mInputShown=true')
S2=$(inSight p2 'أرسله' "$H"); echo "«أرسله» with the keyboard (shown: $KB): $S2"
[ "$S2" = "yes" ] || fail "«أرسله» is not on the screen with the keyboard open ($S2)"
adb shell input keyevent KEYCODE_BACK
sleep 1
look p3; B4=$(tapOn p3 'قرأت النص'); [ -n "$B4" ] && adb shell input tap $B4
echo "long list check passed"
fi
echo "--- Firebase: $(adb logcat -d | grep -E 'WaiClaude|FirebaseApp|FirebaseMessaging' | tail -5)"
if adb logcat -d -b crash | grep -q 'app.mohanndj.alwaei'; then adb logcat -d -b crash | tail -30; fail "the app crashed"; fi
echo "claude check passed"
