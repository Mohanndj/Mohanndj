package app.mohanndj.alwaei;

import android.app.Activity;
import android.Manifest;
import android.app.KeyguardManager;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.security.MessageDigest;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * A reminder's alarm on the screen (v121, the owner's request: «اجعل الكتابة التي تظهر ثابتة على الشاشة حتى أقوم
 * وألغيها»; v124, his: «أقصد أن يظهر على الشاشة كتنبيهات الجوال نفسها… وليس في القائمة المنسدلة»): a window in the
 * middle of the screen, over whatever is open and over the lock screen, with its hour and its whole text, until
 * «قرأت النص» or «غفوة» is pressed here (each goes as its button on the notification does), or the alarm is answered
 * elsewhere (the notification gone). Opened by the app itself when the alarm rings, if it may show itself over other
 * apps (Notifs.popUp, the permission «الظهور فوق التطبيقات الأخرى»); by the notification's full-screen intent (the
 * phone shows it by itself when the screen is off or locked); and by a tap on the notification.
 */
public class AlarmActivity extends Activity {
    private static final int TEAL = 0xFF0F766E;
    private static final long HOLD_MS = 600;
    private final Handler h = new Handler(Looper.getMainLooper());
    private String tag = "";
    private JSONObject extra = new JSONObject();
    private Button go;
    private static final int REQ_MIC = 41;
    private static final String CC_BOX = "https://firestore.googleapis.com/v1/projects/alwaei-75923/databases/(default)/documents/u/";
    // his comment for Claude, said here (v320): what he said so far, and the part being heard now
    private boolean commenting;
    private SpeechRecognizer speech;
    private String said = "", hearing = "";
    private EditText ccWords;
    private TextView ccState;
    private Button ccSend, ccAgain, ccHold;
    // his ask «أريد التسجيل بالضغط المستمر فقط»: it listens only while the 🎙 button is held
    private boolean holding, muted;

    // answered elsewhere (on the notification, the watch, or in the page): this screen goes too
    private final Runnable watch = new Runnable() {
        @Override
        public void run() {
            if (!commenting && !Notifs.showing(AlarmActivity.this, tag)) {
                // (1 Jan 2027) its notification gone by any way: its spoken words go with it
                Voice.stopFor(tag);
                finish();
                return;
            }
            h.postDelayed(this, 1000);
        }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // a touch beside it does not close it
        setFinishOnTouchOutside(false);
        show(getIntent());
    }

    @Override
    protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        setIntent(in);
        show(in);
    }

    @Override
    protected void onResume() {
        super.onResume();
        h.removeCallbacks(watch);
        h.postDelayed(watch, 1500);
    }

    @Override
    protected void onPause() {
        super.onPause();
        h.removeCallbacks(watch);
    }

    // it stays until answered: «رجوع» does not close it
    @Override
    public void onBackPressed() {
    }

    private float dp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private void show(Intent in) {
        tag = in.getStringExtra("tag") == null ? "" : in.getStringExtra("tag");
        ccBox = null;
        try {
            extra = new JSONObject(in.getStringExtra("extra") == null ? "{}" : in.getStringExtra("extra"));
        } catch (JSONException e) {
            extra = new JSONObject();
        }
        String snooze = in.getStringExtra("snooze");
        if (snooze == null || snooze.isEmpty()) snooze = "غفوة";
        int pad = (int) dp(22);
        // as wide as the screen allows, with a margin (at most that of a phone's own alert)
        int cardW = Math.min(getResources().getDisplayMetrics().widthPixels - (int) dp(32), (int) dp(440));

        // a card in the middle of the screen (the screen behind it dimmed: AlarmTheme)
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        GradientDrawable card = new GradientDrawable();
        card.setColor(Color.WHITE);
        card.setCornerRadius(dp(24));
        root.setBackground(card);
        root.setPadding(pad, pad, pad, pad);

        TextView kicker = new TextView(this);
        kicker.setText(extra.optString("title", "منبه"));
        kicker.setTextColor(TEAL);
        kicker.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        kicker.setTypeface(Typeface.DEFAULT_BOLD);
        kicker.setGravity(Gravity.START);
        root.addView(kicker, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        // its whole text, however long (beyond half the screen it scrolls)
        ScrollView sv = new ScrollView(this);
        TextView text = new TextView(this);
        // v287, his request («رقم سري… لو كان أحد عند الجوال وأنا ماني عنده ما يشوف») and choice «أ»: behind the secret
        // number, «🔒 تذكير» and a box for the number; written right, its text
        String pinHash = Store.alarms(this).optString("pin", "");
        boolean locked = extra.optBoolean("lock") && !pinHash.isEmpty();
        final String full = extra.optString("body", "");
        final String url = extra.optString("url", "");
        go = url.startsWith("https://") || url.startsWith("http://") ? button("↗ افتح", true, v -> openLink(url)) : null;
        text.setText(locked ? "🔒 تذكير" : full);
        text.setTextColor(0xFF1F2937);
        text.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setLineSpacing(0, 1.25f);
        text.setGravity(Gravity.START);
        text.setPadding(0, (int) dp(12), 0, (int) dp(8));
        // his ask (30 Dec 2026, Plan): Claude's plan reminder lists the day's tasks not done; a tap ticks one
        final JSONObject plan = locked ? null : Plan.of(this, tag);
        LinearLayout inner = new LinearLayout(this);
        inner.setOrientation(LinearLayout.VERTICAL);
        inner.addView(text, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        if (plan != null) planRows(inner, text, plan);
        sv.addView(inner, new ScrollView.LayoutParams(ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));
        int most = getResources().getDisplayMetrics().heightPixels / 2;
        inner.measure(View.MeasureSpec.makeMeasureSpec(cardW - 2 * pad, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED);
        LinearLayout.LayoutParams svp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Math.min(most, inner.getMeasuredHeight()));
        root.addView(sv, svp);
        // «Claude مديرك» (29 Dec 2026, as in his picture): the word Claude wrote to inspire him, in an amber box under
        // the text (behind the secret number, once it is written)
        final String insp = extra.optString("insp", "");
        final TextView ins = insp.isEmpty() ? null : new TextView(this);
        if (ins != null) {
            ins.setText("✨ " + insp);
            ins.setTextColor(0xFF78350F);
            ins.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
            ins.setLineSpacing(0, 1.2f);
            ins.setGravity(Gravity.START);
            GradientDrawable ib = new GradientDrawable();
            ib.setColor(0xFFFEF3C7);
            ib.setCornerRadius(dp(14));
            ins.setBackground(ib);
            ins.setPadding((int) dp(14), (int) dp(10), (int) dp(14), (int) dp(10));
            LinearLayout.LayoutParams ip = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            ip.topMargin = (int) dp(6);
            root.addView(ins, ip);
            if (locked) ins.setVisibility(View.GONE);
        }
        if (locked) {
            EditText pin = new EditText(this);
            pin.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
            pin.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
            getWindow().getDecorView().setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            pin.setGravity(Gravity.CENTER);
            pin.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
            pin.setLetterSpacing(0.3f);
            pin.setContentDescription("الرقم السري");
            GradientDrawable pb = new GradientDrawable();
            pb.setCornerRadius(dp(12));
            pb.setStroke((int) dp(2), TEAL);
            pin.setBackground(pb);
            pin.setPadding((int) dp(8), (int) dp(8), (int) dp(8), (int) dp(8));
            pin.addTextChangedListener(new TextWatcher() {
                @Override
                public void beforeTextChanged(CharSequence s, int a, int b, int c) {
                }

                @Override
                public void onTextChanged(CharSequence s, int a, int b, int c) {
                }

                @Override
                public void afterTextChanged(Editable e) {
                    if (e.length() < 4 || !pinHash.equals(hash(e.toString()))) return;
                    text.setText(full);
                    pin.setVisibility(View.GONE);
                    if (go != null) go.setVisibility(View.VISIBLE);
                    if (ins != null) ins.setVisibility(View.VISIBLE);
                    inner.measure(View.MeasureSpec.makeMeasureSpec(cardW - 2 * pad, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED);
                    svp.height = Math.min(most, inner.getMeasuredHeight());
                    sv.setLayoutParams(svp);
                }
            });
            LinearLayout.LayoutParams pp = new LinearLayout.LayoutParams((int) dp(180), LinearLayout.LayoutParams.WRAP_CONTENT);
            pp.gravity = Gravity.CENTER_HORIZONTAL;
            pp.topMargin = (int) dp(4);
            root.addView(pin, pp);
        }

        // his ask (30 Dec 2026): a reminder Claude sent with its words spoken has «↻ أعد سماعه» (as in his picture)
        if (!locked && Voice.has(this, tag)) {
            Button again = button("↻ أعد سماعه", false, v -> Voice.play(this, tag));
            LinearLayout.LayoutParams ap = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            ap.topMargin = (int) dp(10);
            root.addView(again, ap);
            // his report «لم يظهر صوت بالبداية وظهر حين أعدت»: started here if the ring did not start them
            if (!extra.optBoolean("silent") && Store.alarms(this).optBoolean("sound", true)) h.postDelayed(() -> { if (!isFinishing() && !commenting && Notifs.showing(this, tag)) Voice.ensure(this, tag); }, 700);
        }

        if (plan != null) planMute(root);

        // v123, the owner's request: «قرأت النص» and «غفوة» only; v313, his choice after the picture: a reminder with a
        // link has «↗ افتح» first (shown behind the secret number once it is written), which opens it and is «قرأت النص»
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        // his picture (30 Dec 2026): «↗ افتح» has another text baseline, so the row lined the others up on it and
        // pushed them down, cutting their bottom edge; all three are boxes of one height, not lines of text
        row.setBaselineAligned(false);
        if (go != null) {
            row.addView(go, buttonParams(true));
            if (locked) go.setVisibility(View.GONE);
        }
        row.addView(button("قرأت النص", go == null, v -> answer("done")), buttonParams(go == null));
        row.addView(button(snooze, false, v -> answer("snooze")), buttonParams(false));
        // three in a row: a little smaller, so «قرأت النص» stays on one line
        if (go != null) for (int i = 0; i < row.getChildCount(); i++) ((Button) row.getChildAt(i)).setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rp.topMargin = (int) dp(16);
        root.addView(row, rp);
        // v318, his choice «أ: نعم، في النافذة أيضاً»: a reminder from Claude has «🎙 علّق لـClaude» under its buttons;
        // v320, his complaint «إذا ضغطت تسجيل أدخلني إلى التذكيرات في التطبيق» and choice «أ: نعم، ابنه»: it is said
        // and sent here, in this window, without the app: his words as heard (no AI), «أرسله» and «أعد»
        if (extra.optBoolean("cc") && !extra.optString("id").isEmpty()) {
            LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            cp.topMargin = (int) dp(10);
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setVisibility(View.GONE);
            Button cc = button("🎙 علّق لـClaude", false, null);
            cc.setOnClickListener(v -> {
                cc.setVisibility(View.GONE);
                box.setVisibility(View.VISIBLE);
                // his complaint (2 Jan 2027, «ما فيه إرسال للنص»): a long plan list pushed «أرسله» and 🎙 below the
                // screen; the list gets smaller and the window scrolls to them
                fitList(sv);
                showBox(box);
                commentStart();
            });
            ccBox = box;
            root.addView(cc, cp);
            ccState = new TextView(this);
            ccState.setTextColor(TEAL);
            ccState.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            ccState.setTypeface(Typeface.DEFAULT_BOLD);
            ccState.setGravity(Gravity.START);
            box.addView(ccState, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
            ccWords = new EditText(this);
            ccWords.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
            ccWords.setTextColor(0xFF1F2937);
            ccWords.setGravity(Gravity.START | Gravity.TOP);
            ccWords.setTextDirection(View.TEXT_DIRECTION_RTL);
            ccWords.setMinLines(3);
            ccWords.setMaxLines(6);
            ccWords.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
            ccWords.setContentDescription("تعليقك");
            GradientDrawable wb = new GradientDrawable();
            wb.setCornerRadius(dp(12));
            wb.setStroke((int) dp(2), 0xFFCBD5E1);
            ccWords.setBackground(wb);
            ccWords.setPadding((int) dp(10), (int) dp(8), (int) dp(10), (int) dp(8));
            LinearLayout.LayoutParams wp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            wp.topMargin = (int) dp(8);
            box.addView(ccWords, wp);
            LinearLayout crow = new LinearLayout(this);
            crow.setOrientation(LinearLayout.HORIZONTAL);
            crow.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            ccSend = button("أرسله", true, v -> commentSend());
            ccAgain = button("أعد", false, v -> {
                said = "";
                hearing = "";
                ccWords.setText("");
                ccState.setText("اضغط مطوّلاً على 🎙 وتكلّم، وارفع إصبعك حين تنتهي.");
            });
            ccHold = button("🎙 اضغط مطوّلاً وتكلّم", true, null);
            ccHold.setOnTouchListener((v, e) -> {
                int a = e.getActionMasked();
                if (a == MotionEvent.ACTION_DOWN) holdStart();
                else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) holdEnd();
                return true;
            });
            LinearLayout.LayoutParams hp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) dp(64));
            hp.topMargin = (int) dp(10);
            box.addView(ccHold, hp);
            crow.addView(ccSend, buttonParams(true));
            crow.addView(ccAgain, buttonParams(false));
            LinearLayout.LayoutParams crp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            crp.topMargin = (int) dp(12);
            box.addView(crow, crp);
            root.addView(box, cp);
        }
        // the whole card scrolls when it is taller than the screen (a long plan list, the comment box, the keyboard open)
        outer = new ScrollView(this);
        outer.setFillViewport(false);
        outer.setVerticalScrollBarEnabled(false);
        outer.addView(root, new ScrollView.LayoutParams(ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));
        sv.setNestedScrollingEnabled(true);
        setContentView(outer);
        getWindow().setLayout(cardW, WindowManager.LayoutParams.WRAP_CONTENT);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        if (ccWords != null && ccBox != null) {
            ccWords.setOnFocusChangeListener((v, f) -> { if (f && ccBox != null) h.postDelayed(() -> showBox(ccBox), 350); });
            ccWords.setOnClickListener(v -> { if (ccBox != null) h.postDelayed(() -> showBox(ccBox), 350); });
        }
        outer.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (ccBox != null && ccBox.getVisibility() == View.VISIBLE && ccWords != null && ccWords.hasFocus() && (b - t) < (ob - ot)) showBox(ccBox);
        });
    }

    private ScrollView outer;
    private LinearLayout ccBox;

    // the task list at most a quarter of the screen once the comment box is open
    private void fitList(ScrollView sv) {
        int q = getResources().getDisplayMetrics().heightPixels / 4;
        ViewGroup.LayoutParams lp = sv.getLayoutParams();
        if (lp != null && (lp.height > q || lp.height < 0)) { lp.height = q; sv.setLayoutParams(lp); }
    }

    // the comment box with «أرسله» in sight
    private void showBox(View box) {
        if (outer == null) return;
        outer.post(() -> {
            View root = outer.getChildAt(0);
            if (root == null) return;
            int y = box.getBottom() + root.getPaddingBottom() - outer.getHeight();
            if (y > outer.getScrollY()) outer.smoothScrollTo(0, y);
        });
    }

    // his comment: the reminder's sound stops (it would be heard as his words), and the phone listens
    private void commentStart() {
        commenting = true;
        Voice.stop();
        JSONObject a = Store.rang(this, tag);
        if (a != null) Notifs.alarm(this, a, Store.alarms(this), true);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ccState.setText("اسمح للتطبيق بالميكروفون…");
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        ccState.setText("اضغط مطوّلاً على 🎙 وتكلّم، وارفع إصبعك حين تنتهي.");
    }

    private void holdStart() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        holding = true;
        mute(true);
        ccHold.setText("🎙 أسمعك… ارفع إصبعك حين تنتهي");
        listen();
    }

    // released: what was heard so far comes in onResults, and nothing starts again
    private void holdEnd() {
        if (!holding) return;
        holding = false;
        ccHold.setText("🎙 اضغط مطوّلاً وتكلّم");
        h.postDelayed(() -> { if (!holding) mute(false); }, 1500); // whatever the recognizer answers, or not
        if (speech == null) { mute(false); return; }
        try {
            speech.stopListening();
        } catch (Exception e) {
            stopped();
        }
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (req != REQ_MIC) return;
        if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) ccState.setText("اضغط مطوّلاً على 🎙 وتكلّم، وارفع إصبعك حين تنتهي.");
        else ccState.setText("لا ميكروفون: اكتب تعليقك ثم «أرسله».");
    }

    private void showWords() {
        String t = (said + (hearing.isEmpty() ? "" : (said.isEmpty() ? "" : " ") + hearing)).trim();
        ccWords.setText(t);
        ccWords.setSelection(t.length());
    }

    private static String best(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() ? "" : r.get(0);
    }

    // while the button is held: one session (a long silence allowed); if the phone ends it while still held, again
    private void listen() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            ccState.setText("الإملاء لا يعمل في هذا الجوال: اكتب تعليقك ثم «أرسله».");
            mute(false);
            return;
        }
        said = ccWords.getText().toString().trim();
        hearing = "";
        if (speech == null) {
            speech = SpeechRecognizer.createSpeechRecognizer(this);
            speech.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { if (holding) ccState.setText("🎙 تكلّم الآن…"); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float v) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onPartialResults(Bundle b) {
                    String t = best(b);
                    if (!t.isEmpty()) { hearing = t; showWords(); }
                }
                @Override public void onResults(Bundle b) {
                    String t = best(b);
                    hearing = "";
                    if (!t.isEmpty()) said = (said + " " + t).trim();
                    showWords();
                    if (holding) h.postDelayed(() -> { if (holding) listen(); }, 150);
                    else stopped();
                }
                @Override public void onError(int code) {
                    hearing = "";
                    showWords();
                    if (code == SpeechRecognizer.ERROR_NETWORK || code == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) { ccState.setText("الإملاء يحتاج الإنترنت: اكتب تعليقك ثم «أرسله»."); unmuteSoon(); }
                    else if (holding && (code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) h.postDelayed(() -> { if (holding) listen(); }, 150);
                    else stopped();
                }
                @Override public void onEvent(int t, Bundle b) { }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-SA")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 15000L)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 15000L)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 60000L)
                .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        try {
            speech.startListening(i);
        } catch (Exception e) {
            stopped();
        }
    }

    // his complaint «لا يزال يظهر صوت بداية كلامي وانتهائي»: the phone's own listening beeps are muted while he records,
    // and the sound comes back a moment after the last one
    private void mute(boolean on) {
        if (on == muted) return;
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (am == null) return;
        // the media stream only (the system one is tied to the ringer on many phones), and only if he had not muted it
        try {
            if (on && am.isStreamMute(AudioManager.STREAM_MUSIC)) return;
            am.adjustStreamVolume(AudioManager.STREAM_MUSIC, on ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0);
        } catch (Exception ignored) {
        }
        muted = on;
    }

    private void unmuteSoon() {
        h.postDelayed(() -> { if (!holding) mute(false); }, 900);
    }

    private void stopped() {
        unmuteSoon();
        ccState.setText(ccWords.getText().toString().trim().isEmpty() ? "لم أسمع شيئاً: اضغط «أعد» وتكلّم." : "هذا ما سمعته: «أرسله»، أو «أعد».");
    }

    private void quiet() {
        mute(false);
        if (speech == null) return;
        try {
            speech.destroy();
        } catch (Exception ignored) {
        }
        speech = null;
    }

    // to Claude's box in Firestore (as reminders.js ccSend does): his words, the reminder, its text, the time
    private void commentSend() {
        final String text = ccWords.getText().toString().trim();
        if (text.isEmpty()) {
            ccState.setText("قل تعليقك أو اكتبه أولاً.");
            return;
        }
        final String code = Store.claudeCode(this);
        if (!code.matches("[A-Za-z0-9_-]{16,64}")) {
            ccState.setText("الرمز غير ملصوق في الإعدادات.");
            return;
        }
        h.removeCallbacksAndMessages(null);
        quiet();
        ccSend.setEnabled(false);
        ccAgain.setEnabled(false);
        ccHold.setEnabled(false);
        ccState.setText("يُرسل…");
        String rid = extra.optString("id").replaceFirst("^rem:", "").replaceFirst("@.*$", "");
        String rt = extra.optString("body", "");
        if (rt.length() > 500) rt = rt.substring(0, 500);
        final String body;
        try {
            body = new JSONObject().put("fields", new JSONObject()
                    .put("t", new JSONObject().put("stringValue", text.length() > 3900 ? text.substring(0, 3900) : text))
                    .put("r", new JSONObject().put("stringValue", rid))
                    .put("rt", new JSONObject().put("stringValue", rt))
                    .put("at", new JSONObject().put("integerValue", String.valueOf(System.currentTimeMillis())))).toString();
        } catch (JSONException e) {
            return;
        }
        new Thread(() -> {
            boolean ok = false;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(CC_BOX + code + "/c").openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(15000);
                c.setReadTimeout(15000);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (OutputStream o = c.getOutputStream()) {
                    o.write(body.getBytes(StandardCharsets.UTF_8));
                }
                ok = c.getResponseCode() / 100 == 2;
                c.disconnect();
            } catch (Exception ignored) {
            }
            final boolean sent = ok;
            h.post(() -> {
                if (isFinishing()) return;
                if (sent) {
                    ccState.setText("وصل تعليقك إلى Claude ✓");
                    h.postDelayed(() -> answer("done"), 1300);
                } else {
                    ccState.setText("لم يُرسل: تحقق من الإنترنت ثم «أرسله» مرة أخرى.");
                    ccSend.setEnabled(true);
                    ccAgain.setEnabled(true);
                    ccHold.setEnabled(true);
                }
            });
        }).start();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (muted) {
            holding = false;
            mute(false);
        }
    }

    @Override
    protected void onDestroy() {
        quiet();
        super.onDestroy();
    }

    // as the page hashes it (reminders.js remPinOf): «wai-rem:» and the number in Latin digits, SHA-256 in hex
    static String hash(String pin) {
        StringBuilder d = new StringBuilder("wai-rem:");
        for (char ch : pin.trim().toCharArray()) d.append(ch >= '\u0660' && ch <= '\u0669' ? (char) ('0' + ch - '\u0660') : ch >= '\u06F0' && ch <= '\u06F9' ? (char) ('0' + ch - '\u06F0') : ch);
        try {
            byte[] b = MessageDigest.getInstance("SHA-256").digest(d.toString().getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            for (byte x : b) out.append(String.format("%02x", x & 0xff));
            return out.toString();
        } catch (Exception e) {
            return "";
        }
    }

    // the tasks not done of the plan it carries, each with a circle; a tap ticks it in «خطِّط» (as the widget's circle)
    // and it shows struck; a book's reading opens the app (its pages are asked there, as on the widget)
    private void planRows(LinearLayout box, TextView text, JSONObject plan) {
        java.util.List<JSONObject> left = Plan.left(this, plan);
        final String day = plan.optString("day");
        text.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        boolean open = false;
        for (JSONObject x : left) open |= !x.optBoolean("half");
        text.setText(!open ? "أنجزت ما عليك اليوم من خططك." : "باقٍ عليك اليوم من خططك:");
        for (JSONObject x : left) {
            LinearLayout r = new LinearLayout(this);
            r.setOrientation(LinearLayout.HORIZONTAL);
            r.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            r.setGravity(Gravity.CENTER_VERTICAL);
            r.setPadding(0, (int) dp(9), 0, (int) dp(9));
            GradientDrawable line = new GradientDrawable();
            line.setColor(0x00000000);
            r.setBackground(line);
            // the circle fills while a finger is held on the row; full, the task is ticked
            final float[] fill = {0};
            // v334: a task with a minimum: its first hold is its minimum (the circle's right half amber, the row stays),
            // the next its maximum
            final boolean mm = x.optBoolean("m");
            final boolean[] half = {x.optBoolean("half")};
            TextView dot = new TextView(this) {
                private final android.graphics.Paint pie = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);

                @Override
                protected void onDraw(android.graphics.Canvas cv) {
                    if (half[0]) {
                        pie.setColor(AMBER);
                        cv.drawArc(new android.graphics.RectF(0, 0, getWidth(), getHeight()), -90, 180, true, pie);
                    }
                    if (fill[0] > 0) {
                        pie.setColor(TEAL);
                        cv.drawArc(new android.graphics.RectF(0, 0, getWidth(), getHeight()), -90, 360 * fill[0], true, pie);
                    }
                    super.onDraw(cv);
                }
            };
            dot.setGravity(Gravity.CENTER);
            dot.setTextColor(Color.WHITE);
            dot.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            GradientDrawable ring = new GradientDrawable();
            ring.setShape(GradientDrawable.OVAL);
            ring.setStroke((int) dp(2), half[0] ? AMBER_DARK : TEAL);
            dot.setBackground(ring);
            TextView t = new TextView(this);
            t.setText(half[0] ? halfTitle(x.optString("t")) : x.optString("t"));
            t.setTextColor(0xFF1F2937);
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
            t.setGravity(Gravity.START);
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            tp.setMarginStart((int) dp(10));
            r.addView(dot, new LinearLayout.LayoutParams((int) dp(26), (int) dp(26)));
            r.addView(t, tp);
            final boolean tick = x.optBoolean("tick", true);
            r.setContentDescription((tick ? "أنجزت: " : "افتح التطبيق: ") + x.optString("t"));
            if (!tick) r.setOnClickListener(v -> {
                startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                answer("done");
            });
            else {
                // his ask (31 Dec 2026: two tasks ticked by a touch he did not mean): not a tap, but a finger held on
                // the task while its circle fills (as the 🎙 button); lifted, moved or scrolled before: nothing ticked
                final boolean[] done = {false};
                final int slop = android.view.ViewConfiguration.get(this).getScaledTouchSlop();
                final float[] at = {0, 0};
                final android.animation.ValueAnimator[] run = {null};
                Runnable stop = () -> {
                    if (run[0] != null) run[0].cancel();
                    run[0] = null;
                    if (!done[0]) {
                        fill[0] = 0;
                        dot.invalidate();
                    }
                };
                r.setOnTouchListener((v, e) -> {
                    if (done[0]) return true;
                    int a = e.getActionMasked();
                    if (a == MotionEvent.ACTION_DOWN) {
                        at[0] = e.getX();
                        at[1] = e.getY();
                        android.animation.ValueAnimator va = android.animation.ValueAnimator.ofFloat(0f, 1f).setDuration(HOLD_MS);
                        va.addUpdateListener(an -> {
                            fill[0] = (float) an.getAnimatedValue();
                            dot.invalidate();
                        });
                        va.addListener(new android.animation.AnimatorListenerAdapter() {
                            private boolean off;

                            @Override
                            public void onAnimationCancel(android.animation.Animator an) {
                                off = true;
                            }

                            @Override
                            public void onAnimationEnd(android.animation.Animator an) {
                                if (off || done[0]) return;
                                fill[0] = 0;
                                if (mm && !half[0]) {
                                    // its minimum: the row stays, half amber, for its maximum
                                    half[0] = true;
                                    Plan.tick(AlarmActivity.this, day, x.optString("id"), 1);
                                    ring.setStroke((int) dp(2), AMBER_DARK);
                                    t.setText(halfTitle(x.optString("t")));
                                    dot.invalidate();
                                    r.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
                                    return;
                                }
                                done[0] = true;
                                half[0] = false;
                                Plan.tick(AlarmActivity.this, day, x.optString("id"), mm ? 2 : 0);
                                ring.setColor(TEAL);
                                dot.setText("✓");
                                dot.invalidate();
                                t.setTextColor(0xFF9CA3AF);
                                t.setPaintFlags(t.getPaintFlags() | android.graphics.Paint.STRIKE_THRU_TEXT_FLAG);
                                r.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
                            }
                        });
                        run[0] = va;
                        va.start();
                    } else if (a == MotionEvent.ACTION_MOVE) {
                        if (Math.abs(e.getX() - at[0]) > slop || Math.abs(e.getY() - at[1]) > slop) stop.run();
                    } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) stop.run();
                    return true;
                });
            }
            box.addView(r, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        }
        boolean any = false, mms = false;
        for (JSONObject x : left) { any |= x.optBoolean("tick", true); mms |= x.optBoolean("m"); }
        if (any) {
            TextView tip = new TextView(this);
            tip.setText("اضغط على المهمة مطوّلاً حتى تمتلئ دائرتها لتشطبها. اللمسة العابرة لا تشطب."
                    + (mms ? "\nوالتي لها حد أدنى: الضغطة الأولى لحدها الأدنى فيمتلئ نصف دائرتها، والثانية للأعلى." : ""));
            tip.setTextColor(0xFF6B7280);
            tip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            tip.setGravity(Gravity.START);
            tip.setPadding((int) dp(10), (int) dp(6), (int) dp(10), (int) dp(6));
            GradientDrawable tb = new GradientDrawable();
            tb.setCornerRadius(dp(10));
            tb.setColor(0xFFF3F4F6);
            tip.setBackground(tb);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.topMargin = (int) dp(6);
            box.addView(tip, lp);
        }
    }

    private static final int AMBER = 0xFFF59E0B, AMBER_DARK = 0xFFD97706;

    /** v334: a task whose minimum is reached: its name, then «✓ بلغت الحد الأدنى» small in amber. */
    private CharSequence halfTitle(String name) {
        String sub = "✓ بلغت الحد الأدنى";
        android.text.SpannableString sp = new android.text.SpannableString(name + "\n" + sub);
        int a = name.length() + 1;
        sp.setSpan(new android.text.style.RelativeSizeSpan(0.75f), a, sp.length(), 0);
        sp.setSpan(new android.text.style.ForegroundColorSpan(0xFF92400E), a, sp.length(), 0);
        return sp;
    }

    // «بلا صوت» for the next one, two or three plan reminders (his words: «لتذكير قادم أو تذكيرين أو 3» «وحد أقصى 3»);
    // they still show at their times. Pressed again: undone
    private void planMute(LinearLayout root) {
        TextView label = new TextView(this);
        label.setTextColor(0xFF4B5563);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        label.setGravity(Gravity.START);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = (int) dp(12);
        root.addView(label, lp);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        row.setBaselineAligned(false);
        String[] names = {"القادم", "القادمان", "٣ قادمة"};
        Button[] bs = new Button[3];
        Runnable paint = () -> {
            int n = Plan.muted(this);
            label.setText(n == 0 ? "🔕 بلا صوت للتذكيرات:" : n == 1 ? "🔕 التذكير القادم بلا صوت ✓" : n == 2 ? "🔕 التذكيران القادمان بلا صوت ✓" : "🔕 ٣ تذكيرات قادمة بلا صوت ✓");
            for (int i = 0; i < 3; i++) {
                GradientDrawable bg = new GradientDrawable();
                bg.setCornerRadius(dp(12));
                bg.setColor(n == i + 1 ? TEAL : 0xFFE6F4F1);
                bs[i].setBackground(bg);
                bs[i].setTextColor(n == i + 1 ? Color.WHITE : TEAL);
            }
        };
        for (int i = 0; i < 3; i++) {
            final int n = i + 1;
            Button b = button(names[i], false, v -> {
                Plan.mute(this, Plan.muted(this) == n ? 0 : n);
                Voice.stop();
                paint.run();
            });
            b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            bs[i] = b;
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, (int) dp(44), 1f);
            if (i > 0) p.setMarginStart((int) dp(8));
            row.addView(b, p);
        }
        paint.run();
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rp.topMargin = (int) dp(6);
        root.addView(row, rp);
    }

    private LinearLayout.LayoutParams buttonParams(boolean first) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, (int) dp(52), 1f);
        if (!first) p.setMarginStart((int) dp(10));
        return p;
    }

    private Button button(String label, boolean main, View.OnClickListener on) {
        Button bt = new Button(this);
        bt.setText(label);
        bt.setAllCaps(false);
        bt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        bt.setTypeface(Typeface.DEFAULT_BOLD);
        bt.setTextColor(main ? Color.WHITE : TEAL);
        bt.setStateListAnimator(null);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        if (main) bg.setColor(TEAL);
        else {
            bg.setColor(0x00000000);
            bg.setStroke((int) dp(2), TEAL);
        }
        bt.setBackground(bg);
        bt.setContentDescription(label);
        bt.setOnClickListener(on);
        return bt;
    }

    // its link in its app or the browser; over the lock screen the phone asks to be unlocked first
    private void openLink(String url) {
        KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (km != null && km.isKeyguardLocked()) {
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    launch(url);
                }
            });
            return;
        }
        launch(url);
    }

    private void launch(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception ignored) {
        }
        answer("done");
    }

    // as its button on the notification: to AlarmReceiver (the page now if it is open, else when it opens)
    private void answer(String action) {
        Voice.stop();
        commenting = false;
        holding = false;
        quiet();
        h.removeCallbacks(watch);
        if (!tag.isEmpty()) sendBroadcast(Notifs.actionIntent(this, Notifs.ACT, tag, action, extra));
        finish();
    }
}
