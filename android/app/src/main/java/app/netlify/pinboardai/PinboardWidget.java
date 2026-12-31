package app.netlify.pinboardai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.text.format.DateFormat;
import android.text.format.DateUtils;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Date;
import org.json.JSONArray;
import org.json.JSONObject;

/** The home screen widget: the next three reminders, and a button to add something. */
public class PinboardWidget extends AppWidgetProvider {

    static final String OPEN = "app.netlify.pinboardai.OPEN";
    private static final int[][] ROWS = {
        { R.id.row1, R.id.title1, R.id.when1 }, { R.id.row2, R.id.title2, R.id.when2 }, { R.id.row3, R.id.title3, R.id.when3 }
    };

    /** The app hands over what comes next; the widget works out "Today" and "Tomorrow" when it is drawn. */
    static void save(Context c, String items) {
        c.getSharedPreferences("widget", Context.MODE_PRIVATE).edit().putString("items", items).apply();
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, PinboardWidget.class));
        if (ids.length > 0) m.updateAppWidget(ids, draw(c));
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        m.updateAppWidget(ids, draw(c));
    }

    private static PendingIntent open(Context c, int code, String where) {
        Intent i = new Intent(c, MainActivity.class).setAction("open." + where).putExtra(OPEN, where).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String when(Context c, long at, boolean day) {
        String t = DateFormat.getTimeFormat(c).format(new Date(at));
        if (DateUtils.isToday(at)) return day ? c.getString(R.string.widget_today) : t;
        String d = DateUtils.isToday(at - DateUtils.DAY_IN_MILLIS)
            ? c.getString(R.string.widget_tomorrow)
            : DateUtils.formatDateTime(c, at, DateUtils.FORMAT_SHOW_WEEKDAY | DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_ABBREV_ALL | DateUtils.FORMAT_NO_YEAR);
        return day ? d : d + ", " + t;
    }

    static RemoteViews draw(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        JSONArray items;
        try {
            items = new JSONArray(c.getSharedPreferences("widget", Context.MODE_PRIVATE).getString("items", "[]"));
        } catch (Exception e) {
            items = new JSONArray();
        }
        long now = System.currentTimeMillis();
        for (int n = 0; n < ROWS.length; n++) {
            JSONObject o = items.optJSONObject(n);
            v.setViewVisibility(ROWS[n][0], o == null ? View.GONE : View.VISIBLE);
            if (o == null) continue;
            long at = o.optLong("at");
            boolean day = o.optBoolean("day"), late = day ? at < now && !DateUtils.isToday(at) : at < now;
            v.setTextViewText(ROWS[n][1], o.optString("title"));
            v.setTextViewText(ROWS[n][2], when(c, at, day));
            v.setTextColor(ROWS[n][2], c.getColor(late ? R.color.widget_late : R.color.widget_volt));
            v.setOnClickPendingIntent(ROWS[n][0], open(c, n + 1, "reminders?open=" + o.optString("id")));
        }
        v.setViewVisibility(R.id.empty, items.length() == 0 ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.widget, open(c, 10, "reminders"));
        v.setOnClickPendingIntent(R.id.add, open(c, 11, "add"));
        return v;
    }
}
