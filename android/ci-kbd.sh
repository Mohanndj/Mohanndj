#!/usr/bin/env bash
# (a one-off check on the emulator: does the keyboard move the page or the sheets of «الورق»?)
set -u
shot() { adb exec-out screencap -p > "$1.png"; python3 - "$1" <<'PY'
import base64, io, sys
from PIL import Image
im = Image.open(sys.argv[1] + ".png").convert("RGB"); im.thumbnail((360, 760))
b = io.BytesIO(); im.save(b, "JPEG", quality=60)
print("KBDSHOT " + sys.argv[1] + " " + base64.b64encode(b.getvalue()).decode())
PY
}
adb uninstall app.mohanndj.alwaei > /dev/null 2>&1 || true
adb install -r app-debug.apk || { echo "::error::no install"; exit 1; }
adb shell am start -W -n app.mohanndj.alwaei/.MainActivity > /dev/null
PID=""; for i in $(seq 1 30); do sleep 2; PID=$(adb shell pidof app.mohanndj.alwaei | tr -d '\r'); [ -n "$PID" ] && break; done
echo "pid $PID"; sleep 20
adb forward tcp:9222 "localabstract:webview_devtools_remote_$PID" > /dev/null
WS=""; for i in $(seq 1 10); do WS=$(curl -s -m 5 localhost:9222/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'mohanndj' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null); [ -n "$WS" ] && break; sleep 3; done
[ -n "$WS" ] || { echo "::error::no page"; exit 1; }
SNAP=$(cat android/kbd/snap.js)
cdp() { python3 android/ci-cdp.py "$WS" "$1"; }
echo "version $(cdp 'APP_VERSION')"
echo "setup $(cdp "$(cat android/kbd/setup.js)")"
echo "S0 $(cdp "$SNAP")"; shot s0
# a tap on the text in the middle of the screen: the keyboard
SZ=$(adb shell wm size | tr -d '\r' | grep -o '[0-9]*x[0-9]*' | tail -1); WD=${SZ%x*}; HT=${SZ#*x}
echo "screen $SZ"
adb shell input tap $((WD / 2)) $((HT / 2)); sleep 4
echo "S1 $(cdp "$SNAP")"; shot s1
adb shell input keyevent KEYCODE_BACK; sleep 3
echo "S2 $(cdp "$SNAP")"; shot s2
# idle: the screen off, then on again, then a tap
adb shell input keyevent KEYCODE_SLEEP; sleep 15; adb shell input keyevent KEYCODE_WAKEUP; sleep 2; adb shell wm dismiss-keyguard; sleep 4
echo "S3 $(cdp "$SNAP")"; shot s3
adb shell input tap $((WD / 2)) $((HT / 2)); sleep 4
echo "S4 $(cdp "$SNAP")"; shot s4
adb shell input keyevent KEYCODE_BACK; sleep 3
echo "S5 $(cdp "$SNAP")"; shot s5
echo "kbd: done"
