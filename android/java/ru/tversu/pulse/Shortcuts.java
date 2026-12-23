package ru.tversu.pulse;

import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import java.util.ArrayList;
import java.util.List;

/** Ярлыки по долгому нажатию на иконку (API 25, через reflection). */
final class Shortcuts {
    static void publish(Context c) {
        if (Build.VERSION.SDK_INT < 25) return;
        try {
            Class<?> builder = Class.forName("android.content.pm.ShortcutInfo$Builder");
            List<Object> list = new ArrayList<Object>();
            String[][] items = {{"schedule", "Расписание"}, {"tasks", "Задания"}, {"notifications", "Уведомления"}};
            for (String[] x : items) {
                Object b = builder.getConstructor(Context.class, String.class).newInstance(c, x[0]);
                builder.getMethod("setShortLabel", CharSequence.class).invoke(b, x[1]);
                builder.getMethod("setIcon", Icon.class).invoke(b, Icon.createWithResource(c, R.mipmap.ic_launcher));
                builder.getMethod("setIntent", Intent.class).invoke(b,
                        new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).putExtra("tab", x[0]));
                list.add(builder.getMethod("build").invoke(b));
            }
            Class<?> manager = Class.forName("android.content.pm.ShortcutManager");
            Object m = Context.class.getMethod("getSystemService", Class.class).invoke(c, manager);
            manager.getMethod("setDynamicShortcuts", List.class).invoke(m, list);
        } catch (Exception e) { android.util.Log.w("Pulse", "shortcuts", e); }
    }
}
