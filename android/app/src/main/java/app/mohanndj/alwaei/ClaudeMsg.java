package app.mohanndj.alwaei;


import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Map;

/**
 * «Claude مديرك» (his request, 29 Dec 2026: «ذكّرني الساعة ٩ بكذا واكتب لي ما يلهمني»): a reminder Claude sets for him
 * comes here at once, though the app is closed. Its alarms are set in the phone's alarm clock now (in the page's own
 * keys, so they ring once), and the reminder goes to «التذكيرات» (marked «من Claude») when the page runs. Only what
 * carries this phone's code (pasted once in the settings) is taken.
 */
public final class ClaudeMsg extends FirebaseMessagingService {
    static final String TOPIC = "c-";

    /** The code pasted in the settings: this phone listens to its topic alone ("" stops). */
    static void listen(android.content.Context c, String code) {
        String old = Store.claudeCode(c);
        try {
            FirebaseMessaging fm = FirebaseMessaging.getInstance();
            if (!old.isEmpty() && !old.equals(code)) fm.unsubscribeFromTopic(TOPIC + old);
            if (!code.isEmpty()) fm.subscribeToTopic(TOPIC + code).addOnCompleteListener(t -> android.util.Log.i("WaiClaude", "listen " + (t.isSuccessful() ? "ok" : "failed " + t.getException())));
        } catch (Exception ignored) {
        }
        Store.setClaudeCode(c, code);
    }

    @Override
    public void onNewToken(String token) {
        // a new registration: listen again (the topic follows the phone, not its old token)
        String code = Store.claudeCode(this);
        if (!code.isEmpty()) try {
            FirebaseMessaging.getInstance().subscribeToTopic(TOPIC + code);
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        take(this, msg.getData());
    }

    static void take(android.content.Context c, Map<String, String> d) {
        String code = Store.claudeCode(c);
        if (d == null || code.isEmpty() || !code.equals(d.get("code"))) return;
        // his ask (2 Jan 2027): «اذا دخلت في دردشة التنبيهات وقلت أوقفوا كذا يوقفون مباشرة»: Claude's «stop» (reminder
        // ids, by commas) ends what is left of them on this phone at once, though the app is closed: their alarms,
        // the one ringing now (its sound, its notification and its window), and any the page sets again before it
        // hears (Store.stopped). The page itself deletes the reminder by Claude's request (ccd) when it opens.
        String stop = d.get("stop");
        if (stop != null && !stop.isEmpty()) {
            for (String rid : stop.split(",")) {
                rid = rid.trim();
                if (rid.isEmpty()) continue;
                Store.setStopped(c, rid, true);
                int n = Alarms.dropRem(c, rid);
                stopShowing(c, rid);
                android.util.Log.i("WaiClaude", "stopped " + rid + " alarms " + n);
            }
            return;
        }
        try {
            JSONObject r = new JSONObject(d.get("r") == null ? "{}" : d.get("r"));
            if (r.optString("id").isEmpty() || r.optString("text").isEmpty()) return;
            Store.setStopped(c, r.optString("id"), false); // sent anew: it rings again
            JSONArray al = new JSONArray(d.get("alarms") == null ? "[]" : d.get("alarms"));
            // its words spoken (30 Dec 2026, his ask «لينتقل مباشرة هذا التذكير بصوتك لجوالي»): kept before its alarms
            if (r.optBoolean("voice")) Voice.fetch(c, code, r.optString("id"));
            // his ask (30 Dec 2026): the day's tasks of his plans in its window, each spoken apart (Plan)
            JSONObject plan = r.optJSONObject("plan");
            if (plan != null && plan.optJSONArray("items") != null) {
                String rid = r.optString("id");
                Plan.keep(c, rid, plan);
                if (plan.optBoolean("voice")) Voice.fetchParts(c, code, rid);
            }
            // Claude's reminders show their text at once, not behind the secret number (his choice, v318)
            int added = addAlarms(c, al, true);
            if (added == 0 && al.length() == 0) {
                // no hour: it shows now, as a notification (and in «التذكيرات»)
                Notifs.post(c, new JSONObject().put("title", "من Claude").put("body", r.optString("text")).put("tag", "claude-" + r.optString("id")));
            }
            android.util.Log.i("WaiClaude", "took " + r.optString("id") + " alarms " + added);
            MainActivity.deliver(c, new JSONObject().put("type", "claude-rem").put("r", r).put("ts", System.currentTimeMillis()));
        } catch (Exception ignored) {
        }
    }

    /** The stopped reminder's sound and notification (and with it its window), if one of its times rang lately. */
    private static void stopShowing(android.content.Context c, String rid) {
        Voice.stopIfRem(rid);
        for (String k : Store.rangKeys(c)) if (rid.equals(Store.remIdOf(k))) Notifs.cancel(c, k);
    }

    /** Alarms in the page's own keys, set in the phone's alarm clock now (each once); «cc»: Claude's (v318). */
    static int addAlarms(android.content.Context c, JSONArray al, boolean cc) throws org.json.JSONException {
        JSONObject cfg = Store.alarms(c);
        JSONArray list = cfg.optJSONArray("list");
        if (list == null) list = new JSONArray();
        long now = System.currentTimeMillis();
        int added = 0;
        for (int i = 0; i < al.length(); i++) {
            JSONObject a = al.optJSONObject(i);
            if (a == null || a.optString("key").isEmpty() || a.optLong("at") < now - 60_000 || Alarms.find(list, a.optString("key")) != null) continue;
            if (cc) a.put("cc", true);
            list.put(a);
            added++;
        }
        if (added > 0) {
            cfg.put("list", list);
            Store.setAlarms(c, cfg);
            Alarms.schedule(c);
        }
        return added;
    }
}
