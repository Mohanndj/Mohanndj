package app.mohanndj.alwaei;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * An alarm's time came, an unanswered alarm's five minutes passed, or a notification's button was pressed (on the phone
 * or on the watch) or the notification swiped away. What the page must know is handed to it now if it is open,
 * or kept for when it opens; what cannot wait (the next ring of a snooze) is done here.
 */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        String what = in.getAction();
        if (what == null) return;
        Notifs.channels(c);
        long now = System.currentTimeMillis();
        try {
            switch (what) {
                case Alarms.FIRE: {
                    String key = in.getStringExtra("key");
                    if (key == null) return;
                    // the page in sight rings a task's itself, as in the browser (with its own sheet and «تمت»); a
                    // reminder's always here (v297, his report «التذكير أحيانا ما يظهر أو ما يبقى»): its window over everything
                    if (MainActivity.visible && !Notifs.isRem(key)) return;
                    // (2 Jan 2027) a reminder Claude stopped: not rung, though the page set it again before it knew
                    if (Store.stopped(c, key)) { Alarms.take(c, key); return; }
                    // (2 Jan 2027, his report «أسوي غفوة يردها لي بعد دقيقة»): the plan reminders ring every half hour, so
                    // a snooze of one time ran into the next time, which rang inside the snooze (and the snoozed one
                    // rang again after it). Snoozed, the reminder is silent its ten minutes: a time of it that comes
                    // meanwhile does not ring (its window comes with the snooze, the list as it is then)
                    if (Alarms.snoozedOther(c, key, now)) {
                        Alarms.take(c, key);
                        android.util.Log.i("WaiAlarm", "in a snooze, not rung " + key);
                        MainActivity.deliver(c, new JSONObject().put("type", "fired").put("id", Store.remIdOf(key)).put("key", key).put("ts", now));
                        return;
                    }
                    // and a time of it that rings while an earlier time still shows unanswered takes its place: one
                    // window for one reminder
                    String rid0 = Store.remIdOf(key);
                    if (!rid0.isEmpty()) for (String k : Store.rangKeys(c)) {
                        if (k.equals(key) || !rid0.equals(Store.remIdOf(k)) || !Notifs.showing(c, k)) continue;
                        Alarms.cancelQuiet(c, k);
                        Voice.stopFor(k);
                        Notifs.cancel(c, k);
                        android.util.Log.i("WaiAlarm", "replaced " + k);
                    }
                    JSONObject a = Alarms.take(c, key);
                    if (a == null) return;
                    JSONObject cfg = Store.alarms(c);
                    // his ask (30 Dec 2026): the next plan reminders he muted from its window come without a sound
                    // (a snooze's ring is the same reminder again, not one of «القادم»: it keeps its own sound and takes no mute)
                    boolean snoozeRing = Alarms.slotTime(key) > 0 && a.optLong("at") > Alarms.slotTime(key) + 60_000;
                    if (!snoozeRing && Plan.of(c, key) != null && Plan.takeMute(c)) a.put("silent", true);
                    Notifs.alarm(c, a, cfg, false);
                    Store.putRang(c, a);
                    Alarms.quietLater(c, key, cfg.optInt("ring", 5));
                    MainActivity.deliver(c, new JSONObject().put("type", "fired").put("id", a.optString("id")).put("key", key).put("ts", now));
                    return;
                }
                case Alarms.QUIET: {
                    String key = in.getStringExtra("key");
                    if (key == null || !Notifs.showing(c, key)) return;
                    // the same notification, without its sound
                    JSONObject a = Store.rang(c, key);
                    if (a != null) Notifs.alarm(c, a, Store.alarms(c), true);
                    return;
                }
                case Notifs.ACT:
                case Notifs.DEL: {
                    String tag = in.getStringExtra("tag"), action = in.getStringExtra("action");
                    JSONObject x = new JSONObject(in.getStringExtra("extra") == null ? "{}" : in.getStringExtra("extra"));
                    if (tag == null || action == null) return;
                    if (Notifs.isRem(tag)) Voice.stop(); // answered or swiped: its spoken words stop
                    // v122: the pinned notification swiped away: shown again
                    if (tag.equals("pin")) {
                        if (what.equals(Notifs.DEL)) Notifs.repostPin(c);
                        return;
                    }
                    if (tag.equals("timer")) {
                        if (action.equals("timer-stop")) Notifs.cancel(c, tag);
                        MainActivity.deliver(c, new JSONObject().put("type", "timer").put("action", action).put("ts", now));
                        return;
                    }
                    String id = x.optString("id"), key = x.optString("key");
                    if (id.isEmpty() || key.isEmpty()) return;
                    if (!action.equals("dismiss")) Notifs.cancel(c, tag);
                    Alarms.cancelQuiet(c, key);
                    if (action.equals("snooze")) {
                        // v300, his report «ظهر نصه بمنبه»: snoozed, it stays as it was: behind the secret number (the
                        // notification «🔒 تذكير», its text kept for its window) and «بلا صوت» if so
                        boolean lk = x.optBoolean("lock");
                        JSONObject a = new JSONObject().put("key", key).put("id", id).put("title", x.optString("title"))
                                .put("body", lk ? "🔒 تذكير" : x.optString("body"));
                        if (lk) a.put("lock", true).put("full", x.optString("body"));
                        if (x.optBoolean("silent")) a.put("silent", true);
                        if (!x.optString("url").isEmpty()) a.put("url", x.optString("url"));
                        if (!x.optString("insp").isEmpty()) a.put("insp", x.optString("insp"));
                        if (x.optBoolean("cc")) a.put("cc", true);
                        Alarms.snooze(c, a);
                    } else if (action.equals("done")) {
                        Alarms.dropDay(c, id, key);
                    }
                    MainActivity.deliver(c, new JSONObject().put("type", "alarm-action").put("action", action).put("id", id).put("key", key).put("ts", now));
                    return;
                }
                default:
            }
        } catch (JSONException ignored) {
        }
    }
}
