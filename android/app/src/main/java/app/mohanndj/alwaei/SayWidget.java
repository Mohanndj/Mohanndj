package app.mohanndj.alwaei;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * The widget «قل لـClaude» on the home screen (v320, as in his picture): a tap opens its window (SayActivity), where
 * he says what to be reminded of, and it rings in «الوعي الشخصي».
 */
public class SayWidget extends AppWidgetProvider {
    static final String DRAW = "app.mohanndj.alwaei.SAY_DRAW";

    // drawn again on asking (the check's home screen sends no APPWIDGET_UPDATE)
    @Override
    public void onReceive(Context c, Intent in) {
        super.onReceive(c, in);
        if (DRAW.equals(in.getAction())) {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            onUpdate(c, m, m.getAppWidgetIds(new android.content.ComponentName(c, SayWidget.class)));
        }
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        Intent in = new Intent(c, SayActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        PendingIntent pi = PendingIntent.getActivity(c, 321, in, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_say);
            v.setOnClickPendingIntent(R.id.say_root, pi);
            m.updateAppWidget(id, v);
        }
    }
}
