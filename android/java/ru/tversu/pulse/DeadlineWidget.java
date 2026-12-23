package ru.tversu.pulse;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

public class DeadlineWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) Widgets.render(c, m, id, false);
        m.notifyAppWidgetViewDataChanged(ids, R.id.list);
    }
}
