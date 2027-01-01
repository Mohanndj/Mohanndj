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
# A: his case: the words are speaking, the app removed from recents, then «Clear all» in the shade
run ccA "his case, in the words"
sleep 32; aud "+35s (words)"
recents_remove; aud "after removing the app from recents"
clear_all; aud "after «Clear all»"
sleep 20; aud "20 s later"
adb logcat -d | grep -E 'WaiVoice|AlarmReceiver|ActivityManager: (Killing|Force)' | tail -15
adb shell am force-stop $P; sleep 3
# B: the same in the bell's 30 s: do the words come afterwards?
run ccB "his case, in the bell's 30 s"
recents_remove; aud "after removing the app from recents"
clear_all; aud "after «Clear all»"
sleep 35; aud "35 s later (words due at 30)"
adb logcat -d | grep -E 'WaiVoice|ActivityManager: (Killing|Force)' | tail -15
adb shell am force-stop $P; sleep 3
# C: only «Clear all», in the words (the app not removed)
run ccC "only «Clear all», in the words"
sleep 32; aud "+35s (words)"
clear_all; aud "after «Clear all»"
sleep 10; aud "10 s later"
adb shell am force-stop $P; sleep 3
# D: only removed from recents, in the words
run ccD "only removed from recents, in the words"
sleep 32; aud "+35s (words)"
recents_remove; aud "after removing the app from recents"
sleep 10; aud "10 s later"
adb logcat -d | grep -E 'WaiVoice|ActivityManager: (Killing|Force)' | tail -15
echo "diag done"
