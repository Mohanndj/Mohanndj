package app.mohanndj.alwaei;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;

/**
 * «الوعي الشخصي» as an Android app: the web app itself (https://mohanndj.github.io/Mohanndj/), opened in the app's own
 * window, so it updates as it does today and works without internet from its saved copy (its service worker). What the
 * window lacks (saving a file, sharing, printing, opening another app, the clipboard, keeping the screen on, vibration)
 * the app gives the page as `WaiNative`, and the page's native.js turns the web's own calls into it.
 */
public class MainActivity extends Activity {
    static final String TAG = "WaiApp";
    static final String BASE = "https://mohanndj.github.io/Mohanndj/";
    private static final int REQ_FILE = 1, REQ_MIC = 2, REQ_LOC = 3, REQ_STORE = 4, REQ_NOTIF = 5, REQ_SPEECH = 6;
    private static final String NAME = "الوعي الشخصي";

    private WebView web;
    private volatile String pageUrl = BASE; // the page shown: the bridge answers it only
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest micReq;
    private String[] micRes;

    private static String mediaPerm(String res) {
        return PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) ? Manifest.permission.CAMERA : Manifest.permission.RECORD_AUDIO;
    }
    private GeolocationPermissions.Callback geoCb;
    private String geoOrigin;
    private Object[] pendingSave; // a file waiting for the storage permission (Android 9 and before)
    // v113: the app open now (for what a notification's button or an alarm hands the page), and the page in sight
    static volatile MainActivity live;
    static volatile boolean visible;
    private volatile boolean pageReady; // the page has started and asked for what happened while it was closed
    // v160: «يوتيوب» over the app's page (YtPanel): whole, or (v161) hidden behind a floating icon playing on
    private YtPanel yt;
    private XPanel xp; // v166: «تويتر», over the app's page like YouTube
    private FrameLayout root;
    private boolean resumed, stopped, launching;
    private BroadcastReceiver screenOff;
    private SpeechRecognizer speech;
    private String[] speechWait; // a dictation waiting for the microphone's permission: {lang, interim}

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // a test build only (never the one published): GitHub's widget check fills its page (android/ci-widget.sh)
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        yt = new YtPanel(this, root, new YtPanel.Listener() {
            @Override public void changed() { ytChanged(); }
            @Override public void playing(boolean on) { if (!on) YtService.stop(MainActivity.this); }
        });
        xp = new XPanel(this, root, this::ytChanged);
        // v161 (his answer in v161: the screen turned off, it stops): also with the app left and the video playing on
        screenOff = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                if (yt.playing) { yt.pause(stopped); YtService.stop(MainActivity.this); Log.i(YtPanel.TAG, "screen off: stopped"); }
            }
        };
        registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // the alarm's sound
        s.setTextZoom(100); // the page as in the browser, whatever the phone's font size
        s.setGeolocationEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " WaiApp/" + versionName());
        web.addJavascriptInterface(new Bridge(), "WaiNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        live = this;
        Notifs.channels(this);
        Uri start = getIntent() == null ? null : getIntent().getData();
        if (state == null || web.restoreState(state) == null) web.loadUrl(start != null && ours(start.toString()) ? start.toString() : BASE);
    }

    // opened again from a shortcut of the icon («تذكير جديد»…): its page; from a notification: as it was
    @Override
    protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        Uri u = in.getData();
        if (u != null && ours(u.toString())) web.loadUrl(u.toString());
    }

    @Override
    protected void onDestroy() {
        if (live == this) live = null;
        try { unregisterReceiver(screenOff); } catch (Exception ignored) {}
        YtService.stop(this);
        yt.destroy();
        xp.destroy();
        if (speech != null) speech.destroy();
        super.onDestroy();
    }

    /** v116: what is kept for the page (a tick on the widget) taken by it now, if it is open. */
    static void pull() {
        MainActivity a = live;
        if (a != null && a.pageReady) a.runOnUiThread(() -> a.web.evaluateJavascript("typeof WaiBridge!=='undefined'&&WaiBridge&&WaiBridge.pull&&WaiBridge.pull()", null));
    }

    /** What happened outside the page (an alarm rang, a button pressed): to the page now if it is open, else kept for it. */
    static void deliver(android.content.Context c, JSONObject ev) {
        MainActivity a = live;
        if (a != null && a.pageReady) a.runOnUiThread(() -> a.web.evaluateJavascript("typeof WaiBridge!=='undefined'&&WaiBridge&&WaiBridge._ev(" + ev + ")", null));
        else Store.addPending(c, ev);
    }

    private void emit(JSONObject ev) {
        runOnUiThread(() -> web.evaluateJavascript("typeof WaiBridge!=='undefined'&&WaiBridge&&WaiBridge._ev(" + ev + ")", null));
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    // the page knows when it is hidden and shown (its «on return» checks); its timers go on (the alarm, the timer)
    @Override
    protected void onPause() {
        super.onPause();
        resumed = false;
        visible = false;
        web.onPause();
        // v161: leaving the app with a video playing: it plays on, with the notification Android asks for (started
        // while the app is still in sight, as Android allows; not for the app's own windows: a file, sharing, printing)
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (yt.playing && !launching && !isChangingConfigurations() && (pm == null || pm.isInteractive())) YtService.start(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        launching = false;
        YtService.stop(this); // (back in the app: no notification; YouTube or its icon is here)
        yt.resume();
        xp.resume();
        ytChanged(); // (the app's page resumed there, unless YouTube is whole over it)
    }

    // v160, v161: the app out of sight: a video playing plays on (his answer: «يستمر الصوت»), unless the screen was turned
    // off (his answer in v161: it stops); nothing playing: YouTube's page paused, its place kept
    @Override
    protected void onStart() {
        super.onStart();
        stopped = false;
    }

    @Override
    protected void onStop() {
        super.onStop();
        stopped = true;
        xp.pause();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (yt.playing && (pm == null || pm.isInteractive())) yt.keep();
        else { yt.pause(true); YtService.stop(this); }
    }

    // the app's own windows (choosing a file, sharing, printing, a settings page): not a leaving of the app
    @Override
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        launching = true;
        try {
            super.startActivityForResult(intent, requestCode, options);
        } catch (RuntimeException e) { // (nothing opened: the app stays as it was)
            launching = false;
            throw e;
        }
    }

    /** «إيقاف» in YouTube's notification: the video stopped, its place kept. */
    static void ytStop() {
        MainActivity a = live;
        if (a != null) a.runOnUiThread(() -> a.yt.pause(a.stopped));
    }

    /** YouTube shown, hidden behind its icon, or closed: the app's page hidden behind it when it is whole (so the page
     *  knows it is not seen, and the app itself rings an alarm, as when YouTube was a window of its own). */
    private void ytChanged() {
        boolean whole = yt.state == YtPanel.FULL || xp.isOpen(); // (v166: «تويتر» open is whole too)
        web.setVisibility(whole ? View.INVISIBLE : View.VISIBLE);
        // (the page told it is out of sight, as when YouTube was a window of its own: so it does not ring an alarm
        // behind YouTube, the app does)
        if (whole) web.onPause();
        else if (resumed) web.onResume();
        visible = resumed && !whole;
        // (v294) its ▶ bubble on the page comes or goes now
        web.evaluateJavascript("window.backBub&&backBub()", null);
    }

    // back: the page's own steps (it closes what is open, then goes to «اليوم»); with none left, the app goes to
    // the background as Android does, and is still there when opened again
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (xp.back()) return; // (v166: «تويتر» open: its steps, then closed)
        if (yt.back()) return; // (YouTube whole: its steps; v175: a video playing stops, its place kept)
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // (a video playing plays on: onPause)
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "1";
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private static boolean ours(String url) {
        return url != null && url.startsWith(BASE);
    }

    // a permission asked by a page: the app's own site only (the window never shows another)
    private static boolean ourHost(Uri u) {
        return u != null && "https".equals(u.getScheme()) && "mohanndj.github.io".equals(u.getHost());
    }

    // a link to anywhere else opens in its own app (the browser, WhatsApp, NotebookLM…), never inside this window
    private boolean leave(Uri u) {
        String url = u.toString();
        if (ours(url)) return false;
        String scheme = u.getScheme() == null ? "" : u.getScheme();
        if (scheme.equals("blob") || scheme.equals("data") || scheme.equals("about") || scheme.equals("javascript")) return true;
        try {
            Intent i = scheme.equals("intent") ? Intent.parseUri(url, Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, u);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            i.setComponent(null);
            i.setSelector(null);
            startActivity(i);
        } catch (Exception e) {
            toast("تعذّر فتح الرابط");
        }
        return true;
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            return leave(req.getUrl());
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            pageUrl = url;
            pageReady = false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageUrl = url;
            // a line in the phone's log for checking the build: the version and the page the app opened on
            view.postDelayed(() -> view.evaluateJavascript(
                    "(function(){try{return JSON.stringify({v:typeof APP_VERSION==='undefined'?null:APP_VERSION,"
                            + "tab:typeof ui==='undefined'?null:ui.tab,bridge:typeof WaiBridge==='undefined'?null:!!WaiBridge})}"
                            + "catch(e){return 'error '+e}})()",
                    r -> Log.i(TAG, "page " + r)), 6000);
            // the site's version the app runs now: «قل لـClaude» (v320) reads with the app's page only once it is 320 or newer
            view.postDelayed(() -> view.evaluateJavascript("typeof APP_VERSION==='number'?APP_VERSION:0", r -> {
                try {
                    int v = Integer.parseInt(r.trim());
                    if (v > 0) getSharedPreferences("say", MODE_PRIVATE).edit().putInt("v", v).apply();
                } catch (Exception ignored) {
                }
            }), 3000);
        }

        // the first opening needs the internet (after it, the saved copy opens without it)
        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
            if (!req.isForMainFrame()) return;
            Log.w(TAG, "load error " + err.getErrorCode() + " " + err.getDescription());
            view.loadDataWithBaseURL(BASE, "<!doctype html><html dir=rtl lang=ar><meta name=viewport content='width=device-width'>"
                    + "<body style='font-family:sans-serif;background:#0f766e;color:#fff;display:grid;place-items:center;min-height:90vh;text-align:center;margin:0;padding:24px'>"
                    + "<div><h2>" + NAME + "</h2><p>تحتاج إلى الإنترنت في أول فتح للتطبيق، وبعدها يعمل دونه.</p>"
                    + "<button onclick=\"location.replace('" + BASE + "')\" style='font-size:18px;padding:10px 24px;border-radius:12px;border:0'>أعد المحاولة</button></div></body></html>",
                    "text/html", "utf-8", null);
        }
    }

    private final class Chrome extends WebChromeClient {
        // «اختر ملفاً»: a backup to restore, an Excel file, a photo
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams p) {
            return chooseFiles(cb, p);
        }

        // the microphone, and the camera (the books' quick camera), for this page only
        @Override
        public void onPermissionRequest(PermissionRequest req) {
            runOnUiThread(() -> {
                java.util.ArrayList<String> res = new java.util.ArrayList<>();
                for (String r : req.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) || PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) res.add(r);
                }
                if (res.isEmpty() || !ourHost(req.getOrigin())) {
                    req.deny();
                    return;
                }
                java.util.ArrayList<String> need = new java.util.ArrayList<>();
                for (String r : res) {
                    String perm = mediaPerm(r);
                    if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) need.add(perm);
                }
                if (need.isEmpty()) {
                    req.grant(res.toArray(new String[0]));
                } else {
                    if (micReq != null) micReq.deny();
                    micReq = req;
                    micRes = res.toArray(new String[0]);
                    requestPermissions(need.toArray(new String[0]), REQ_MIC);
                }
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (origin == null || !ourHost(Uri.parse(origin))) {
                cb.invoke(origin, false, false);
                return;
            }
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                cb.invoke(origin, true, false);
            } else {
                geoCb = cb;
                geoOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOC);
            }
        }

        // the page's messages and errors, in the phone's log
        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            Log.i(TAG, "console " + m.messageLevel() + ": " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber());
            return true;
        }
    }

    /** The phone's chooser for a file (the app's page; v166: also a picture to tweet in «تويتر», XPanel). */
    boolean chooseFiles(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb;
        boolean images = true;
        String[] acc = p.getAcceptTypes();
        if (acc == null || acc.length == 0) images = false;
        else for (String a : acc) if (a == null || !a.startsWith("image/")) images = false;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(images ? "image/*" : "*/*");
        if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            startActivityForResult(i, REQ_FILE);
        } catch (Exception e) {
            fileCb = null;
            cb.onReceiveValue(null);
            toast("لا يوجد في جوالك تطبيق لاختيار الملفات");
        }
        return true;
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE && fileCb != null) {
            Uri[] picked = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    picked = new Uri[n];
                    for (int k = 0; k < n; k++) picked[k] = data.getClipData().getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    picked = new Uri[]{data.getData()};
                }
            }
            fileCb.onReceiveValue(picked);
            fileCb = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        if (req == REQ_MIC && micReq != null) {
            java.util.ArrayList<String> got = new java.util.ArrayList<>();
            for (String r : micRes) if (checkSelfPermission(mediaPerm(r)) == PackageManager.PERMISSION_GRANTED) got.add(r);
            if (got.size() == micRes.length) micReq.grant(micRes);
            else micReq.deny();
            micReq = null;
            micRes = null;
        } else if (req == REQ_LOC && geoCb != null) {
            geoCb.invoke(geoOrigin, ok, false);
            geoCb = null;
        } else if (req == REQ_NOTIF) {
            emitPerm();
        } else if (req == REQ_SPEECH && speechWait != null) {
            String[] w = speechWait;
            speechWait = null;
            if (ok) listen(w[0], "1".equals(w[1]));
            else {
                speechEvent("error", null, false, "not-allowed");
                speechEvent("end", null, false, null);
            }
        } else if (req == REQ_STORE && pendingSave != null) {
            Object[] p = pendingSave;
            pendingSave = null;
            if (ok) save((String) p[0], (String) p[1], (byte[]) p[2]);
            else toast("لم يُحفظ الملف: يلزم إذن التخزين");
        }
    }

    private static String clean(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\n\\r\\t]", "-").trim();
        return n.isEmpty() || n.startsWith(".") ? "mahami-file" + n : n;
    }

    private static String mimeOf(String name, String mime) {
        if (mime != null && !mime.isEmpty()) return mime;
        int dot = name.lastIndexOf('.');
        String m = dot < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(dot + 1).toLowerCase());
        return m == null ? "application/octet-stream" : m;
    }

    // a file the page makes (a backup, Excel, Word, a report's image): saved in «التنزيلات»
    private void save(String name, String mime, byte[] data) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) throw new IllegalStateException("no uri");
                try (OutputStream o = getContentResolver().openOutputStream(u)) {
                    if (o == null) throw new IllegalStateException("no stream");
                    o.write(data);
                }
            } else {
                if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    pendingSave = new Object[]{name, mime, data};
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORE);
                    return;
                }
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("no folder");
                File f = new File(dir, name);
                int dot = name.lastIndexOf('.');
                for (int k = 1; f.exists(); k++) f = new File(dir, dot < 0 ? name + " (" + k + ")" : name.substring(0, dot) + " (" + k + ")" + name.substring(dot));
                try (FileOutputStream o = new FileOutputStream(f)) {
                    o.write(data);
                }
                MediaScannerConnection.scanFile(this, new String[]{f.getPath()}, new String[]{mime}, null);
            }
            toast("حُفظ في التنزيلات: " + name);
        } catch (Exception e) {
            Log.w(TAG, "save", e);
            toast("تعذّر حفظ الملف");
        }
    }

    // a file handed to another app through the share sheet (a recording to transcribe, a report's image)
    private void shareFile(String name, String mime, byte[] data, String title) {
        try {
            File dir = new File(getCacheDir(), ShareProvider.DIR);
            if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("no folder");
            File[] old = dir.listFiles();
            long hour = System.currentTimeMillis() - 3600_000L;
            if (old != null) for (File f : old) if (f.lastModified() < hour) f.delete();
            File f = new File(dir, name);
            try (FileOutputStream o = new FileOutputStream(f)) {
                o.write(data);
            }
            Uri u = ShareProvider.uriOf(name);
            Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u);
            i.setClipData(ClipData.newRawUri(name, u));
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (title != null && !title.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, title);
            startActivity(Intent.createChooser(i, title == null || title.isEmpty() ? null : title));
        } catch (Exception e) {
            Log.w(TAG, "share", e);
            toast("تعذّرت المشاركة");
        }
    }

    private void shareText(String text, String title) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        if (title != null && !title.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, title);
        try {
            startActivity(Intent.createChooser(i, title == null || title.isEmpty() ? null : title));
        } catch (Exception e) {
            toast("تعذّرت المشاركة");
        }
    }

    // the page as the printer sees it (its print styles: the plan of «خطِّط», the CV): print, or save as PDF
    private void printPage(String title) {
        String job = title == null || title.isEmpty() ? NAME : title;
        PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
        launching = true; // (the phone's print screen: not a leaving of the app)
        pm.print(job, web.createPrintDocumentAdapter(job), new PrintAttributes.Builder().build());
    }

    @SuppressWarnings("deprecation")
    private void vibrate(long[] p) {
        Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        long sum = 0;
        for (long x : p) sum += x;
        if (p.length == 0 || sum <= 0) {
            v.cancel();
            return;
        }
        if (p.length == 1) {
            v.vibrate(VibrationEffect.createOneShot(p[0], VibrationEffect.DEFAULT_AMPLITUDE));
            return;
        }
        long[] w = new long[p.length + 1]; // the web's pattern starts with a vibration, Android's with a pause
        System.arraycopy(p, 0, w, 1, p.length);
        v.vibrate(VibrationEffect.createWaveform(w, -1));
    }

    // the page's «Notification.permission»: granted, or not asked yet, or refused
    private String notifState() {
        boolean on = Notifs.nm(this).areNotificationsEnabled();
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            return Store.flag(this, "askedNotif") ? "denied" : "default";
        return on ? "granted" : "denied";
    }

    private void emitPerm() {
        try {
            emit(new JSONObject().put("type", "perm").put("state", notifState()));
        } catch (JSONException ignored) {
        }
    }

    // ---- dictation (v113): the phone's own speech recognition, one phrase each time, as the page asks ----
    private void speechEvent(String ev, String text, boolean fin, String error) {
        try {
            JSONObject o = new JSONObject().put("type", "speech").put("ev", ev);
            if (text != null) o.put("text", text).put("final", fin);
            if (error != null) o.put("error", error);
            emit(o);
        } catch (JSONException ignored) {
        }
    }

    private static String bestOf(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() ? "" : r.get(0);
    }

    private void listen(String lang, boolean interim) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            speechEvent("error", null, false, "service-not-allowed");
            speechEvent("end", null, false, null);
            return;
        }
        if (speech == null) {
            speech = SpeechRecognizer.createSpeechRecognizer(this);
            speech.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { speechEvent("start", null, false, null); }
                @Override public void onBeginningOfSpeech() { speechEvent("speechstart", null, false, null); }
                @Override public void onRmsChanged(float v) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onPartialResults(Bundle b) {
                    String t = bestOf(b);
                    if (!t.isEmpty()) speechEvent("result", t, false, null);
                }
                @Override public void onResults(Bundle b) {
                    String t = bestOf(b);
                    if (!t.isEmpty()) speechEvent("result", t, true, null);
                    speechEvent("end", null, false, null);
                }
                @Override public void onError(int code) {
                    String e;
                    switch (code) {
                        case SpeechRecognizer.ERROR_NO_MATCH: case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: e = "no-speech"; break;
                        case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: e = "not-allowed"; break;
                        case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: e = "network"; break;
                        case SpeechRecognizer.ERROR_AUDIO: e = "audio-capture"; break;
                        case 12: case 13: e = "language-not-supported"; break; // (ERROR_LANGUAGE_NOT_SUPPORTED/UNAVAILABLE, Android 12)
                        default: e = "aborted";
                    }
                    speechEvent("error", null, false, e);
                    speechEvent("end", null, false, null);
                }
                @Override public void onEvent(int t, Bundle b) { }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, interim)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        if (lang != null && !lang.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        speech.startListening(i);
    }

    /** What the page may ask of the app (native.js). It answers the app's own page only. */
    final class Bridge {
        private boolean allowed() {
            return ours(pageUrl);
        }

        @JavascriptInterface
        public String version() {
            return versionName();
        }

        // «Claude مديرك» (29 Dec 2026): the code pasted in the settings ("" stops it), and the one this phone listens to
        @JavascriptInterface
        public void claudeCode(String code) {
            if (!allowed()) return;
            String c = code == null ? "" : code.trim();
            if (!c.isEmpty() && !c.matches("[A-Za-z0-9_-]{16,64}")) return;
            ClaudeMsg.listen(MainActivity.this, c);
        }

        // a test build only (GitHub's check, android/ci-claude.sh): a message from Claude as it comes
        @JavascriptInterface
        public void claudeTest(String json) {
            if (!allowed() || (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0) return;
            try {
                JSONObject o = new JSONObject(json);
                java.util.Map<String, String> m = new java.util.HashMap<>();
                for (java.util.Iterator<String> it = o.keys(); it.hasNext(); ) { String k = it.next(); m.put(k, o.optString(k)); }
                ClaudeMsg.take(MainActivity.this, m);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public String claudeCodeNow() {
            return allowed() ? Store.claudeCode(MainActivity.this) : "";
        }

        @JavascriptInterface
        public void saveFile(String name, String mime, String b64) {
            if (!allowed()) return;
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            String n = clean(name);
            runOnUiThread(() -> save(n, mimeOf(n, mime), data));
        }

        @JavascriptInterface
        public void shareFile(String name, String mime, String b64, String title) {
            if (!allowed()) return;
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            String n = clean(name);
            runOnUiThread(() -> MainActivity.this.shareFile(n, mimeOf(n, mime), data, title));
        }

        @JavascriptInterface
        public void shareText(String text, String title) {
            if (!allowed()) return;
            runOnUiThread(() -> MainActivity.this.shareText(text, title));
        }

        @JavascriptInterface
        public void print(String title) {
            if (!allowed()) return;
            runOnUiThread(() -> printPage(title));
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (!allowed() || url == null) return;
            runOnUiThread(() -> leave(Uri.parse(url)));
        }

        @JavascriptInterface
        public void copy(String text) {
            if (!allowed()) return;
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText(NAME, text == null ? "" : text));
            });
        }

        /** v276 «الأخضر فوق يبقى»: the phone's top bar (clock, battery) black while the reader is on «أسود»; "" brings back the app's green */
        @JavascriptInterface
        public void statusBar(String color) {
            if (!allowed()) return;
            runOnUiThread(() -> {
                int c = getResources().getColor(R.color.brand, null);
                if (color != null && color.matches("#[0-9A-Fa-f]{6}")) c = android.graphics.Color.parseColor(color);
                getWindow().setStatusBarColor(c);
            });
        }

        @JavascriptInterface
        public void keepAwake(boolean on) {
            if (!allowed()) return;
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface
        public void vibrate(String pattern) {
            if (!allowed() || pattern == null) return;
            String[] parts = pattern.replaceAll("[\\[\\]\\s]", "").split(",");
            long[] p = new long[parts.length];
            int n = 0;
            for (String x : parts) {
                try {
                    p[n++] = Math.max(0, Math.min(10000, Long.parseLong(x)));
                } catch (NumberFormatException e) {
                    n--;
                }
            }
            long[] q = new long[Math.max(0, n)];
            System.arraycopy(p, 0, q, 0, q.length);
            runOnUiThread(() -> MainActivity.this.vibrate(q));
        }

        @JavascriptInterface
        public void exit() {
            if (!allowed()) return;
            runOnUiThread(() -> moveTaskToBack(true));
        }

        // ---- v113: notifications, alarms, what happened while the page was closed, dictation ----
        @JavascriptInterface
        public void notify(String json) {
            if (!allowed() || json == null) return;
            try {
                Notifs.post(MainActivity.this, new JSONObject(json));
            } catch (JSONException ignored) {
            }
        }

        @JavascriptInterface
        public void closeNotify(String tag) {
            if (!allowed() || tag == null) return;
            Notifs.cancel(MainActivity.this, tag);
            if (tag.contains("|")) Alarms.cancelQuiet(MainActivity.this, tag);
        }

        @JavascriptInterface
        public String notifPermission() {
            return notifState();
        }

        // v121: may a reminder's alarm come up on the whole screen («ok»), or did the phone take that from the app («denied»)?
        @JavascriptInterface
        public String fsiState() {
            return Build.VERSION.SDK_INT < 34 || Notifs.nm(MainActivity.this).canUseFullScreenIntent() ? "ok" : "denied";
        }

        // …and the phone's page where it is given back
        @JavascriptInterface
        public void fsiSettings() {
            if (!allowed() || Build.VERSION.SDK_INT < 34) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "افتح إعدادات الجوال ← التطبيقات ← الوعي الشخصي", Toast.LENGTH_LONG).show();
                }
            });
        }

        // v297: a reminder's alarm is always rung here, its window over the screen, the page in sight too (it was the
        // page's own bar there, behind any window open in it): the page asks this before leaving them to the app
        @JavascriptInterface
        public boolean remWindow() {
            return true;
        }

        // v124: may a reminder's alarm come up over whatever is open («ok»), or not yet given («denied»)?
        @JavascriptInterface
        public String overlayState() {
            return Notifs.overApps(MainActivity.this) ? "ok" : "denied";
        }

        // v152: «يوتيوب» in «المزيد»: YouTube, its ads blocked (v160: over the app's page in a WebView of its own, YtPanel,
        // no bridge there; made whole again if it is small)
        @JavascriptInterface
        public void openYoutube() {
            if (!allowed()) return;
            runOnUiThread(() -> yt.open());
        }

        // v294: the page's ▶ bubble while a video plays behind the app's page (JSON {t, icon}); a tap shows it, a long
        // press stops it (as the floating ▶ did)
        @JavascriptInterface
        public String ytNow() {
            if (!allowed()) return "null";
            final String[] r = { "null" };
            final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
            runOnUiThread(() -> { try { r[0] = yt.now(); } finally { done.countDown(); } });
            try { done.await(500, java.util.concurrent.TimeUnit.MILLISECONDS); } catch (InterruptedException e) {}
            return r[0];
        }

        @JavascriptInterface
        public void ytResume() {
            if (!allowed()) return;
            runOnUiThread(() -> yt.showAgain());
        }

        @JavascriptInterface
        public void ytClose() {
            if (!allowed()) return;
            runOnUiThread(() -> yt.close());
        }

        // v166: «تويتر» in «المزيد»: Twitter over the app's page in a WebView of its own (XPanel), no bridge there
        @JavascriptInterface
        public void openX() {
            if (!allowed()) return;
            runOnUiThread(() -> xp.open());
        }

        // …and the phone's page where «الظهور فوق التطبيقات الأخرى» is given to this app
        @JavascriptInterface
        public void overlaySettings() {
            if (!allowed()) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "افتح إعدادات الجوال ← التطبيقات ← الوعي الشخصي ← الظهور فوق التطبيقات الأخرى", Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void requestNotif() {
            if (!allowed()) return;
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    Store.setFlag(MainActivity.this, "askedNotif");
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
                } else emitPerm();
            });
        }

        @JavascriptInterface
        public void setAlarms(String json) {
            if (!allowed() || json == null) return;
            try {
                Alarms.set(MainActivity.this, new JSONObject(json));
            } catch (JSONException ignored) {
            }
        }

        // v116: the widget «اليوم»: today's and tomorrow's lists (native.js sendWidget)
        @JavascriptInterface
        public void setWidget(String json) {
            if (!allowed() || json == null) return;
            try {
                Store.setWidget(MainActivity.this, new JSONObject(json));
                Plan.pageSent(MainActivity.this);
                TodayWidget.refresh(MainActivity.this);
            } catch (JSONException ignored) {
            }
        }

        // v176: the widget «فوائد الكتب»: every book with its benefits (native.js sendBens)
        @JavascriptInterface
        public void setBens(String json) {
            if (!allowed() || json == null) return;
            Store.setBens(MainActivity.this, json);
            BenWidget.refresh(MainActivity.this);
        }

        @JavascriptInterface
        public String takePending() {
            if (!allowed()) return "[]";
            pageReady = true;
            return Store.takePending(MainActivity.this);
        }

        @JavascriptInterface
        public void speechStart(String lang, boolean interim) {
            if (!allowed()) return;
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    speechWait = new String[]{lang, interim ? "1" : "0"};
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_SPEECH);
                } else listen(lang, interim);
            });
        }

        @JavascriptInterface
        public void speechStop() {
            runOnUiThread(() -> { if (speech != null) speech.stopListening(); });
        }

        @JavascriptInterface
        public void speechAbort() {
            runOnUiThread(() -> {
                if (speech != null) speech.cancel();
                speechEvent("end", null, false, null);
            });
        }

        @JavascriptInterface
        public void toast(String text) {
            if (!allowed()) return;
            runOnUiThread(() -> MainActivity.this.toast(text == null ? "" : text));
        }
    }
}
