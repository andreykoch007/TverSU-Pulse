package ru.tversu.pulse;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class WidgetService extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext(), intent.getBooleanExtra("schedule", true));
    }

    static class Factory implements RemoteViewsFactory {
        private final Context c;
        private final boolean schedule;
        private final List<String[]> rows = new ArrayList<String[]>();
        private List<JSONObject> lessons = new ArrayList<JSONObject>();

        Factory(Context c, boolean schedule) { this.c = c; this.schedule = schedule; }

        public void onCreate() {}
        public void onDestroy() {}

        public void onDataSetChanged() {
            rows.clear();
            if (schedule) { lessons = Lessons.current(c).items; return; }
            Locale ru = new Locale("ru");
            SimpleDateFormat day = new SimpleDateFormat("EE, d MMM", ru), time = new SimpleDateFormat("HH:mm", ru);
            long now = System.currentTimeMillis();
            try {
                JSONObject data = new JSONObject(c.getSharedPreferences("widget", Context.MODE_PRIVATE).getString("data", "{}"));
                JSONArray a = data.optJSONArray("tasks");
                for (int i = 0; a != null && i < a.length() && rows.size() < 20; i++) {
                    JSONObject o = a.getJSONObject(i);
                    long due = o.getLong("due");
                    String when = (due < now ? "Просрочено · " : "До ") + day.format(new Date(due)) + " " + time.format(new Date(due));
                    rows.add(new String[]{when + " · " + o.optString("subject"), o.getString("title"), due < now + 86400000L ? "hot" : ""});
                }
            } catch (Exception e) { android.util.Log.e("Pulse", "widget", e); }
        }

        public RemoteViews getViewAt(int i) {
            if (schedule) return i < lessons.size() ? Lessons.row(c, lessons.get(i)) : null;
            if (i >= rows.size()) return null;
            String[] r = rows.get(i);
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_row);
            v.setTextViewText(R.id.when, r[0]);
            v.setTextViewText(R.id.title, r[1]);
            v.setTextColor(R.id.when, c.getResources().getColor("hot".equals(r[2]) ? R.color.hot : R.color.muted));
            v.setOnClickFillInIntent(R.id.row, new Intent());
            return v;
        }

        public int getCount() { return schedule ? lessons.size() : rows.size(); }
        public RemoteViews getLoadingView() { return null; }
        public int getViewTypeCount() { return 1; }
        public long getItemId(int i) { return i; }
        public boolean hasStableIds() { return false; }
    }
}
