package app.mohanndj.alwaei;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

/**
 * «قل لـClaude» (v320, his request «نافذة أخاطبك بها للتذكيرات… في الشاشة الرئيسية» and choice «أ: نعم، ابنه وانشره»
 * after the picture): the window the home-screen widget opens. The phone listens, his words are written as heard, and
 * the app's own page (hidden, ?say=1, reading the data and never writing it) reads them as the quick add does: the
 * reminder and when it rings. «اضبطه» sets its alarms in the phone's alarm clock now, and the reminder goes to
 * «التذكيرات» when the page runs (as Claude's do). Nothing leaves the phone.
 */
public class SayActivity extends Activity {
    private static final int TEAL = 0xFF0F766E, REQ_MIC = 42;
    private final Handler h = new Handler(Looper.getMainLooper());
    private SpeechRecognizer speech;
    private boolean hearingOn, ready, closing, old;
    private String said = "", hearing = "", readFor = "";
    private JSONObject got;
    private EditText words;
    private TextView state, when;
    private Button set;
    private WebView page;

    private float dp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        int pad = (int) dp(22);
        int cardW = Math.min(getResources().getDisplayMetrics().widthPixels - (int) dp(32), (int) dp(440));
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        GradientDrawable card = new GradientDrawable();
        card.setColor(Color.WHITE);
        card.setCornerRadius(dp(24));
        root.setBackground(card);
        root.setPadding(pad, pad, pad, pad);

        TextView head = new TextView(this);
        head.setText("🎙 قل لـClaude");
        head.setTextColor(TEAL);
        head.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        head.setTypeface(Typeface.DEFAULT_BOLD);
        head.setGravity(Gravity.START);
        root.addView(head, full());

        state = new TextView(this);
        state.setTextColor(0xFF6B7280);
        state.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        state.setGravity(Gravity.START);
        state.setPadding(0, (int) dp(8), 0, 0);
        root.addView(state, full());

        words = new EditText(this);
        words.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        words.setTextColor(0xFF1F2937);
        words.setTypeface(Typeface.DEFAULT_BOLD);
        words.setGravity(Gravity.START | Gravity.TOP);
        words.setTextDirection(View.TEXT_DIRECTION_RTL);
        words.setMinLines(2);
        words.setMaxLines(5);
        words.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        words.setContentDescription("ما قلته");
        GradientDrawable wb = new GradientDrawable();
        wb.setCornerRadius(dp(12));
        wb.setStroke((int) dp(2), 0xFFCBD5E1);
        words.setBackground(wb);
        words.setPadding((int) dp(10), (int) dp(8), (int) dp(10), (int) dp(8));
        LinearLayout.LayoutParams wp = full();
        wp.topMargin = (int) dp(8);
        root.addView(words, wp);
        words.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void onTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void afterTextChanged(Editable e) {
                h.removeCallbacks(readSoon);
                h.postDelayed(readSoon, 350);
            }
        });

        // when it rings, as the page read it (an amber box, as in the picture)
        when = new TextView(this);
        when.setTextColor(0xFF78350F);
        when.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        when.setTypeface(Typeface.DEFAULT_BOLD);
        when.setLineSpacing(0, 1.2f);
        when.setGravity(Gravity.START);
        GradientDrawable ib = new GradientDrawable();
        ib.setColor(0xFFFEF3C7);
        ib.setCornerRadius(dp(14));
        when.setBackground(ib);
        when.setPadding((int) dp(14), (int) dp(10), (int) dp(14), (int) dp(10));
        when.setVisibility(View.GONE);
        LinearLayout.LayoutParams ip = full();
        ip.topMargin = (int) dp(10);
        root.addView(when, ip);

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        set = button("اضبطه", true, v -> commit());
        Button again = button("أعد", false, v -> {
            said = "";
            hearing = "";
            words.setText("");
            start();
        });
        row.addView(set, buttonParams(true));
        row.addView(again, buttonParams(false));
        LinearLayout.LayoutParams rp = full();
        rp.topMargin = (int) dp(14);
        root.addView(row, rp);

        setContentView(root);
        getWindow().setLayout(cardW, WindowManager.LayoutParams.WRAP_CONTENT);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        // the app's page, hidden, to read his words (it reads the data alone: ?say=1 draws nothing and saves nothing)
        page = new WebView(this);
        WebSettings s = page.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        page.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView v, String url) {
                v.evaluateJavascript("typeof waiSay==='function'", r -> {
                    ready = "true".equals(r);
                    if (ready) read();
                    else if (!old) {
                        // not the app's page that reads (an older copy): stopped at once, before it does anything more
                        old = true;
                        v.loadUrl("about:blank");
                        read();
                    }
                });
            }
        });
        // (an older copy of the site, still in the phone, would run the whole app here: the app opened once first)
        if (getSharedPreferences("say", MODE_PRIVATE).getInt("v", 0) >= 320) page.loadUrl(MainActivity.BASE + "?say=1");
        else old = true;
        start();
    }

    private LinearLayout.LayoutParams full() {
        return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    private final Runnable readSoon = this::read;

    // the page reads what is written now: the reminder, its alarms, and a line of when it rings
    private void read() {
        final String t = words.getText().toString().trim();
        if (t.isEmpty()) {
            got = null;
            readFor = "";
            when.setVisibility(View.GONE);
            return;
        }
        if (!ready) {
            when.setText(old ? "افتح «الوعي الشخصي» مرة، ثم عد إلى هنا." : "لحظة…");
            when.setVisibility(View.VISIBLE);
            return;
        }
        page.evaluateJavascript("waiSay(" + JSONObject.quote(t) + ")", r -> {
            if (closing || !t.equals(words.getText().toString().trim())) return;
            try {
                // the page's answer is a string of JSON, itself given as JSON
                String js = new JSONArray("[" + r + "]").optString(0, "");
                got = js.isEmpty() || "null".equals(js) ? null : new JSONObject(js);
            } catch (Exception e) {
                got = null;
            }
            readFor = got == null ? "" : t;
            when.setText(got == null ? "لم أفهم ما يُذكَّر به: أعد بكلام أوضح." : "🔔 " + got.optString("when") + "\n«" + got.optString("text") + "»");
            when.setVisibility(View.VISIBLE);
        });
    }

    private void commit() {
        String t = words.getText().toString().trim();
        if (t.isEmpty()) {
            state.setText("لم أسمع شيئاً: اضغط «أعد» وتكلّم.");
            return;
        }
        if (got == null || !t.equals(readFor)) {
            read();
            state.setText("لحظة، ثم «اضبطه».");
            return;
        }
        quiet();
        try {
            JSONObject r = got.getJSONObject("r");
            JSONArray al = got.optJSONArray("alarms");
            int added = ClaudeMsg.addAlarms(this, al == null ? new JSONArray() : al, false);
            android.util.Log.i("WaiSay", "set " + r.optString("id") + " alarms " + added);
            // kept first, then the page (if open) told to take it, as the widget does: a page paused or frozen by Android
            // loses nothing, nor gets it twice
            Store.addPending(this, new JSONObject().put("type", "say-rem").put("r", r).put("ts", System.currentTimeMillis()));
            MainActivity.pull();
            state.setText(added > 0 ? "ضُبط ✓" : "أُضيف إلى «التذكيرات» ✓");
            state.setTextColor(TEAL);
            set.setEnabled(false);
            closing = true;
            h.postDelayed(this::finish, 1300);
        } catch (Exception e) {
            state.setText("لم يُضبط: أعد المحاولة.");
        }
    }

    // the phone listens (the microphone asked for once)
    private void start() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            state.setText("اسمح للتطبيق بالميكروفون…");
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        hearingOn = true;
        listen();
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (req != REQ_MIC) return;
        if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) start();
        else state.setText("لا ميكروفون: اكتب ما تريد ثم «اضبطه».");
    }

    private void showWords() {
        String t = (said + (hearing.isEmpty() ? "" : (said.isEmpty() ? "" : " ") + hearing)).trim();
        words.setText(t);
        words.setSelection(t.length());
    }

    private static String best(Bundle b) {
        ArrayList<String> r = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() ? "" : r.get(0);
    }

    // his words as heard (as the comment in the alarm's window, v320): a sentence at a time, until a silence
    private void listen() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            state.setText("الإملاء لا يعمل في هذا الجوال: اكتب ما تريد ثم «اضبطه».");
            return;
        }
        said = words.getText().toString().trim();
        hearing = "";
        if (speech == null) {
            speech = SpeechRecognizer.createSpeechRecognizer(this);
            speech.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { state.setText("🎙 تكلّم الآن… مثلاً: ذكّرني أزور الوالدة بعد صلاة العشاء"); }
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
                    boolean had = !hearing.isEmpty();
                    hearing = "";
                    if (!t.isEmpty()) said = (said + " " + t).trim();
                    // (nothing heard: what he wrote meanwhile stays)
                    if (had || !t.isEmpty()) showWords();
                    if (hearingOn && !t.isEmpty()) h.postDelayed(() -> { if (hearingOn) listen(); }, 250);
                    else stopped();
                }
                @Override public void onError(int code) {
                    boolean had = !hearing.isEmpty();
                    hearing = "";
                    if (had) showWords();
                    if (code == SpeechRecognizer.ERROR_NETWORK || code == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) state.setText("الإملاء يحتاج الإنترنت: اكتب ما تريد ثم «اضبطه».");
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
                .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        try {
            speech.startListening(i);
        } catch (Exception e) {
            stopped();
        }
    }

    private void stopped() {
        hearingOn = false;
        state.setText(words.getText().toString().trim().isEmpty() ? "لم أسمع شيئاً: اضغط «أعد» وتكلّم." : "هذا ما سمعته: «اضبطه»، أو «أعد».");
    }

    private void quiet() {
        hearingOn = false;
        if (speech == null) return;
        try {
            speech.destroy();
        } catch (Exception ignored) {
        }
        speech = null;
    }

    @Override
    protected void onDestroy() {
        quiet();
        h.removeCallbacksAndMessages(null);
        if (page != null) page.destroy();
        super.onDestroy();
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
}
