#!/usr/bin/env bash
# Temporary (test branch only): Twitter's sign-in page at a phone's width and at a wide one, as it is and with other
# ways of moving the page under our line; prints what stands there and a picture of each (RSHOT lines).
set -u
shot() { adb exec-out screencap -p > r.png; python3 - "$1" <<'PY'
import base64, io, sys
from PIL import Image
im = Image.open("r.png").convert("RGB"); im.thumbnail((480, 860))
b = io.BytesIO(); im.save(b, "JPEG", quality=60)
print("RSHOT " + sys.argv[1] + " " + base64.b64encode(b.getvalue()).decode())
PY
}
INFO="(function(){var b=[].slice.call(document.body.children).map(function(e){var cs=getComputedStyle(e),r=e.getBoundingClientRect();return e.tagName+'#'+e.id+'['+cs.position+','+cs.transform+','+Math.round(r.top)+'x'+Math.round(r.height)+']'});var out=[];[60,120,200,300,400].forEach(function(y){var e=document.elementFromPoint(innerWidth/2,y),c=[];for(var k=0;e&&k<14;k++,e=e.parentElement){var cs=getComputedStyle(e),r=e.getBoundingClientRect();c.push(e.tagName+(e.id?'#'+e.id:'')+(e.getAttribute('role')?'@'+e.getAttribute('role'):'')+(e.getAttribute('data-testid')?'%'+e.getAttribute('data-testid'):'')+'['+cs.position+','+Math.round(r.top)+'x'+Math.round(r.height)+']')}out.push(y+': '+c.join(' < '))});var ins=[].slice.call(document.querySelectorAll('input')).map(function(i){var r=i.getBoundingClientRect();return i.name+'/'+i.type+' '+Math.round(r.top)+'x'+Math.round(r.height)+' '+Math.round(r.left)+','+Math.round(r.width)});return JSON.stringify({p:location.pathname,w:innerWidth,h:innerHeight,cls:document.documentElement.className,body:b,at:out,inputs:ins,gone:[].slice.call(document.querySelectorAll('.wai-x-gone')).map(function(e){return e.tagName+':'+(e.textContent||'').trim().slice(0,40)})})})()"
VARS=(
  "asis|"
  "none|html.wai-xsign body>*:not(#wai-xsign):not(script):not(style){transform:none!important}"
  "top|html.wai-xsign body>*:not(#wai-xsign):not(script):not(style){transform:none!important;top:40px}html.wai-xsign body>*:not(#wai-xsign):not(script):not(style):not([style*=fixed]){position:relative}"
)
run() { # $1 a name for the screen
  adb shell am force-stop app.mohanndj.alwaei; sleep 1
  adb shell am start -W -n app.mohanndj.alwaei/.MainActivity > /dev/null; sleep 8
  PID=$(adb shell pidof app.mohanndj.alwaei | tr -d '\r')
  adb forward --remove-all; adb forward tcp:9224 "localabstract:webview_devtools_remote_$PID" > /dev/null
  WS=""; for i in $(seq 1 10); do WS=$(curl -s -m 5 localhost:9224/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'mohanndj' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null); [ -n "$WS" ] && break; sleep 3; done
  python3 android/ci-cdp.py "$WS" 'WaiNative.openX(), 1' > /dev/null; sleep 25
  XT=$(curl -s -m 5 localhost:9224/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'x.com' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
  [ -n "$XT" ] || { echo "$1: no Twitter page"; return; }
  python3 android/ci-cdp.py "$XT" "location.assign('/i/flow/login'), 1" > /dev/null; sleep 20
  XT=$(curl -s -m 5 localhost:9224/json | python3 -c "import sys,json; print([p for p in json.load(sys.stdin) if 'x.com' in p.get('url','')][0]['webSocketDebuggerUrl'])" 2>/dev/null)
  for v in "${VARS[@]}"; do
    n=${v%%|*}; c=${v#*|}
    python3 android/ci-cdp.py "$XT" "(function(){var s=document.getElementById('wai-try')||document.head.appendChild(document.createElement('style'));s.id='wai-try';s.textContent=$(python3 -c 'import json,sys;print(json.dumps(sys.argv[1]))' "$c");return 1})()" > /dev/null
    sleep 3
    echo "REPRO $1 $n: $(python3 android/ci-cdp.py "$XT" "$INFO")"
    shot "$1-$n"
  done
}
adb shell wm size reset; adb shell wm density reset
run narrow
adb shell wm size 1440x2560; adb shell wm density 320
run wide
adb shell wm size 1080x2340; adb shell wm density 420
run phone
adb shell wm size reset; adb shell wm density reset
echo "repro done"
