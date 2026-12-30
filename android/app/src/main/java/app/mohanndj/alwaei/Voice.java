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
        return f != null && f.length() > 0;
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

    // sounds of reminders long past go (60 days)
    private static void tidy(File dir) {
        File[] fs = dir.listFiles();
        if (fs == null) return;
        long old = System.currentTimeMillis() - 60L * 24 * 3600_000;
        for (File f : fs) if (f.lastModified() < old) //noinspection ResultOfMethodCallIgnored
            f.delete();
    }

    /** Its words, spoken (at the alarm's volume, so it is heard as an alarm is). */
    static synchronized boolean play(Context c, String key) {
        stop();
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
        boolean ok = play(c, key);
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

    static synchronized void stop() {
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
