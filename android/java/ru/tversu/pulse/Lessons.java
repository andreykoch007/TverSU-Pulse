package ru.tversu.pulse;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Пары ближайшего учебного дня для виджета. */
final class Lessons {
    static class Day {
        String subtitle = "Нет ближайших пар";
        List<JSONObject> items = new ArrayList<JSONObject>();
    }

    static Day current(Context c) {
        Day day = new Day();
        long now = System.currentTimeMillis();
        Locale ru = new Locale("ru");
        SimpleDateFormat key = new SimpleDateFormat("yyyyMMdd", ru);
        try {
            JSONArray a = new JSONObject(c.getSharedPreferences("widget", Context.MODE_PRIVATE).getString("data", "{}")).optJSONArray("events");
            if (a == null) return day;
            String target = null;
            long first = 0;
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (o.getLong("end") < now) continue;
                if (target == null || o.getLong("start") < first) { first = o.getLong("start"); target = key.format(new Date(first)); }
            }
            if (target == null) return day;
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (target.equals(key.format(new Date(o.getLong("start"))))) day.items.add(o);
            }
            String date = new SimpleDateFormat("EEEE, d MMMM", ru).format(new Date(first));
            int n = day.items.size();
            String word = n % 10 == 1 && n % 100 != 11 ? "пара" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "пары" : "пар";
            day.subtitle = date.substring(0, 1).toUpperCase(ru) + date.substring(1) + "  •  " + n + " " + word;
        } catch (Exception e) { android.util.Log.e("Pulse", "lessons", e); }
        return day;
    }

    static RemoteViews row(Context c, JSONObject o) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_lesson);
        String type = o.optString("type");
        String label = "Занятие";
        int bg = R.drawable.badge_other, color = 0xFFC3CCDD;
        if ("practice".equals(type)) { label = "Практика"; bg = R.drawable.badge_practice; color = 0xFF67D3F5; }
        else if ("lecture".equals(type)) { label = "Лекция"; bg = R.drawable.badge_lecture; color = 0xFFB6A8FF; }
        else if ("lab".equals(type)) { label = "Лаб."; bg = R.drawable.badge_lab; color = 0xFF6EE7C0; }
        else if ("exam".equals(type)) { label = "Экзамен"; bg = R.drawable.badge_exam; color = 0xFFFF9BB0; }
        SimpleDateFormat time = new SimpleDateFormat("HH:mm", Locale.US);
        long start = o.optLong("start"), end = o.optLong("end"), now = System.currentTimeMillis();
        String when = time.format(new Date(start)) + " – " + time.format(new Date(end));
        if (start <= now && now < end) when += "  •  идёт сейчас";
        String teacher = o.optString("teacher"), place = o.optString("place");
        String meta = teacher + (teacher.length() > 0 && place.length() > 0 ? "  •  " : "") + place;
        v.setTextViewText(R.id.badge, label);
        v.setTextColor(R.id.badge, color);
        v.setInt(R.id.badge, "setBackgroundResource", bg);
        v.setTextViewText(R.id.time, when);
        v.setTextViewText(R.id.title, o.optString("title"));
        v.setTextColor(R.id.title, end < now ? 0xFF7D879B : 0xFFFFFFFF); // прошедшие пары приглушены
        v.setTextViewText(R.id.meta, meta);
        v.setViewVisibility(R.id.meta, meta.length() > 0 ? android.view.View.VISIBLE : android.view.View.GONE);
        v.setOnClickFillInIntent(R.id.row, new Intent());
        return v;
    }
}
