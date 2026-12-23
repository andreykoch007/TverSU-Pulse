package ru.tversu.pulse;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

final class Widgets {
    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (Class<?> cls : new Class<?>[]{ScheduleWidget.class, DeadlineWidget.class}) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, cls));
            if (ids.length == 0) continue;
            for (int id : ids) render(c, m, id, cls == ScheduleWidget.class);
            m.notifyAppWidgetViewDataChanged(ids, R.id.list);
        }
    }

    static void render(Context c, AppWidgetManager m, int id, boolean schedule) {
        String tab = schedule ? "schedule" : "tasks";
        RemoteViews v = new RemoteViews(c.getPackageName(), schedule ? R.layout.widget_timetable : R.layout.widget);
        if (schedule) {
            Lessons.Day d = Lessons.current(c);
            v.setTextViewText(R.id.subtitle, d.subtitle);
            v.setOnClickPendingIntent(R.id.logo, Notifs.openApp(c, tab, 101));
            v.setOnClickPendingIntent(R.id.subtitle, Notifs.openApp(c, tab, 101));
            v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 301,
                    new Intent(c, RefreshReceiver.class), PendingIntent.FLAG_UPDATE_CURRENT | Notifs.IMMUTABLE));
        } else {
            v.setTextViewText(R.id.header, "Дедлайны");
        }
        v.setTextViewText(R.id.empty, schedule ? "Ближайших пар нет.\nОткройте приложение, чтобы обновить." : "Несданных заданий нет.");
        Intent service = new Intent(c, WidgetService.class).putExtra("schedule", schedule);
        service.setData(Uri.parse("pulse://widget/" + tab + "/" + id));
        v.setRemoteAdapter(R.id.list, service);
        v.setEmptyView(R.id.list, R.id.empty);
        v.setOnClickPendingIntent(R.id.header, Notifs.openApp(c, tab, schedule ? 101 : 102));
        v.setOnClickPendingIntent(R.id.empty, Notifs.openApp(c, tab, schedule ? 101 : 102));
        // шаблон нажатия на строку должен быть изменяемым (FLAG_MUTABLE)
        Intent open = new Intent(c, MainActivity.class).putExtra("tab", tab).setAction("row." + tab)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(c, schedule ? 201 : 202, open,
                PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? 0x02000000 : 0)));
        m.updateAppWidget(id, v);
    }
}
