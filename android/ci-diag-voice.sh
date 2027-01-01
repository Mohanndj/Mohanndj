#!/usr/bin/env bash
# Diagnosis only (1 Jan 2027): a spoken reminder (bell, then its words 30 s later) rings; he removed the app from the
# recent apps, then removed the notification from the shade, and the sound went on. Each way is tried and the
# phone's playing sounds are read (dumpsys audio), with the app's process and its log.
set -u
P=app.mohanndj.alwaei
note() { echo "== $*"; }
aud() {
  local a; a=$(adb shell dumpsys audio | tr -d '\r' | grep -E 'state:started' | grep -viE 'usage=USAGE_(ASSISTANCE_SONIFICATION|UNKNOWN)$' | sed 's/^ *//')
  echo "   sound playing [$1]: ${a:-none} | pid: $(adb shell pidof $P | tr -d '\r') | notif: $(adb shell dumpsys notification --noredact | tr -d '\r' | grep -cE "pkg=$P.*rem:")"
}
adb install -r app-debug.apk || { echo "::error::install"; exit 1; }
adb push words.mp3 /data/local/tmp/w.mp3 > /dev/null && adb shell chmod 644 /data/local/tmp/w.mp3
adb shell pm grant $P android.permission.POST_NOTIFICATIONS
adb shell appops set $P SYSTEM_ALERT_WINDOW allow
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard > /dev/null 2>&1 || true
adb shell settings put system screen_off_timeout 1800000
W=$(adb shell wm size | tr -d '\r' | grep -o '[0-9]*x[0-9]*' | tail -1 | cut -dx -f1)
H=$(adb shell wm size | tr -d '\r' | grep -o '[0-9]*x[0-9]*' | tail -1 | cut -dx -f2)
WS=""
attach() {
  adb forward --remove-all > /dev/null 2>&1
  adb shell am start -W -n $P/.MainActivity > /dev/null
  PID=""
  for i in $(seq 1 30); do sleep 2; PID=$(adb shell pidof $P | tr -d '\r'); [ -n "$PID" ] && break; done
  sleep 8
  adb forward tcp:9223 "localabstract:webview_devtools_remote_$PID" > /dev/null || return 1
  for i in $(seq 1 10); do
    WS=$(curl -s -m 5 localhost:9223/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'mohanndj' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
    [ -n "$WS" ] && return 0; sleep 3
  done
  return 1
}
page() { python3 android/ci-cdp.py "$WS" "$1"; }
# a reminder from Claude with its words (the file where Voice keeps it), ringing in about 45 s; prints the seconds
mk() {
  adb shell run-as $P sh -c "'mkdir -p files/voice && cp /data/local/tmp/w.mp3 files/voice/$1.mp3'"
  page "(() => { WaiNative.claudeCode('ciTestCode_1234567890'); localStorage.setItem('mahami-claude', 'ciTestCode_1234567890'); let at = Math.ceil((Date.now() + 45000) / 60000) * 60000; const t = new Date(at), d = iso(t), tm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
    const r = { id: '$1', text: 'تذكير تجربة $1', due: d, time: tm, times: [tm], by: 'claude' };
    WaiNative.claudeTest(JSON.stringify({ code: 'ciTestCode_1234567890', r: JSON.stringify(r), alarms: JSON.stringify([{ key: 'rem:$1|' + d + '|0', id: 'rem:$1', at, title: 'منبه', body: r.text, cc: true }]) }));
    return Math.round((at - Date.now()) / 1000); })()"
}
recents_remove() {
  adb shell input keyevent KEYCODE_APP_SWITCH; sleep 3
  adb shell input swipe $(( W / 2 )) $(( H / 2 )) $(( W / 2 )) 40 300; sleep 3
  adb shell input keyevent KEYCODE_HOME; sleep 2
  echo "   recents now: $(adb shell dumpsys activity recents | tr -d '\r' | grep -c "$P")"
}
clear_all() {
  adb shell cmd statusbar expand-notifications; sleep 3
  adb shell uiautomator dump /sdcard/a.xml > /dev/null 2>&1; adb pull /sdcard/a.xml a.xml > /dev/null 2>&1
  B=$(python3 -c "
import re
x=open('a.xml',encoding='utf-8').read()
m=re.search(r'(?:text|content-desc)=\"(?:Clear all|Clear all notifications)\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"', x)
print('' if not m else '%d %d' % ((int(m.group(1))+int(m.group(3)))//2, (int(m.group(2))+int(m.group(4)))//2))")
  if [ -n "$B" ]; then adb shell input tap $B; echo "   «Clear all» tapped"; else echo "   ::warning:: no «Clear all»"; fi
  sleep 3; adb shell cmd statusbar collapse
}
run() { # $1 id, $2 what
  attach || { echo "::error::page not reached"; return; }
  SEC=$(mk "$1"); note "$1: $2 (rings in $SEC s)"
  adb shell input keyevent KEYCODE_HOME
  adb logcat -c
  sleep "$SEC"; sleep 3; aud "rang +3s (bell)"
}
# a task's alarm (his «ساعة مراجعة» rings at 10:00 with the tone chosen): ringing in about 45-100 s
mkt() {
  page "(() => { let at = Math.ceil((Date.now() + 45000) / 60000) * 60000; const t = new Date(at), tm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
    S.tasks.push(normalize({ id: '$1', kind: 'task', title: 'مهمة تجربة $1', due: iso(t), time: tm, alarms: [0] })); save(); render();
    return Math.round((at - Date.now()) / 1000); })()"
}
nl() { adb shell dumpsys notification --noredact | tr -d '\r' | grep -E "NotificationRecord.*$P" | sed 's/^ *//' | cut -c1-160; }
runt() {
  attach || { echo "::error::page not reached"; return; }
  SEC=$(mkt "$1"); note "$1: $2 (rings in $SEC s)"
  adb shell input keyevent KEYCODE_HOME
  adb logcat -c
  sleep "$SEC"; sleep 4; aud "rang +4s"; nl
}
# J: a task's alarm left ringing: it must be quiet after its 5 minutes (exact now)
runt ctJ "task alarm: left ringing past its 5 minutes"
sleep 290; aud "after 4 min 55 s (still ringing)"
sleep 40; aud "after 5 min 35 s (quiet)"; nl
clear_all; aud "after «Clear all»"
adb shell am force-stop $P; sleep 3
# G: a task's alarm: recents, then «Clear all»
runt ctG "task alarm: recents, then «Clear all»"
recents_remove; aud "after removing the app from recents"
clear_all; aud "after «Clear all»"
sleep 15; aud "15 s later"
adb shell am force-stop $P; sleep 3
# K: a spoken reminder whose notification is removed by the app itself (not a swipe): its words stop with its window
run ccK "spoken, its notification cancelled by the page"
sleep 32; aud "+35s (words)"
page "(() => { WaiNative.closeNotify(Object.keys(S.fired).filter((k) => k.startsWith('rem:ccK')).pop() || 'rem:ccK|' + iso(new Date()) + '|0'); return 1; })()" > /dev/null
sleep 4; aud "after the notification went by the app (window closes)"
sleep 10; aud "10 s later"
adb logcat -d | grep -E 'WaiVoice' | tail -5
adb shell am force-stop $P; sleep 3
# A again: his case with the spoken one
run ccA "spoken: recents, then «Clear all»"
sleep 32; aud "+35s (words)"
recents_remove; clear_all; aud "after recents and «Clear all»"
sleep 10; aud "10 s later"
echo "diag done"
