package app.mohanndj.alwaei;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * His ask (30 Dec 2026), after the half-hourly reminder of what is left of his plans: «تجعل النافذة تلك تتضمن جميع المهام
 * اليومية فإذا ضغطت على واحد منها خلاص يزول، ويتعدل من تلقاء نفسه في التذكير الذي بعده»، and his choice «أ: نعم، ابنها
 * وانشرها» after the picture. Claude's plan reminder carries the day's tasks of «خطِّط» ({day, items: [{id, t}]}), each
 * with its words spoken apart; its window lists those not done, a tap ticks one (as the widget «اليوم» does: in the page
 * now or when it opens), and the next ring speaks only what is left. A task is done if it was ticked here, or the page's
 * list of the day (sent for the widget after every save) no longer has it. And «كتم ساعة | ساعتين | ٣ ساعات» (his ask
 * the same evening), then «أريد أنه يكون تطلع في مواعيدها، بس بدون صوت… لتذكير قادم أو تذكيرين أو 3» «وحد أقصى 3»:
 * the next 1–3 plan reminders show at their times without a sound.
 */
final class Plan {
    private Plan() {
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("wai-plan", Context.MODE_PRIVATE);
    }

    /** Kept when the reminder arrives (its id: the reminder's). */
    static synchronized void keep(Context c, String rid, JSONObject plan) {
        if (rid.isEmpty() || plan == null || plan.optJSONArray("items") == null) return;
        SharedPreferences.Editor e = prefs(c).edit().putString("p:" + rid, plan.toString());
        // plans of other days go
        String day = plan.optString("day");
        for (String k : prefs(c).getAll().keySet()) {
            if (!k.startsWith("p:") && !k.startsWith("d:")) continue;
            try {
                String d = k.startsWith("d:") ? k.substring(2) : new JSONObject(prefs(c).getString(k, "{}")).optString("day");
                if (d.compareTo(day) < 0) e.remove(k);
            } catch (JSONException ex) {
                e.remove(k);
            }
        }
        e.apply();
        flush(c);
    }

    static synchronized JSONObject of(Context c, String key) {
        String rid = Voice.idOf(key);
        if (rid.isEmpty()) return null;
        try {
            String s = prefs(c).getString("p:" + rid, "");
            return s.isEmpty() ? null : new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    /**
     * The page sent its true lists of the days (after it took the window's ticks). A tick kept here goes when the page
     * says it is undone (31 Dec 2026: two ticked by a touch he did not mean, then unticked by Claude, stayed out of the
     * window all day): its task back in the day's list not counted, or counted at none. A goal counted that the tick
     * moved (in the list with some count) stays out of the window that day, as he asked of a tap («خلاص يزول»).
     */
    static synchronized void pageSent(Context c) {
        JSONObject days = Store.widget(c).optJSONObject("days");
        SharedPreferences.Editor e = prefs(c).edit();
        for (java.util.Map.Entry<String, ?> en : prefs(c).getAll().entrySet()) {
            String k = en.getKey();
            if (!k.startsWith("d:")) continue;
            String day = k.substring(2);
            JSONObject d = days == null ? null : days.optJSONObject(day);
            JSONArray items = d == null ? null : d.optJSONArray("items");
            if (items == null) continue;
            StringBuilder keep = new StringBuilder();
            for (String id : String.valueOf(en.getValue()).split(",")) {
                if (id.isEmpty()) continue;
                // (a tick of a task's minimum is kept as «<id>~1»)
                String tid = id.endsWith("~1") ? id.substring(0, id.length() - 2) : id;
                JSONObject x = null;
                for (int i = 0; i < items.length(); i++) {
                    JSONObject y = items.optJSONObject(i);
                    if (y != null && tid.equals(y.optString("id"))) x = y;
                }
                boolean undone = x != null && (x.optInt("of") <= 0 || x.optInt("n") <= 0);
                if (!undone) keep.append(keep.length() == 0 ? "" : ",").append(id);
            }
            if (keep.length() == 0) e.remove(k);
            else e.putString(k, keep.toString());
        }
        e.apply();
    }

    private static boolean tickedHere(Context c, String day, String id) {
        return ("," + prefs(c).getString("d:" + day, "") + ",").contains("," + id + ",");
    }

    /** v334: its minimum ticked here (kept as «<id>~1»), its maximum or the whole task not yet. */
    private static boolean minHere(Context c, String day, String id) {
        return tickedHere(c, day, id + "~1");
    }

    /** v334: in the page's list of the day of tasks whose minimum is reached and not their maximum. */
    private static boolean inHalf(Context c, String day, String id) {
        JSONObject days = Store.widget(c).optJSONObject("days"), d = days == null ? null : days.optJSONObject(day);
        JSONArray half = d == null ? null : d.optJSONArray("half");
        if (half == null) return false;
        for (int i = 0; i < half.length(); i++) {
            JSONObject x = half.optJSONObject(i);
            if (x != null && id.equals(x.optString("id"))) return true;
        }
        return false;
    }

    /** The page's item of that task in its list of the day, or null if not there; "none": no list of that day. */
    private static JSONObject inDay(Context c, String day, String id, boolean[] none) {
        JSONObject days = Store.widget(c).optJSONObject("days"), d = days == null ? null : days.optJSONObject(day);
        JSONArray items = d == null ? null : d.optJSONArray("items");
        if (items == null) { none[0] = true; return null; }
        for (int i = 0; i < items.length(); i++) {
            JSONObject x = items.optJSONObject(i);
            if (x != null && id.equals(x.optString("id"))) return x;
        }
        return null;
    }

    /**
     * Its items not done yet, in its order: each {i (its place: its words), id, t, tick, m, half}. v334 (his choice
     * «الطريقة الثانية»): a task with a minimum (m) whose minimum is reached and not its maximum stays here, half (its
     * circle half amber, not spoken), and a hold raises it to its maximum.
     */
    static List<JSONObject> left(Context c, JSONObject plan) {
        List<JSONObject> out = new ArrayList<>();
        String day = plan.optString("day");
        JSONArray items = plan.optJSONArray("items");
        if (items == null) return out;
        for (int i = 0; i < items.length(); i++) {
            JSONObject x = items.optJSONObject(i);
            if (x == null) continue;
            String id = x.optString("id");
            if (tickedHere(c, day, id)) continue;
            boolean[] none = {false};
            JSONObject w = inDay(c, day, id, none);
            boolean half = minHere(c, day, id);
            if (none[0]) half |= x.optBoolean("h");
            else if (w == null) {
                // the page's own word wins: neither left nor half there (its maximum, or its minimum taken away) = done
                if (!inHalf(c, day, id)) continue;
                half = true;
            }
            try {
                out.add(new JSONObject().put("i", i).put("id", id).put("t", x.optString("t"))
                        .put("tick", w == null || w.optBoolean("tick", true))
                        .put("m", x.optBoolean("m") || half).put("half", half));
            } catch (JSONException ignored) {
            }
        }
        return out;
    }

    /** A tap in its window: done here, and in the page (now, or when it opens), as the widget's circle. */
    static void tick(Context c, String day, String id) {
        tick(c, day, id, 0);
    }

    /** v334: lv 1 a task's minimum (it stays in the window, half), lv 2 its maximum; 0 a task with none. */
    static void tick(Context c, String day, String id, int lv) {
        String mark = lv == 1 ? id + "~1" : id;
        synchronized (Plan.class) {
            String s = prefs(c).getString("d:" + day, "");
            prefs(c).edit().putString("d:" + day, s.isEmpty() ? mark : s + "," + mark).apply();
        }
        Store.widgetTick(c, day, id);
        if (lv == 1) Store.widgetHalf(c, day, id);
        TodayWidget.refresh(c);
        try {
            JSONObject ev = new JSONObject().put("type", "widget").put("id", id).put("day", day).put("ts", System.currentTimeMillis());
            if (lv > 0) ev.put("lv", lv);
            Store.addPending(c, ev);
        } catch (JSONException ignored) {
        }
        MainActivity.pull();
        tell(c, day, mark);
    }

    private static final String BOX = "https://firestore.googleapis.com/v1/projects/alwaei-75923/databases/(default)/documents/u/";

    /**
     * His ask (31 Dec 2026): a tick in the window reached his data only when he opened the app, so the next plan reminder,
     * written from his data, still named it; «ارسالها فورا». The tick (its day and task id, no words) goes at once to
     * Claude's box u/<code>/k, which Claude reads before writing the next reminder; his data is untouched (the page takes
     * the tick when it opens, as before). Without internet it waits here and goes with the next tick or reminder.
     */
    static void tell(Context c, String day, String id) {
        final Context a = c.getApplicationContext();
        synchronized (Plan.class) {
            String q = prefs(a).getString("kq", "");
            String one = day + "|" + id + "|" + System.currentTimeMillis();
            prefs(a).edit().putString("kq", q.isEmpty() ? one : q + "," + one).apply();
        }
        flush(a);
    }

    static void flush(Context c) {
        final Context a = c.getApplicationContext();
        final String code = Store.claudeCode(a);
        if (!code.matches("[A-Za-z0-9_-]{16,64}")) return;
        final String q;
        synchronized (Plan.class) {
            q = prefs(a).getString("kq", "");
        }
        if (q.isEmpty()) return;
        new Thread(() -> {
            List<String> sent = new ArrayList<>();
            for (String one : q.split(",")) {
                String[] p = one.split("\\|");
                if (p.length != 3) { sent.add(one); continue; }
                try {
                    String body = new JSONObject().put("fields", new JSONObject()
                            .put("d", new JSONObject().put("stringValue", p[0]))
                            .put("i", new JSONObject().put("stringValue", p[1]))
                            .put("at", new JSONObject().put("integerValue", p[2]))).toString();
                    java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(BOX + code + "/k").openConnection();
                    h.setRequestMethod("POST");
                    h.setConnectTimeout(15000);
                    h.setReadTimeout(15000);
                    h.setDoOutput(true);
                    h.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    try (java.io.OutputStream o = h.getOutputStream()) {
                        o.write(body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    }
                    int r = h.getResponseCode();
                    h.disconnect();
                    if (r / 100 == 2 || r / 100 == 4) sent.add(one);  // a refusal is not retried for ever
                } catch (Exception e) {
                    break;
                }
            }
            synchronized (Plan.class) {
                List<String> rest = new ArrayList<>();
                for (String one : prefs(a).getString("kq", "").split(",")) if (!one.isEmpty() && !sent.contains(one)) rest.add(one);
                prefs(a).edit().putString("kq", android.text.TextUtils.join(",", rest)).apply();
            }
        }).start();
    }

    static synchronized void mute(Context c, int n) {
        prefs(c).edit().putInt("mute", Math.max(0, Math.min(3, n))).apply();
    }

    static synchronized int muted(Context c) {
        return prefs(c).getInt("mute", 0);
    }

    /** A plan reminder rings: true if it comes without a sound (one of those muted, counted off). */
    static synchronized boolean takeMute(Context c) {
        int n = prefs(c).getInt("mute", 0);
        if (n <= 0) return false;
        prefs(c).edit().putInt("mute", n - 1).apply();
        return true;
    }
}
