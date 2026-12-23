package ru.tversu.pulse;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String tag = i.getStringExtra("tag");
        if (tag == null || Notifs.wasSent(c, tag)) return;
        Notifs.show(c, tag, i.getStringExtra("title"), i.getStringExtra("body"), i.getStringExtra("tab"), true);
        Notifs.markSent(c, tag);
        Widgets.updateAll(c);
    }
}
