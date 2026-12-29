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
        try {
            JSONObject r = new JSONObject(d.get("r") == null ? "{}" : d.get("r"));
            if (r.optString("id").isEmpty() || r.optString("text").isEmpty()) return;
            JSONArray al = new JSONArray(d.get("alarms") == null ? "[]" : d.get("alarms"));
            JSONObject cfg = Store.alarms(c);
            JSONArray list = cfg.optJSONArray("list");
            if (list == null) list = new JSONArray();
            String pin = cfg.optString("pin", "");
            long now = System.currentTimeMillis();
            int added = 0;
            for (int i = 0; i < al.length(); i++) {
                JSONObject a = al.optJSONObject(i);
                if (a == null || a.optString("key").isEmpty() || a.optLong("at") < now - 60_000 || Alarms.find(list, a.optString("key")) != null) continue;
                // behind the secret number (v287) as the page sends it: «🔒 تذكير», its text kept for its window
                if (!pin.isEmpty()) a.put("lock", true).put("full", a.optString("body")).put("body", "🔒 تذكير");
                list.put(a);
                added++;
            }
            if (added > 0) {
                cfg.put("list", list);
                Store.setAlarms(c, cfg);
                Alarms.schedule(c);
            } else if (al.length() == 0) {
                // no hour: it shows now, as a notification (and in «التذكيرات»)
                Notifs.post(c, new JSONObject().put("title", "من Claude").put("body", r.optString("text")).put("tag", "claude-" + r.optString("id")));
            }
            android.util.Log.i("WaiClaude", "took " + r.optString("id") + " alarms " + added);
            MainActivity.deliver(c, new JSONObject().put("type", "claude-rem").put("r", r).put("ts", now));
        } catch (Exception ignored) {
        }
    }
}
