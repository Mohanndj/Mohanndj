package app.mohanndj.alwaei;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.net.Uri;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The phone's notifications (v113), in place of the browser's: the ones the page shows (the timer with its buttons,
 * the note of what is left today, an alarm while the page is open) and the alarms the app rings by itself when the page
 * is out of sight or closed, with the tone chosen in the settings, again and again for five minutes until answered.
 */
final class Notifs {
    private Notifs() {
    }

    static final String CH_QUIET = "quiet_v1", CH_GENERAL = "general_v1", CH_ALARM_LATE = "alarm_late_v1", CH_ALARM_MUTE = "alarm_mute_v1", CH_ALARM_SILENT = "alarm_silent_v1", CH_CLAUDE = "claude_soft_v1";
    static final String[][] TONES = {{"chime", "جرس مزدوج"}, {"bell", "ناقوس"}, {"soft", "نغمة هادئة"}, {"rising", "متصاعد"}, {"fast", "رنين سريع"}};
    static final String ACT = "app.mohanndj.alwaei.NOTIF";
    static final String DEL = "app.mohanndj.alwaei.NOTIF_DELETE";
    private static final int TEAL = 0xFF0F766E;

    static int idOf(String tag) {
        return tag == null || tag.isEmpty() ? 1 : tag.hashCode();
    }

    static NotificationManager nm(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    private static int toneRes(String tone) {
        switch (tone == null ? "" : tone) {
            case "bell": return R.raw.tone_bell;
            case "soft": return R.raw.tone_soft;
            case "rising": return R.raw.tone_rising;
            case "fast": return R.raw.tone_fast;
            default: return R.raw.tone_chime;
        }
    }

    static String alarmChannel(String tone, boolean sound) {
        if (!sound) return CH_ALARM_MUTE;
        for (String[] t : TONES) if (t[0].equals(tone)) return "alarm_" + t[0] + "_v1";
        return "alarm_chime_v1";
    }

    // the channels, once: their names are what the phone's settings show
    static void channels(Context c) {
        NotificationManager m = nm(c);
        NotificationChannel q = new NotificationChannel(CH_QUIET, "المؤقت وما بقي لليوم", NotificationManager.IMPORTANCE_LOW);
        q.setShowBadge(false);
        m.createNotificationChannel(q);
        m.createNotificationChannel(new NotificationChannel(CH_GENERAL, "تنبيهات التطبيق", NotificationManager.IMPORTANCE_HIGH));
        AudioAttributes alarm = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        long[] vib = {0, 300, 150, 300};
        for (String[] t : TONES) {
            NotificationChannel ch = new NotificationChannel("alarm_" + t[0] + "_v1", "المنبه: " + t[1], NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/" + toneRes(t[0])), alarm);
            ch.enableVibration(true);
            ch.setVibrationPattern(vib);
            ch.setBypassDnd(false);
            m.createNotificationChannel(ch);
        }
        NotificationChannel mute = new NotificationChannel(CH_ALARM_MUTE, "المنبه بلا صوت", NotificationManager.IMPORTANCE_HIGH);
        mute.setSound(null, null);
        mute.enableVibration(true);
        mute.setVibrationPattern(vib);
        m.createNotificationChannel(mute);
        // v287, his request «تذكيرات بلا صوت ولكنها تظهر لي في الرئيسية»: no tone and no vibration, at the top of the screen
        NotificationChannel silent = new NotificationChannel(CH_ALARM_SILENT, "التذكير بلا صوت", NotificationManager.IMPORTANCE_HIGH);
        silent.setSound(null, null);
        silent.enableVibration(false);
        m.createNotificationChannel(silent);
        // his choice «صوت خافت قصير مرة واحدة» (to «أريد التنبيه هادئًا جدًا»): Claude's reminders, one soft short chime,
        // at the notification volume, no vibration, not repeated
        NotificationChannel soft = new NotificationChannel(CH_CLAUDE, "تنبيهات Claude الهادئة", NotificationManager.IMPORTANCE_HIGH);
        soft.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/" + R.raw.tone_claude), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        soft.enableVibration(false);
        m.createNotificationChannel(soft);
        NotificationChannel late = new NotificationChannel(CH_ALARM_LATE, "منبه رنّ ولم يُجب", NotificationManager.IMPORTANCE_LOW);
        late.setSound(null, null);
        m.createNotificationChannel(late);
    }

    static PendingIntent openApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // a button of a notification (or the notification swiped away): to AlarmReceiver, with what it needs when the page is closed
    static Intent actionIntent(Context c, String what, String tag, String action, JSONObject extra) {
        return new Intent(c, AlarmReceiver.class).setAction(what)
                .setData(Uri.parse("wai://" + what + "/" + Uri.encode(tag) + "/" + Uri.encode(action)))
                .putExtra("tag", tag).putExtra("action", action).putExtra("extra", extra.toString());
    }

    private static PendingIntent action(Context c, String what, String tag, String action, JSONObject extra) {
        return PendingIntent.getBroadcast(c, (tag + "|" + action + "|" + what).hashCode(), actionIntent(c, what, tag, action, extra),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // v121: a reminder's alarm stays on the screen until answered: its whole screen (AlarmActivity) as the notification's
    // full-screen intent (shown by the phone when the screen is off or locked; in use, the notification stays at the top
    // of the screen instead) and as its tap
    static boolean isRem(String key) {
        return key != null && key.startsWith("rem:");
    }

    private static Intent screenIntent(Context c, String tag, JSONObject extra, String snooze) {
        return new Intent(c, AlarmActivity.class).setData(Uri.parse("wai://screen/" + Uri.encode(tag)))
                .putExtra("tag", tag).putExtra("extra", extra.toString()).putExtra("snooze", snooze)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
    }

    private static PendingIntent screen(Context c, String tag, JSONObject extra, String snooze) {
        return PendingIntent.getActivity(c, ("screen|" + tag).hashCode(), screenIntent(c, tag, extra, snooze),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // v124: may the app show itself over other apps («الظهور فوق التطبيقات الأخرى»)?
    static boolean overApps(Context c) {
        return android.provider.Settings.canDrawOverlays(c);
    }

    // v124: the owner's request («أن يظهر على الشاشة كتنبيهات الجوال نفسها… وليس في القائمة المنسدلة»): the window opened
    // by the app itself when the alarm rings, over whatever is open (the phone lets an app start a window from the
    // background only when it may show itself over other apps; without that, the notification and its full screen)
    static void popUp(Context c, String tag, JSONObject extra, String snooze) {
        // (v297: the app on screen needs no such permission to show its own window)
        if (!overApps(c) && !MainActivity.visible) return;
        try {
            c.startActivity(screenIntent(c, tag, extra, snooze));
        } catch (Exception ignored) {
        }
    }

    private static void onScreen(Context c, Notification.Builder b, String tag, JSONObject extra, String snooze) {
        PendingIntent s = screen(c, tag, extra, snooze);
        b.setFullScreenIntent(s, true).setContentIntent(s);
    }

    private static Notification.Builder base(Context c, String channel, String title, String body) {
        return new Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_stat).setColor(TEAL)
                .setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(openApp(c)).setShowWhen(true);
    }

    /** A notification the page shows (showNotification / new Notification): {title, body, tag, actions, silent, data…}. */
    static void post(Context c, JSONObject n) {
        String tag = n.optString("tag", "");
        String title = n.optString("title", ""), body = n.optString("body", "");
        JSONObject data = n.optJSONObject("data");
        if (data == null) data = new JSONObject();
        boolean timer = tag.equals("timer"), quiet = timer || tag.equals("pin") || n.optBoolean("silent");
        boolean alarm = data.has("key") && data.has("id");
        boolean remSilent = alarm && isRem(tag) && n.optBoolean("silent");
        // Claude's (his choice «صوت خافت قصير مرة واحدة»), when the page rings it: the soft chime once, not each minute
        boolean soft = alarm && isRem(tag) && !remSilent && (data.optBoolean("cc") || ccKey(c, tag));
        if (soft) try { data.put("cc", true); } catch (Exception ignored) { }
        // (30 Dec 2026) its words spoken instead of the chime, if Claude sent them
        boolean speak = alarm && isRem(tag) && !remSilent && !n.optBoolean("silent") && Store.alarms(c).optBoolean("sound", true) && Voice.has(c, tag);
        Notification.Builder b = base(c, remSilent || speak ? CH_ALARM_SILENT : soft ? CH_CLAUDE : quiet ? CH_QUIET : CH_GENERAL, title, body)
                .setOnlyAlertOnce(soft || !n.optBoolean("renotify")).setAutoCancel(!timer && !tag.equals("pin") && !(alarm && isRem(tag)));
        if (timer) b.setOngoing(true).setCategory(Notification.CATEGORY_PROGRESS);
        // v122: the pinned one stays: «مسح الكل» leaves it (ongoing), and swiped away (Android 14 lets a finger take an
        // ongoing one) it is shown again at once (repostPin); it goes only when its setting is turned off
        if (tag.equals("pin")) {
            b.setOngoing(true).setDeleteIntent(action(c, DEL, tag, "pin", new JSONObject()));
            Store.setPin(c, n.toString());
        }
        if (alarm) b.setCategory(Notification.CATEGORY_REMINDER);
        long ts = n.optLong("timestamp", 0);
        if (ts > 0) b.setWhen(ts);
        JSONObject extra = new JSONObject();
        try {
            // behind the secret number (v287): the notification shows «🔒 تذكير», its window keeps the text for the number
            extra.put("id", data.optString("id", "")).put("key", data.optString("key", "")).put("title", title)
                    .put("body", data.optString("full", body)).put("lock", data.optBoolean("lock")).put("silent", remSilent);
            // v313: the link its window opens (a reminder's, if it has one)
            if (!data.optString("url").isEmpty()) extra.put("url", data.optString("url"));
            // «Claude مديرك»: the word that inspires him, under its text in its window
            if (!data.optString("insp").isEmpty()) extra.put("insp", data.optString("insp"));
            if (data.optBoolean("cc")) extra.put("cc", true);
        } catch (Exception ignored) {
        }
        JSONArray acts = n.optJSONArray("actions");
        if (acts != null) for (int i = 0; i < acts.length() && i < 3; i++) {
            JSONObject a = acts.optJSONObject(i);
            if (a == null) continue;
            b.addAction(new Notification.Action.Builder(Icon.createWithResource(c, R.drawable.ic_stat), a.optString("title"),
                    action(c, ACT, tag, a.optString("action"), extra)).build());
        }
        if (alarm) b.setDeleteIntent(action(c, DEL, tag, "dismiss", extra));
        String sn = null;
        if (alarm && isRem(tag)) {
            JSONObject a1 = acts == null ? null : acts.optJSONObject(1);
            sn = a1 == null ? "غفوة" : a1.optString("title", "غفوة");
            onScreen(c, b, tag, extra, sn);
        }
        boolean showing0 = speak && showing(c, tag); // shown again by the page: not spoken twice
        nm(c).notify(idOf(tag), b.build());
        if (speak && !showing0) Voice.play(c, tag);
        if (sn != null) popUp(c, tag, extra, sn);
    }

    /** An alarm the app rings by itself: its tone again and again (until answered, or five minutes and it goes quiet). */
    static void alarm(Context c, JSONObject a, JSONObject cfg, boolean late) {
        String key = a.optString("key"), title = a.optString("title"), body = a.optString("body");
        // a reminder's, quiet after its minutes, stays at the top of the screen (a channel that may show it there)
        boolean rem = isRem(key), silent = rem && a.optBoolean("silent"), soft = rem && !silent && a.optBoolean("cc");
        // his ask (30 Dec 2026): a reminder Claude sent with its words spoken: they are heard instead of the chime
        boolean speak = rem && !late && !silent && cfg.optBoolean("sound", true) && Voice.has(c, key);
        String channel = silent || speak ? CH_ALARM_SILENT : soft ? (late || !cfg.optBoolean("sound", true) ? CH_ALARM_SILENT : CH_CLAUDE) : late ? (rem ? CH_ALARM_MUTE : CH_ALARM_LATE) : alarmChannel(cfg.optString("tone"), cfg.optBoolean("sound", true));
        JSONObject extra = new JSONObject();
        try {
            extra.put("id", a.optString("id")).put("key", key).put("title", title).put("body", a.optString("full", body)).put("lock", a.optBoolean("lock")).put("silent", silent);
            if (!a.optString("url").isEmpty()) extra.put("url", a.optString("url"));
            if (!a.optString("insp").isEmpty()) extra.put("insp", a.optString("insp"));
            if (a.optBoolean("cc")) extra.put("cc", true);
        } catch (Exception ignored) {
        }
        Notification.Builder b = base(c, channel, title, body).setCategory(Notification.CATEGORY_ALARM)
                // v297: a reminder's stays when tapped (its tap opens its window, which goes with the notification)
                .setAutoCancel(!rem).setOnlyAlertOnce(late).setWhen(a.optLong("at", System.currentTimeMillis()))
                .setDeleteIntent(action(c, DEL, key, "dismiss", extra));
        Icon ic = Icon.createWithResource(c, R.drawable.ic_stat);
        // a reminder's (v123, the owner's request): «قرأت النص» and «غفوة»
        String snooze = rem ? "غفوة" : cfg.optString("snoozeLabel", "غفوة");
        b.addAction(new Notification.Action.Builder(ic, rem ? "قرأت النص" : "تمت", action(c, ACT, key, "done", extra)).build());
        b.addAction(new Notification.Action.Builder(ic, snooze, action(c, ACT, key, "snooze", extra)).build());
        if (rem) onScreen(c, b, key, extra, snooze);
        Notification n = b.build();
        if (!late && !silent && !soft && !speak) n.flags |= Notification.FLAG_INSISTENT;
        nm(c).notify(idOf(key), n);
        if (speak) Voice.play(c, key);
        if (rem && !late) popUp(c, key, extra, snooze);
    }

    private static boolean ccKey(Context c, String key) {
        JSONArray list = Store.alarms(c).optJSONArray("list");
        JSONObject a = list == null ? null : Alarms.find(list, key);
        return a != null && a.optBoolean("cc");
    }

    static void cancel(Context c, String tag) {
        if ("pin".equals(tag)) Store.setPin(c, null);
        nm(c).cancel(idOf(tag));
    }

    static void repostPin(Context c) {
        String n = Store.pin(c);
        if (n.isEmpty()) return;
        try {
            post(c, new JSONObject(n));
        } catch (org.json.JSONException ignored) {
        }
    }

    static boolean showing(Context c, String tag) {
        int id = idOf(tag);
        for (StatusBarNotification s : nm(c).getActiveNotifications()) if (s.getId() == id) return true;
        return false;
    }
}
