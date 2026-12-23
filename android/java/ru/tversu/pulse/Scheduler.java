package ru.tversu.pulse;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Напоминания на 14 дней вперёд: по одному системному будильнику на каждое. */
final class Scheduler {
    static synchronized void save(Context c, String json) {
        c.getSharedPreferences("alarms", Context.MODE_PRIVATE).edit().putString("items", json).apply();
        apply(c, json);
    }

    static synchronized void restore(Context c) {
        apply(c, c.getSharedPreferences("alarms", Context.MODE_PRIVATE).getString("items", "[]"));
    }

    private static PendingIntent slot(Context c, int i, Intent intent) {
        return PendingIntent.getBroadcast(c, i, intent, PendingIntent.FLAG_UPDATE_CURRENT | Notifs.IMMUTABLE);
    }

    private static void apply(Context c, String json) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        SharedPreferences p = c.getSharedPreferences("alarms", Context.MODE_PRIVATE);
        for (int i = 0; i < p.getInt("count", 0); i++) am.cancel(slot(c, i, new Intent(c, AlarmReceiver.class)));
        int count = 0;
        try {
            JSONArray items = new JSONArray(json);
            long now = System.currentTimeMillis();
            for (int i = 0; i < items.length() && count < 60; i++) {
                JSONObject o = items.getJSONObject(i);
                long at = (long) o.getDouble("fireAtMs");
                String tag = o.getString("tag");
                if (at < now - 5 * 60000 || Notifs.wasSent(c, tag)) continue;
                Intent in = new Intent(c, AlarmReceiver.class)
                        .putExtra("tag", tag).putExtra("title", o.getString("title"))
                        .putExtra("body", o.optString("body")).putExtra("tab", o.optString("tab", "tasks"));
                PendingIntent pi = slot(c, count++, in);
                try { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, Math.max(at, now + 2000), pi); }
                catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, Math.max(at, now + 2000), pi); }
            }
        } catch (Exception e) { android.util.Log.e("Pulse", "schedule", e); }
        p.edit().putInt("count", count).apply();
    }
}
