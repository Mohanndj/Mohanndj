package app.mohanndj.alwaei.tv;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The TV app's settings (2026-12-25), the owner: «واجعل ذلك خيارا عاما ألغيه من الاعدادات» (what keeps the speech and
 * lessens the music, yt_music.js). Opened from its own tile among the TV's apps, the remote's «menu», or «back» on
 * YouTube's first page.
 * It is off unless he turns it on: on his TV, with music as loud as the speaker, the speech came out chopped («سيئ، كله
 * تقطيع»), a softer one was no use to him («ما ينفع»), and he chose «أ: أبقها مطفأة أصلاً» (he turns it on for the videos
 * whose music is quiet). The choice is kept under a new name, so that the TV where it was on as it came starts off too.
 */
public class SettingsActivity extends Activity {
    static final String PREFS = "wai", MUSIC = "music_on";

    static boolean music(Context c) {
        return c.getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(MUSIC, false);
    }

    private Button toggle;
    private TextView state;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#0B1F1D"));
        box.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        int pad = (int) (48 * dp);
        box.setPadding(pad, pad, pad, pad);
        TextView title = new TextView(this);
        title.setText("إعدادات يوتيوب الهادئ");
        title.setTextColor(Color.WHITE);
        title.setTextSize(30);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        box.addView(title);
        state = new TextView(this);
        state.setTextColor(Color.parseColor("#B7D4CF"));
        state.setTextSize(18);
        state.setGravity(Gravity.CENTER);
        state.setPadding(0, (int) (18 * dp), 0, (int) (28 * dp));
        box.addView(state);
        toggle = new Button(this);
        toggle.setTextSize(22);
        toggle.setAllCaps(false);
        toggle.setTextColor(Color.WHITE);
        int h = (int) (22 * dp), v = (int) (14 * dp);
        toggle.setPadding(h, v, h, v);
        toggle.setOnClickListener(x -> {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(MUSIC, !music(this)).apply();
            show();
        });
        toggle.setOnFocusChangeListener((x, f) -> show());
        box.addView(toggle, new LinearLayout.LayoutParams((int) (440 * dp), LinearLayout.LayoutParams.WRAP_CONTENT));
        TextView note = new TextView(this);
        note.setText("اضغط «موافق» في الريموت للتبديل، و«رجوع» للخروج.\nوفي صفحة المقطع: ضغطة مطوّلة على «رجوع» تبدّله.");
        note.setTextColor(Color.parseColor("#7FA39D"));
        note.setTextSize(15);
        note.setGravity(Gravity.CENTER);
        note.setPadding(0, (int) (24 * dp), 0, 0);
        box.addView(note);
        setContentView(box);
        show();
        toggle.requestFocus();
    }

    private void show() {
        boolean on = music(this);
        toggle.setText(on ? "تخفيف الموسيقى: يعمل ✓" : "تخفيف الموسيقى: مطفأ");
        state.setText(on ? "يعزل الكلام ويخفّف الموسيقى في كل مقطع.\nينفع حين تكون الموسيقى أهدأ من الكلام، وقد يتقطّع الكلام حين تعلو الموسيقى."
                : "صوت المقاطع كما هو، بلا تخفيف.\nشغّله للمقاطع التي موسيقاها أهدأ من الكلام.");
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(18 * getResources().getDisplayMetrics().density);
        bg.setColor(Color.parseColor(on ? "#0F766E" : "#3A4745"));
        if (toggle.hasFocus()) bg.setStroke((int) (4 * getResources().getDisplayMetrics().density), Color.WHITE);
        toggle.setBackground(bg);
    }
}
