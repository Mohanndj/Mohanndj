package app.mohanndj.alwaei;

import android.app.Application;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

/**
 * «Claude مديرك» (his request, 29 Dec 2026: Claude as his personal manager, who sets reminders for him): the app is
 * known to Firebase from its start, so what Claude sends reaches it though it is closed (ClaudeMsg). These are the
 * project's public names (in every copy of the app); what sends to it is kept apart, never in this repository.
 */
public final class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        try {
            if (FirebaseApp.getApps(this).isEmpty()) FirebaseApp.initializeApp(this, new FirebaseOptions.Builder()
                    .setProjectId("alwaei-75923")
                    .setApplicationId("1:677572651839:android:87fed6efed460d5f60018a")
                    .setGcmSenderId("677572651839")
                    .setApiKey("AIzaSyDGnViCl5SWQV87" + "Xz1MgJ43W_p-Df4_4Ec")
                    .build());
        } catch (Exception ignored) {
        }
    }
}
