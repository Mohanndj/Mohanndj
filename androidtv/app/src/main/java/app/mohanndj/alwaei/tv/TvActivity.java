package app.mohanndj.alwaei.tv;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URLEncoder;
import java.util.ArrayList;

/**
 * The TV app «يوتيوب الهادئ» (2026-12-24), the owner: «عندي تلفزيون من شركة tcl نظام قوقل هل يمكن أن أشغل اليوتيوب فيه
 * بدون إعلانات؟ … أقصد نفس ما سوينا في الوعي الشخصي؟», and «أ: نعم، ابنه بهذا الشكل» on the pictures shown to him.
 * YouTube's site in a web view on the whole screen, as in the phone app's YtPanel: no bridge to anything, the requests
 * for ads refused, and the phone app's scripts (yt_noads, yt_calm, yt_keep) with the TV's own (yt_tv: our first page,
 * the video alone with big buttons, the remote's arrows). Since 2026-12-25 («أريده كاليوتيوب العادي تمامًا إلا مقاطع ذات
 * الصلة»): YouTube's own TV page (youtube.com/tv) instead, with yt_noads and yt_lb (the related videos out, its microphone).
 */
public class TvActivity extends Activity {
    static final String TAG = "WaiTV";
    static final String HOME = "https://www.youtube.com/tv";
    // YouTube's own TV page answers a TV's browser only (else it sends its site for computers): a TV's name
    static final String TV_UA = "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) 76.0.3809.146/6.0 TV Safari/537.36";
    private static final int VOICE = 7;
    private WebView web;
    private FrameLayout root;
    private View full;
    private WebChromeClient.CustomViewCallback fullCb;
    private String script = "", models = "";
    private byte[] speech = new byte[0]; // (yt_music.js as a file, for the sound's own thread)
    private int blocked;
    private boolean pageVoice; // (the voice search asked by YouTube's own microphone, its words given back to it)
    private android.widget.LinearLayout line; // (the music setting's line over a video)
    private android.widget.TextView lineA, lineB;
    private String watched = ""; // (the video whose page is open, so that its line is shown once)
    private boolean musicDown; // (this page said the model cannot run or keep up on this TV)

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // (a TV left playing a long lecture)
        speech = bytes(R.raw.yt_music);
        script = raw(R.raw.yt_noads) + "\n" + raw(R.raw.yt_lb) + "\n" + new String(speech, java.nio.charset.StandardCharsets.UTF_8);
        boolean debug = (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (debug) WebView.setWebContentsDebuggingEnabled(true);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // (with a remote there is no tap to start a video)
        s.setGeolocationEnabled(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // (the test build may be given another name and page, for trying them on the emulator)
        String ua = debug ? getIntent().getStringExtra("ua") : null, home = debug ? getIntent().getStringExtra("url") : null;
        s.setUserAgentString(ua != null ? ua : TV_UA);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new Client());
        // (what a page's own worker asks for goes past the web view's client: the same two answers there)
        try {
            android.webkit.ServiceWorkerController.getInstance().setServiceWorkerClient(new android.webkit.ServiceWorkerClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebResourceRequest req) {
                    return answer(req);
                }
            });
        } catch (Throwable ignored) {
        }
        web.setWebChromeClient(new Chrome());
        web.setFocusable(true);
        web.requestFocus();
        if (b != null) web.restoreState(b);
        if (web.getUrl() == null) web.loadUrl(home != null ? home : HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // (the TV turned to another app or off: the place kept, the video stopped)
        if (web != null) web.evaluateJavascript("(function(){var v=document.querySelector('video');if(v)v.pause()})()", null);
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    // «رجوع»: the video's whole screen first, then YouTube's own page (its «back» is the key Escape; on its first page it
    // asks to leave, and closes its window)
    @Override
    public void onBackPressed() {
        if (full != null) { hideFull(); return; }
        if (web == null) { super.onBackPressed(); return; }
        String before = web.getUrl();
        key(KeyEvent.KEYCODE_ESCAPE);
        // (the page did not go back: YouTube's other «back» key; on its first page, a small window: the settings or leave)
        root.postDelayed(() -> {
            if (web == null) return;
            String now = web.getUrl();
            if (now != null && now.equals(before)) {
                if (now.endsWith("/tv#/") || now.endsWith("/tv")) leaveAsk();
                else key(KeyEvent.KEYCODE_DEL);
            }
            Log.i(TAG, "back " + before + " -> " + web.getUrl());
        }, 400);
    }

    // (2026-12-25: the TV shows one tile for the app, so the settings' own tile is not there; the owner: «لم أجد»)
    private android.app.AlertDialog asking;
    private void leaveAsk() {
        if (isFinishing() || (asking != null && asking.isShowing())) return;
        asking = new android.app.AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("يوتيوب الهادئ")
            .setItems(new String[] { "إعدادات يوتيوب الهادئ", "خروج" }, (d, i) -> {
                if (i == 0) startActivity(new Intent(this, SettingsActivity.class)); else finish();
            })
            .create();
        asking.show();
        Log.i(TAG, "leave ask");
    }

    // The setting on the video's own page (2026-12-25), the owner: «أضف الإعداد إلى صفحة المقطع نفسه بحيث يسهل إيقافه أو
    // تركه», and «أ: تتغيّر الحال فوراً» on the picture of two ways. The video page's arrows and «OK» are all YouTube's, so:
    // a long press of «back» while a video's page is open turns the setting off or on (the same one as the settings'
    // screen: it stays for the videos after), and a line over the video says its state for a few seconds. A short «back»
    // is as before.
    @Override
    public boolean onKeyLongPress(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK && watching()) {
            boolean on = !SettingsActivity.music(this);
            getSharedPreferences(SettingsActivity.PREFS, MODE_PRIVATE).edit().putBoolean(SettingsActivity.MUSIC, on).apply();
            if (web != null) {
                give(web);
                web.evaluateJavascript("window.__waiMusic=" + on + ";window.__waiMusicSt&&window.__waiMusicSt.apply()", null);
            }
            Log.i(TAG, "music flip " + on);
            showLine(true);
            return true; // (the key's release is then not a «back»)
        }
        return super.onKeyLongPress(code, e);
    }

    private boolean watching() {
        String u = web == null ? null : web.getUrl();
        return u != null && u.contains("#/watch");
    }

    // a video's page opened: the line once, so that the long press is known; another page: the line away
    // (the video is known by its id: YouTube may write more after it in the same page's address)
    private void watchLine(String url) {
        int i = url == null ? -1 : url.indexOf("#/watch");
        String v = i < 0 ? "" : url.substring(i);
        int k = Math.max(v.indexOf("?v="), v.indexOf("&v="));
        if (k >= 0) { int e = v.indexOf('&', k + 1); v = e < 0 ? v.substring(k + 1) : v.substring(k + 1, e); }
        if (v.equals(watched)) return;
        watched = v;
        if (v.isEmpty()) hideLine(); else showLine(false);
    }

    private final Runnable lineOff = this::hideLine;

    private void hideLine() {
        if (line != null) line.setVisibility(View.GONE);
    }

    // The line: after a long press, the state in big letters and how to change it back; when a video opens, both in one
    // small line. It says the setting, as the settings' screen does; and once the page has said that this TV cannot run
    // the model or keep up with it, it no longer says «يعمل» (before that word comes, while the model loads, it may).
    private void showLine(boolean pressed) {
        if (root == null) return;
        float dp = getResources().getDisplayMetrics().density;
        if (line == null) {
            line = new android.widget.LinearLayout(this);
            line.setOrientation(android.widget.LinearLayout.VERTICAL);
            line.setGravity(android.view.Gravity.CENTER);
            line.setFocusable(false);
            android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
            bg.setColor(Color.parseColor("#D9000000"));
            bg.setCornerRadius(16 * dp);
            bg.setStroke((int) (2 * dp), Color.parseColor("#4DFFFFFF"));
            line.setBackground(bg);
            line.setPadding((int) (26 * dp), (int) (10 * dp), (int) (26 * dp), (int) (12 * dp));
            lineA = new android.widget.TextView(this);
            lineA.setTextColor(Color.WHITE);
            lineA.setGravity(android.view.Gravity.CENTER);
            lineB = new android.widget.TextView(this);
            lineB.setTextColor(Color.parseColor("#CFE5E1"));
            lineB.setTextSize(16);
            lineB.setGravity(android.view.Gravity.CENTER);
            line.addView(lineA);
            line.addView(lineB);
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                    android.view.Gravity.TOP | android.view.Gravity.CENTER_HORIZONTAL);
            lp.topMargin = (int) (30 * dp);
            root.addView(line, lp);
        }
        boolean on = SettingsActivity.music(this);
        String state = !on ? "تخفيف الموسيقى: مطفأ" : musicDown ? "تخفيف الموسيقى: لا يعمل على هذا التلفزيون" : "تخفيف الموسيقى: يعمل ✓";
        if (pressed) {
            lineA.setText(state);
            lineA.setTextSize(24);
            lineA.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
            lineB.setText(on ? "لإيقافه: اضغط زر «رجوع» ضغطة مطوّلة" : "لتشغيله: اضغط زر «رجوع» ضغطة مطوّلة");
            lineB.setVisibility(on && musicDown ? View.GONE : View.VISIBLE); // (nothing runs there to be stopped)
        } else {
            lineA.setText(state + " | لتغييره اضغط «رجوع» مطوّلاً");
            lineA.setTextSize(17);
            lineA.setTypeface(android.graphics.Typeface.DEFAULT);
            lineB.setVisibility(View.GONE);
        }
        line.setVisibility(View.VISIBLE);
        line.bringToFront();
        root.removeCallbacks(lineOff);
        root.postDelayed(lineOff, 5000);
        Log.i(TAG, "line " + (pressed ? "pressed " : "opened ") + lineA.getText());
    }

    private void key(int code) {
        long at = android.os.SystemClock.uptimeMillis();
        web.dispatchKeyEvent(new KeyEvent(at, at, KeyEvent.ACTION_DOWN, code, 0));
        web.dispatchKeyEvent(new KeyEvent(at, at + 30, KeyEvent.ACTION_UP, code, 0));
    }

    // the remote's own search key: the TV listens, and YouTube searches its words
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_MENU) { // (the remote's «menu»: the app's settings)
            if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) startActivity(new Intent(this, SettingsActivity.class));
            return true;
        }
        int c = e.getKeyCode();
        if (c == KeyEvent.KEYCODE_SEARCH || c == KeyEvent.KEYCODE_VOICE_ASSIST || c == KeyEvent.KEYCODE_ASSIST) { if (e.getAction() == KeyEvent.ACTION_DOWN) { pageVoice = false; voice(); } return true; }
        return super.dispatchKeyEvent(e);
    }

    // the remote's microphone, when the TV gives it to the app open
    @Override
    public boolean onSearchRequested() {
        pageVoice = false;
        voice();
        return true;
    }

    // the voice search: the TV's own, its words searched on YouTube
    private void voice() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-SA")
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "قل ما تبحث عنه");
        try {
            startActivityForResult(i, VOICE);
        } catch (ActivityNotFoundException x) {
            Toast.makeText(this, "البحث بالصوت غير متاح في هذا التلفزيون: اكتب ما تبحث عنه", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != VOICE || web == null) return;
        ArrayList<String> words = res == RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        String w = words == null || words.isEmpty() ? "" : words.get(0).trim();
        Log.i(TAG, "voice " + (pageVoice ? "page " : "key ") + w.length());
        if (pageVoice) { // (to YouTube's microphone, which searches it as if heard)
            web.evaluateJavascript("window.__waiVoice&&window.__waiVoice(" + org.json.JSONObject.quote(w) + ")", null);
            return;
        }
        if (w.isEmpty()) return;
        try {
            web.loadUrl(HOME + "#/search?q=" + URLEncoder.encode(w, "UTF-8"));
        } catch (Exception ignored) {
        }
    }

    private byte[] bytes(int id) {
        try (InputStream in = getResources().openRawResource(id)) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            return o.toByteArray();
        } catch (Exception e) {
            return new byte[0];
        }
    }

    private String raw(int id) {
        return new String(bytes(id), java.nio.charset.StandardCharsets.UTF_8);
    }

    private void inject(WebView v) {
        if (script.isEmpty()) return;
        give(v);
        v.evaluateJavascript("window.__waiMusic=" + SettingsActivity.music(this) + ";\n" + script, null);
    }

    // The two builds of the model that keeps the speech (yt_music.js), handed to the page as text. They are two million
    // letters, and the setting is off unless he turns it on: so they are made only once it is on, and given once a page,
    // to a page of YouTube that does not have them yet (the page's script asks for them again by its clock).
    private void give(WebView v) {
        if (!SettingsActivity.music(this)) return;
        v.evaluateJavascript("(window.__waiRnn||!/(^|\\.)youtube\\.com$/.test(location.hostname))?1:0", r -> {
            if (web == null || "1".equals(r)) return;
            if (models.isEmpty()) models = "window.__waiRnn='" + android.util.Base64.encodeToString(bytes(R.raw.rnnoise), android.util.Base64.NO_WRAP)
                    + "';window.__waiRnnS='" + android.util.Base64.encodeToString(bytes(R.raw.rnnoise_small), android.util.Base64.NO_WRAP) + "'";
            v.evaluateJavascript(models, null);
        });
    }

    // back from the settings: the filter as they now say
    @Override
    protected void onResume() {
        super.onResume();
        if (web == null) return;
        give(web);
        web.evaluateJavascript("window.__waiMusic=" + SettingsActivity.music(this) + ";window.__waiMusicSt&&window.__waiMusicSt.apply()", null);
    }

    // YouTube, its videos and Google's sign-in stay here; nothing else is opened
    static boolean inside(Uri u) {
        if (u == null || !"https".equals(u.getScheme()) || u.getHost() == null) return false;
        String h = u.getHost();
        return h.equals("youtube.com") || h.endsWith(".youtube.com") || h.equals("youtu.be") || h.equals("google.com") || h.endsWith(".google.com")
                || h.endsWith(".googleusercontent.com") || h.endsWith(".gstatic.com") || h.endsWith(".ytimg.com") || h.endsWith(".googlevideo.com");
    }

    // the requests for ads: refused (an empty answer); the same list as the phone app's YtPanel
    static boolean ad(Uri u) {
        String h = u.getHost() == null ? "" : u.getHost(), p = u.getPath() == null ? "" : u.getPath();
        if (h.endsWith("doubleclick.net") || h.endsWith("googleadservices.com") || h.endsWith("googlesyndication.com")
                || h.equals("imasdk.googleapis.com") || h.endsWith("adservice.google.com")) return true;
        if (!(h.equals("youtube.com") || h.endsWith(".youtube.com"))) return false;
        return p.startsWith("/pagead/") || p.startsWith("/api/stats/ads") || p.startsWith("/ptracking") || p.startsWith("/get_midroll_")
                || p.startsWith("/youtubei/v1/player/ad_break") || p.startsWith("/api/stats/atr");
    }

    // What the app answers itself, in place of YouTube. yt_music.js for the sound's own thread: YouTube's page refuses a
    // script made in the page, so the thread asks for it at the page's own address, and the app answers with the file
    // (the request does not go out). And the requests for ads: an empty answer.
    private WebResourceResponse answer(WebResourceRequest req) {
        Uri u = req.getUrl();
        if ("/wai-speech.js".equals(u.getPath()) && u.getHost() != null && (u.getHost().equals("youtube.com") || u.getHost().endsWith(".youtube.com")))
            return new WebResourceResponse("application/javascript", "utf-8", new ByteArrayInputStream(speech));
        if (ad(u)) {
            blocked++;
            return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        }
        return null;
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            // the voice button of our first page (yt_tv.js): a page never opened
            if (inside(u) && u.getQueryParameter("wai-voice") != null) { voice(); return true; }
            return !inside(u); // (a TV has nowhere else to open a link; YouTube's «open in the app» stays here)
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            return answer(req);
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            musicDown = false; // (a page loaded anew tries the model anew)
            inject(view);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            inject(view);
            watchLine(url);
            logSoon();
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            inject(view); // (YouTube moves between its pages without loading a new one; the scripts run once a page)
            watchLine(url);
            logSoon();
        }
    }

    // a line in the TV's log for checking the build (androidtv/ci-tv.sh), a while after each page
    private void logSoon() {
        root.postDelayed(() -> {
            if (web != null) web.evaluateJavascript(
                    "(function(){try{return JSON.stringify({u:location.host,p:location.pathname,bridge:typeof WaiNative,ad:window.__waiAd||null,calm:window.__waiCalm||null,keep:window.__waiKeep||null,lb:window.__waiLb||null,music:window.__waiMusicSt||null,v:(function(){var v=document.querySelector('video');return v&&{t:v.currentTime,p:v.paused,m:v.muted}})(),h:location.hash.slice(0,60)})}catch(e){return 'error '+e}})()",
                    r -> Log.i(TAG, "page " + r + " blocked " + blocked));
        }, 12000);
    }

    private void hideFull() {
        if (full == null) return;
        root.removeView(full);
        full = null;
        web.setVisibility(View.VISIBLE);
        if (fullCb != null) fullCb.onCustomViewHidden();
        fullCb = null;
    }

    private final class Chrome extends WebChromeClient {
        // YouTube's player, before its first start, waits for a real touch: yt_tv.js says where its «play» is
        // («wai-tap:x,y», parts of the page's width and height), and the app touches it there
        @Override
        public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
            String t = m.message();
            if ("wai-voice".equals(t)) { pageVoice = true; voice(); return true; }
            // (yt_music.js: neither build of the model keeps up on this TV, or it cannot run in this page: the sound is left as it is)
            if ("wai-slow".equals(t) || "wai-fail".equals(t)) {
                Toast.makeText(TvActivity.this, "wai-slow".equals(t) ? "تلفزيونك أضعف من أن يشغّل «تخفيف الموسيقى»، فبقي الصوت كما هو."
                        : "تعذّر تشغيل «تخفيف الموسيقى»، فبقي الصوت كما هو.", Toast.LENGTH_LONG).show();
                Log.i(TAG, "wai-slow".equals(t) ? "music slow" : "music fail");
                musicDown = true;
                return true;
            }
            if (t == null || !t.startsWith("wai-tap:") || web == null) return false;
            try {
                String[] xy = t.substring(8).split(",");
                float x = Float.parseFloat(xy[0]) * web.getWidth(), y = Float.parseFloat(xy[1]) * web.getHeight();
                long at = android.os.SystemClock.uptimeMillis();
                android.view.MotionEvent d = android.view.MotionEvent.obtain(at, at, android.view.MotionEvent.ACTION_DOWN, x, y, 0);
                d.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
                web.dispatchTouchEvent(d);
                d.recycle();
                web.postDelayed(() -> {
                    if (web == null) return;
                    long t2 = android.os.SystemClock.uptimeMillis();
                    android.view.MotionEvent u = android.view.MotionEvent.obtain(at, t2, android.view.MotionEvent.ACTION_UP, x, y, 0);
                    u.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
                    web.dispatchTouchEvent(u);
                    u.recycle();
                    Log.i(TAG, "tapped " + x + "," + y);
                }, 60);
            } catch (Exception ignored) {
            }
            return true;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback c) {
            if (full != null) { c.onCustomViewHidden(); return; }
            full = view;
            fullCb = c;
            web.setVisibility(View.GONE);
            root.addView(view, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            if (line != null) line.bringToFront();
        }

        @Override
        public void onHideCustomView() {
            hideFull();
        }

        // no microphone, camera, place or files for YouTube's page
        @Override
        public void onCloseWindow(WebView w) {
            finish(); // (YouTube's «leave» on its first page)
        }

        @Override
        public void onPermissionRequest(PermissionRequest req) {
            req.deny();
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback c) {
            c.invoke(origin, false, false);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> c, FileChooserParams p) {
            c.onReceiveValue(null);
            return true;
        }
    }
}
