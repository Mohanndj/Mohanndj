package app.mohanndj.alwaei;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.PowerManager;
import android.media.MediaPlayer;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * His ask (30 Dec 2026): «اعمل ما يلزم لينتقل مباشرة هذا التذكير بصوتك لجوالي كلما طلبتك»: a reminder Claude sets can
 * carry its words spoken (made by Claude, voice «٧» he chose). The sound waits in Firestore u/<code>/v/<id>; the app
 * fetches it when the reminder arrives, keeps it as files/voice/<id>.mp3 and deletes it there. When its alarm rings,
 * the words are spoken instead of the chime, and its window has «↻ أعد سماعه».
 */
final class Voice {
    private static final String BOX = "https://firestore.googleapis.com/v1/projects/alwaei-75923/databases/(default)/documents/u/";
    private static MediaPlayer player;
    // the key its words last started for (kept after they end), and why the last try did not start
    private static String played = "";
    private static String why = "";

    private Voice() {
    }

    private static File dir(Context c) {
        return new File(c.getFilesDir(), "voice");
    }

    /** The reminder's id from an alarm key or tag ("rem:<id>@0900|2026-12-30|0" → "<id>"). */
    static String idOf(String key) {
        if (key == null || !key.startsWith("rem:")) return "";
        String s = key.substring(4);
        int i = s.indexOf('@'), j = s.indexOf('|');
        int end = s.length();
        if (i >= 0) end = Math.min(end, i);
        if (j >= 0) end = Math.min(end, j);
        s = s.substring(0, end);
        return s.matches("[A-Za-z0-9_-]{1,64}") ? s : "";
    }

    static File of(Context c, String key) {
        String id = idOf(key);
        return id.isEmpty() ? null : new File(dir(c), id + ".mp3");
    }

    static boolean has(Context c, String key) {
        File f = of(c, key);
        return f != null && f.length() > 0 || !parts(c, key).isEmpty();
    }

    /**
     * A plan reminder (Plan): its words in parts, «<id>-h» first, then «<id>-<n>» for each task, then «<id>-t»; or
     * «<id>-a» when nothing is left. What it speaks now: only the tasks not done. Empty if it has no parts here.
     */
    static java.util.List<File> parts(Context c, String key) {
        java.util.List<File> out = new java.util.ArrayList<>();
        String id = idOf(key);
        org.json.JSONObject plan = id.isEmpty() ? null : Plan.of(c, key);
        if (plan == null) return out;
        File d = dir(c), head = new File(d, id + "-h.mp3");
        if (head.length() == 0) return out;
        java.util.List<org.json.JSONObject> left = new java.util.ArrayList<>();
        // (v334) a task whose minimum is reached stays written in the window and is not spoken
        for (org.json.JSONObject x : Plan.left(c, plan)) if (!x.optBoolean("half")) left.add(x);
        if (left.isEmpty()) {
            File all = new File(d, id + "-a.mp3");
            if (all.length() > 0) out.add(all);
            return out;
        }
        out.add(head);
        for (org.json.JSONObject x : left) {
            File f = new File(d, id + "-" + x.optInt("i") + ".mp3");
            if (f.length() > 0) out.add(f);
        }
        File tail = new File(d, id + "-t.mp3");
        if (tail.length() > 0) out.add(tail);
        return out;
    }

    /** Called where the message arrives (a background thread): fetch, keep, delete there. */
    static boolean fetch(Context c, String code, String id) {
        if (!id.matches("[A-Za-z0-9_-]{1,64}")) return false;
        String url = BOX + code + "/v/" + id;
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(10_000);
            h.setReadTimeout(15_000);
            if (h.getResponseCode() != 200) {
                android.util.Log.i("WaiVoice", "fetch " + id + " " + h.getResponseCode());
                return false;
            }
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
            }
            JSONObject d = new JSONObject(o.toString("UTF-8"));
            String b = d.getJSONObject("fields").getJSONObject("b").getString("stringValue");
            byte[] mp3 = Base64.decode(b, Base64.DEFAULT);
            File dir = dir(c);
            if (!dir.isDirectory() && !dir.mkdirs()) return false;
            tidy(dir);
            File f = new File(dir, id + ".mp3"), tmp = new File(dir, id + ".part");
            try (FileOutputStream fo = new FileOutputStream(tmp)) {
                fo.write(mp3);
            }
            if (!tmp.renameTo(f)) return false;
            android.util.Log.i("WaiVoice", "kept " + id + " " + mp3.length);
            try {
                HttpURLConnection del = (HttpURLConnection) new URL(url).openConnection();
                del.setRequestMethod("DELETE");
                del.setConnectTimeout(10_000);
                del.getResponseCode();
            } catch (Exception ignored) {
            }
            return true;
        } catch (Exception e) {
            android.util.Log.i("WaiVoice", "fetch failed " + id + " " + e);
            return false;
        }
    }

    /**
     * A plan reminder's words in parts (Plan), in one document u/<code>/v/<id>-p (one fetch, as the message gives little
     * time): a field for each part ("h", "t", "a", "0", "1"…), kept as files/voice/<id>-<part>.mp3, then deleted there.
     */
    static boolean fetchParts(Context c, String code, String id) {
        if (!id.matches("[A-Za-z0-9_-]{1,60}")) return false;
        String url = BOX + code + "/v/" + id + "-p";
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(10_000);
            h.setReadTimeout(20_000);
            if (h.getResponseCode() != 200) {
                android.util.Log.i("WaiVoice", "parts " + id + " " + h.getResponseCode());
                return false;
            }
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
            }
            JSONObject f = new JSONObject(o.toString("UTF-8")).getJSONObject("fields");
            File dir = dir(c);
            if (!dir.isDirectory() && !dir.mkdirs()) return false;
            tidy(dir);
            int kept = 0;
            for (java.util.Iterator<String> it = f.keys(); it.hasNext(); ) {
                String k = it.next();
                if (!k.matches("[hta]|[0-9]{1,2}")) continue;
                byte[] mp3 = Base64.decode(f.getJSONObject(k).getString("stringValue"), Base64.DEFAULT);
                File out = new File(dir, id + "-" + k + ".mp3"), tmp = new File(dir, id + "-" + k + ".part");
                try (FileOutputStream fo = new FileOutputStream(tmp)) {
                    fo.write(mp3);
                }
                if (tmp.renameTo(out)) kept++;
            }
            android.util.Log.i("WaiVoice", "kept parts " + id + " " + kept);
            try {
                HttpURLConnection del = (HttpURLConnection) new URL(url).openConnection();
                del.setRequestMethod("DELETE");
                del.setConnectTimeout(10_000);
                del.getResponseCode();
            } catch (Exception ignored) {
            }
            return kept > 0;
        } catch (Exception e) {
            android.util.Log.i("WaiVoice", "parts failed " + id + " " + e);
            return false;
        }
    }

    // sounds of reminders long past go (60 days)
    private static void tidy(File dir) {
        File[] fs = dir.listFiles();
        if (fs == null) return;
        long old = System.currentTimeMillis() - 60L * 24 * 3600_000;
        for (File f : fs) if (f.lastModified() < old) //noinspection ResultOfMethodCallIgnored
            f.delete();
    }

    /**
     * His ask (31 Dec 2026): «تضع قبل أن يتكلم جرس… نغمة واضحة واحدة ثم يجلس تقريبا 30 ثانية ثم يتكلم», because he may
     * be among people or at prayer and wants to silence it before the words. So when its alarm rings: one bell, then
     * the words 30 seconds later, unless the window is answered (or muted, or the words asked for again) before that.
     * «↻ أعد سماعه» (play) speaks at once.
     */
    static final long WAIT_MS = 30_000;
    private static final android.os.Handler main = new android.os.Handler(android.os.Looper.getMainLooper());
    private static Runnable pending;
    private static PowerManager.WakeLock wake;

    static synchronized boolean ring(Context c, String key) {
        stop();
        if (!has(c, key)) { why = "no file"; return false; }
        final Context app = c.getApplicationContext();
        played = key;
        why = "";
        try {
            MediaPlayer p = MediaPlayer.create(app, R.raw.voice_bell, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(), 0);
            if (p != null) {
                p.setOnCompletionListener(mp -> { synchronized (Voice.class) { if (player == mp) { player = null; mp.release(); } } });
                p.start();
                player = p;
            }
        } catch (Exception e) {
            android.util.Log.i("WaiVoice", "bell failed " + e);
        }
        try {
            PowerManager pm = (PowerManager) app.getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "alwaei:voice");
            wake.acquire(WAIT_MS + 10_000);
        } catch (Exception ignored) {
            wake = null;
        }
        final Runnable[] me = new Runnable[1];
        me[0] = () -> {
            synchronized (Voice.class) {
                if (pending != me[0]) return;
                pending = null;
                play(app, key);
                release();
            }
        };
        pending = me[0];
        main.postDelayed(me[0], WAIT_MS);
        android.util.Log.i("WaiVoice", "bell " + key);
        return true;
    }

    private static void release() {
        try {
            if (wake != null && wake.isHeld()) wake.release();
        } catch (Exception ignored) {
        }
        wake = null;
    }

    /** Its words, spoken (at the alarm's volume, so it is heard as an alarm is). */
    static synchronized boolean play(Context c, String key) {
        stop();
        java.util.List<File> ps = parts(c, key);
        if (!ps.isEmpty()) return playFrom(ps, 0, key);
        File f = of(c, key);
        if (f == null || f.length() == 0) { why = "no file"; return false; }
        try {
            MediaPlayer p = new MediaPlayer();
            p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            p.setDataSource(f.getAbsolutePath());
            p.setOnCompletionListener(mp -> { synchronized (Voice.class) { if (player == mp) stop(); } });
            p.prepare();
            p.start();
            player = p;
            played = key;
            why = "";
            return true;
        } catch (Exception e) {
            why = String.valueOf(e);
            android.util.Log.i("WaiVoice", "play failed " + e);
            stop();
            return false;
        }
    }

    /**
     * His report (30 Dec 2026): «لم يظهر صوت بالبداية وظهر حين أعدت», and his choice «أ: نعم، أصلحه وانشره»: when the
     * reminder's window shows and its words have not started for it, they start then; and a line goes to Claude with
     * what was found (as his comments do), so the cause can be known.
     */
    static void ensure(Context c, String key) {
        boolean go;
        String w;
        synchronized (Voice.class) {
            go = has(c, key) && !key.equals(played);
            w = why;
        }
        if (!go) return;
        boolean ok = ring(c, key);
        String state = "";
        try {
            AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            state = " | alarm vol " + am.getStreamVolume(AudioManager.STREAM_ALARM) + "/" + am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
                    + " | ringer " + am.getRingerMode() + " | screen " + (pm.isInteractive() ? "on" : "off");
        } catch (Exception ignored) {
        }
        report(c, "تشخيص الصوت: لم يبدأ الكلام مع الرنين" + (w.isEmpty() ? "" : " (" + w + ")") + "، وبدأ مع النافذة: " + (ok ? "نعم" : "لا (" + why + ")") + state);
    }

    // the parts one after the other
    private static boolean playFrom(java.util.List<File> ps, int n, String key) {
        try {
            MediaPlayer p = new MediaPlayer();
            p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            p.setDataSource(ps.get(n).getAbsolutePath());
            p.setOnCompletionListener(mp -> {
                synchronized (Voice.class) {
                    if (player != mp) return;
                    stop();
                    if (n + 1 < ps.size()) playFrom(ps, n + 1, key);
                }
            });
            p.prepare();
            p.start();
            player = p;
            played = key;
            why = "";
            return true;
        } catch (Exception e) {
            why = String.valueOf(e);
            android.util.Log.i("WaiVoice", "play failed " + e);
            stop();
            return false;
        }
    }

    private static void report(Context c, String t) {
        final String code = Store.claudeCode(c);
        if (!code.matches("[A-Za-z0-9_-]{16,64}")) return;
        new Thread(() -> {
            try {
                JSONObject f = new JSONObject()
                        .put("t", new JSONObject().put("stringValue", t))
                        .put("rt", new JSONObject().put("stringValue", "voice-diag"))
                        .put("at", new JSONObject().put("integerValue", String.valueOf(System.currentTimeMillis())));
                HttpURLConnection h = (HttpURLConnection) new URL(BOX + code + "/c").openConnection();
                h.setRequestMethod("POST");
                h.setConnectTimeout(15000);
                h.setReadTimeout(15000);
                h.setDoOutput(true);
                h.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (java.io.OutputStream o = h.getOutputStream()) {
                    o.write(new JSONObject().put("fields", f).toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                }
                h.getResponseCode();
                h.disconnect();
            } catch (Exception ignored) {
            }
        }).start();
    }

    /** Stops them if they are this alarm's (its bell, the wait before its words, or its words). */
    static synchronized void stopFor(String key) {
        if (key != null && key.equals(played)) stop();
    }

    /** (2 Jan 2027) Claude stopped this reminder: its words stop if they are playing (any of its times). */
    static synchronized void stopIfRem(String rid) {
        if (rid != null && !rid.isEmpty() && rid.equals(Store.remIdOf(played))) stop();
    }

    static synchronized void stop() {
        if (pending != null) {
            main.removeCallbacks(pending);
            pending = null;
            release();
        }
        if (player == null) return;
        try {
            player.stop();
        } catch (Exception ignored) {
        }
        try {
            player.release();
        } catch (Exception ignored) {
        }
        player = null;
    }
}
