package ru.tversu.pulse;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import java.util.Map;

final class Notifs {
    static final int IMMUTABLE = 0x04000000; // PendingIntent.FLAG_IMMUTABLE

    static void createChannels(Context c) {
        channel(c, "deadlines", "Дедлайны");
        channel(c, "classes", "Пары и утренняя сводка");
    }

    /** IMPORTANCE_HIGH (4) даёт всплывающий баннер. API 26 вызывается через reflection. */
    private static void channel(Context c, String id, String name) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            Class<?> cls = Class.forName("android.app.NotificationChannel");
            Object ch = cls.getConstructor(String.class, CharSequence.class, int.class).newInstance(id, name, 4);
            cls.getMethod("enableVibration", boolean.class).invoke(ch, true);
            NotificationManager.class.getMethod("createNotificationChannel", cls)
                    .invoke(c.getSystemService(Context.NOTIFICATION_SERVICE), ch);
        } catch (Exception e) { android.util.Log.e("Pulse", "channel", e); }
    }

    static String permission(Context c) {
        try {
            boolean enabled = (Boolean) NotificationManager.class.getMethod("areNotificationsEnabled")
                    .invoke(c.getSystemService(Context.NOTIFICATION_SERVICE));
            boolean granted = Build.VERSION.SDK_INT < 33
                    || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
            if (enabled && granted) return "granted";
            boolean asked = c.getSharedPreferences("app", Context.MODE_PRIVATE).getBoolean("asked", false);
            return Build.VERSION.SDK_INT >= 33 && !asked ? "default" : "denied";
        } catch (Exception e) { return "granted"; }
    }

    static boolean wasSent(Context c, String tag) {
        return c.getSharedPreferences("sent", Context.MODE_PRIVATE).contains(tag);
    }

    static void markSent(Context c, String tag) {
        SharedPreferences p = c.getSharedPreferences("sent", Context.MODE_PRIVATE);
        SharedPreferences.Editor e = p.edit().putLong(tag, System.currentTimeMillis());
        long old = System.currentTimeMillis() - 30L * 86400000L;
        for (Map.Entry<String, ?> x : p.getAll().entrySet())
            if (x.getValue() instanceof Long && (Long) x.getValue() < old) e.remove(x.getKey());
        e.apply();
    }

    static PendingIntent openApp(Context c, String tab, int code) {
        Intent i = new Intent(c, MainActivity.class).putExtra("tab", tab).setAction("open." + tab)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | IMMUTABLE);
    }

    static void show(Context c, String tag, String title, String body, String tab, boolean urgent) {
        if (!"granted".equals(permission(c))) return;
        createChannels(c);
        Notification.Builder b = new Notification.Builder(c)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFF2B3E98)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
                .setContentIntent(openApp(c, tab, tag.hashCode()));
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                Notification.Builder.class.getMethod("setChannelId", String.class)
                        .invoke(b, "schedule".equals(tab) ? "classes" : "deadlines");
            } catch (Exception e) { android.util.Log.e("Pulse", "channelId", e); }
        }
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(tag, 1, b.build());
    }
}
