package app.mohanndj.alwaei;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the app keeps apart from the page (v113): what happened while the page was closed (an alarm rang, «تمت» or
 * «غفوة» pressed, a button of the timer), for the page to apply when it opens; and the alarms the page asked for, with
 * their tone, so they ring on time though the app is closed, and again after the phone restarts.
 */
final class Store {
    private Store() {
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("wai", Context.MODE_PRIVATE);
    }

    static synchronized void addPending(Context c, JSONObject ev) {
        try {
            JSONArray a = new JSONArray(prefs(c).getString("pending", "[]"));
            a.put(ev);
            JSONArray keep = new JSONArray();
            for (int i = Math.max(0, a.length() - 200); i < a.length(); i++) keep.put(a.get(i));
            prefs(c).edit().putString("pending", keep.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    /**
     * His ask (2 Jan 2027): «اذا دخلت في دردشة التنبيهات وقلت أوقفوا كذا يوقفون مباشرة»: a reminder Claude stopped
     * (ClaudeMsg «stop») rings no more on this phone, though the page, not yet told, sets its alarms again. Its id
     * is cleared when Claude sends it anew. Kept: the last 100.
     */
    static String remIdOf(String key) {
        if (key == null || !key.startsWith("rem:")) return "";
        String s = key.substring(4);
        int a = s.indexOf('@'), b = s.indexOf('|'), e = a < 0 ? b : b < 0 ? a : Math.min(a, b);
        return e < 0 ? s : s.substring(0, e);
    }

    static synchronized boolean stopped(Context c, String key) {
        String id = remIdOf(key);
        if (id.isEmpty()) return false;
        try {
            JSONArray a = new JSONArray(prefs(c).getString("stopped", "[]"));
            for (int i = 0; i < a.length(); i++) if (id.equals(a.optString(i))) return true;
        } catch (JSONException ignored) {
        }
        return false;
    }

    static synchronized void setStopped(Context c, String id, boolean on) {
        if (id == null || id.isEmpty()) return;
        try {
            JSONArray a = new JSONArray(prefs(c).getString("stopped", "[]")), keep = new JSONArray();
            for (int i = 0; i < a.length(); i++) if (!id.equals(a.optString(i))) keep.put(a.optString(i));
            if (on) keep.put(id);
            JSONArray last = new JSONArray();
            for (int i = Math.max(0, keep.length() - 100); i < keep.length(); i++) last.put(keep.get(i));
            prefs(c).edit().putString("stopped", last.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    static synchronized String takePending(Context c) {
        String s = prefs(c).getString("pending", "[]");
        prefs(c).edit().putString("pending", "[]").apply();
        return s;
    }

    // the page's alarms: {tone, sound, snooze, ring, snoozeLabel, list: [{key, id, at, title, body}]}
    static synchronized JSONObject alarms(Context c) {
        try {
            return new JSONObject(prefs(c).getString("alarms", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static synchronized void setAlarms(Context c, JSONObject cfg) {
        prefs(c).edit().putString("alarms", cfg.toString()).apply();
    }

    // the alarms that rang lately (for their quiet copy after five minutes)
    static synchronized void putRang(Context c, JSONObject a) {
        try {
            JSONObject m = new JSONObject(prefs(c).getString("rang", "{}"));
            m.put(a.optString("key"), a);
            JSONObject keep = new JSONObject();
            long old = System.currentTimeMillis() - 86_400_000L;
            for (java.util.Iterator<String> it = m.keys(); it.hasNext(); ) {
                String k = it.next();
                JSONObject x = m.optJSONObject(k);
                if (x != null && x.optLong("at") > old) keep.put(k, x);
            }
            prefs(c).edit().putString("rang", keep.toString()).apply();
        } catch (JSONException ignored) {
        }
    }

    static synchronized java.util.List<String> rangKeys(Context c) {
        java.util.List<String> out = new java.util.ArrayList<>();
        try {
            for (java.util.Iterator<String> it = new JSONObject(prefs(c).getString("rang", "{}")).keys(); it.hasNext(); ) out.add(it.next());
        } catch (JSONException ignored) {
        }
        return out;
    }

    static synchronized JSONObject rang(Context c, String key) {
        try {
            return new JSONObject(prefs(c).getString("rang", "{}")).optJSONObject(key);
        } catch (JSONException e) {
            return null;
        }
    }

    // v116: the widget's lists, as the page sent them: {arab, days: {"2026-10-26": {date, items: [{id, t, s, tick, n, of}]}}}
    static synchronized JSONObject widget(Context c) {
        try {
            return new JSONObject(prefs(c).getString("widget", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static synchronized void setWidget(Context c, JSONObject w) {
        prefs(c).edit().putString("widget", w.toString()).apply();
    }

    // a task ticked on the widget leaves its list at once (a goal counted gains one, and leaves when it is full); the
    // page sends the true list the next time it runs
    static synchronized void widgetTick(Context c, String day, String id) {
        JSONObject w = widget(c), d = w.optJSONObject("days") == null ? null : w.optJSONObject("days").optJSONObject(day);
        JSONArray items = d == null ? null : d.optJSONArray("items");
        if (items == null) return;
        try {
            JSONArray keep = new JSONArray();
            for (int i = 0; i < items.length(); i++) {
                JSONObject x = items.getJSONObject(i);
                if (id.equals(x.optString("id"))) {
                    int of = x.optInt("of"), n = x.optInt("n") + 1;
                    if (of > 0 && n < of) keep.put(x.put("n", n));
                } else keep.put(x);
            }
            d.put("items", keep);
            setWidget(c, w);
        } catch (JSONException ignored) {
        }
    }

    // v353 (his «ليش … ورد الختمة غاب»): a task's minimum ticked in Claude's reminder window left the day's list above
    // (done, as the app counts it) but was not in the page's list of the day's half tasks until the page ran again, so
    // the next plan window dropped it instead of showing it half. It joins that list here at once, as the page would
    // put it; the page's own lists replace both the next time it runs
    static synchronized void widgetHalf(Context c, String day, String id) {
        JSONObject w = widget(c), d = w.optJSONObject("days") == null ? null : w.optJSONObject("days").optJSONObject(day);
        if (d == null || d.optJSONArray("items") == null) return;
        try {
            JSONArray half = d.optJSONArray("half");
            if (half == null) { half = new JSONArray(); d.put("half", half); }
            for (int i = 0; i < half.length(); i++) {
                JSONObject x = half.optJSONObject(i);
                if (x != null && id.equals(x.optString("id"))) return;
            }
            half.put(new JSONObject().put("id", id));
            setWidget(c, w);
        } catch (JSONException ignored) {
        }
    }

    // the widget's circles carry it: what ticks a task comes from the widget itself
    static synchronized String widgetToken(Context c) {
        String t = prefs(c).getString("wtok", "");
        if (t.isEmpty()) {
            t = java.util.UUID.randomUUID().toString();
            prefs(c).edit().putString("wtok", t).apply();
        }
        return t;
    }

    // v176: the widget «فوائد الكتب»: the books with their benefits, as the page sent them, in a file of their own (the
    // benefits may be long): {arab, books: [{id, name, items: [{p, t, x}]}]}
    static synchronized JSONObject bens(Context c) {
        try {
            java.io.File f = new java.io.File(c.getFilesDir(), "bens.json");
            if (!f.exists()) return null;
            byte[] b = new byte[(int) f.length()];
            try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
                int off = 0, n;
                while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
            }
            return new JSONObject(new String(b, java.nio.charset.StandardCharsets.UTF_8));
        } catch (Exception e) {
            return null;
        }
    }

    static synchronized void setBens(Context c, String json) {
        java.io.File f = new java.io.File(c.getFilesDir(), "bens.json"), tmp = new java.io.File(c.getFilesDir(), "bens.tmp");
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(tmp)) {
            out.write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } catch (Exception e) {
            return;
        }
        if (!tmp.renameTo(f)) tmp.delete();
    }

    // the book each widget «فوائد الكتب» shows (its id from the page), chosen by «اختر كتاباً»
    static synchronized String benBook(Context c, int wid) {
        return prefs(c).getString("benw_" + wid, "");
    }

    static synchronized void setBenBook(Context c, int wid, String id) {
        if (id == null) prefs(c).edit().remove("benw_" + wid).apply();
        else prefs(c).edit().putString("benw_" + wid, id).apply();
    }

    // v177: the benefits a widget «فوائد الكتب» took off by their ✓, for each book it showed (the benefits stay in the app)
    static synchronized java.util.Set<String> benGone(Context c, int wid, String book) {
        java.util.Set<String> s = new java.util.HashSet<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString("benr_" + wid + "_" + book, "[]"));
            for (int i = 0; i < a.length(); i++) s.add(a.optString(i));
        } catch (Exception e) { /* none */ }
        return s;
    }

    static synchronized void setBenGone(Context c, int wid, String book, java.util.Set<String> s) {
        if (s == null || s.isEmpty()) prefs(c).edit().remove("benr_" + wid + "_" + book).apply();
        else prefs(c).edit().putString("benr_" + wid + "_" + book, new JSONArray(s).toString()).apply();
    }

    /** A widget removed: what it took off in every book forgotten. */
    static synchronized void dropBenGone(Context c, int wid) {
        SharedPreferences p = prefs(c);
        SharedPreferences.Editor e = p.edit();
        for (String k : p.getAll().keySet()) if (k.startsWith("benr_" + wid + "_")) e.remove(k);
        e.apply();
    }

    // v122: the pinned notification as the page last showed it, shown again when swiped away
    static synchronized String pin(Context c) {
        return prefs(c).getString("pin", "");
    }

    static synchronized void setPin(Context c, String n) {
        prefs(c).edit().putString("pin", n == null ? "" : n).apply();
    }

    static synchronized boolean flag(Context c, String name) {
        return prefs(c).getBoolean(name, false);
    }

    static synchronized void setFlag(Context c, String name) {
        prefs(c).edit().putBoolean(name, true).apply();
    }

    // «Claude مديرك» (29 Dec 2026): the code pasted in the settings; what Claude sends carries it
    static synchronized String claudeCode(Context c) {
        return prefs(c).getString("ccode", "");
    }

    static synchronized void setClaudeCode(Context c, String code) {
        prefs(c).edit().putString("ccode", code == null ? "" : code).apply();
    }
}
