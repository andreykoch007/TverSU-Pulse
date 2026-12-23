package ru.tversu.pulse;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Кнопка ⟳ в виджете: заново загружает расписание группы, не открывая приложение. */
public class RefreshReceiver extends BroadcastReceiver {
    @Override public void onReceive(final Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        final PendingResult pending = goAsync();
        new Thread(new Runnable() { public void run() {
            String message;
            try {
                SharedPreferences p = c.getSharedPreferences("widget", Context.MODE_PRIVATE);
                JSONObject data = new JSONObject(p.getString("data", "{}"));
                String group = data.optString("group");
                if (group.length() == 0) {
                    message = "Сначала выберите группу в приложении";
                } else {
                    List<JSONObject> list = new ArrayList<JSONObject>();
                    load(group, 0, list);
                    if (list.isEmpty()) throw new Exception("empty");
                    try { load(group, 1, list); } catch (Exception ignored) { }
                    // пары, добавленные вручную или из своего календаря, сохраняются
                    JSONArray old = data.optJSONArray("events");
                    for (int i = 0; old != null && i < old.length(); i++)
                        if (!"tversu_site".equals(old.getJSONObject(i).optString("source"))) list.add(old.getJSONObject(i));
                    Collections.sort(list, new Comparator<JSONObject>() {
                        public int compare(JSONObject a, JSONObject b) { return Long.valueOf(a.optLong("start")).compareTo(b.optLong("start")); }
                    });
                    JSONArray fresh = new JSONArray();
                    long from = System.currentTimeMillis() - 86400000L;
                    for (JSONObject o : list) if (o.optLong("end") > from && fresh.length() < 60) fresh.put(o);
                    p.edit().putString("data", data.put("events", fresh).toString()).apply();
                    message = "Расписание обновлено";
                }
            } catch (Exception e) {
                message = "Не удалось обновить расписание";
            }
            Widgets.updateAll(c);
            final String m = message;
            new Handler(Looper.getMainLooper()).post(new Runnable() { public void run() {
                Toast.makeText(c, m, Toast.LENGTH_SHORT).show();
                pending.finish();
            }});
        }}).start();
    }

    private static void load(String group, int type, List<JSONObject> out) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL("https://timetable.tversu.ru/api/v3/timetable?group_name="
                + Uri.encode(group) + "&type=" + type).openConnection();
        h.setConnectTimeout(4000);
        h.setReadTimeout(4000);
        h.setRequestProperty("Accept", "application/json");
        InputStream in = h.getInputStream();
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        for (int n; (n = in.read(b)) > 0 && buf.size() < 2000000; ) buf.write(b, 0, n);
        in.close();
        JSONObject json = new JSONObject(buf.toString("UTF-8"));
        JSONArray times = json.optJSONArray("lessonTimeData"), rows = json.optJSONArray("lessonsContainers");
        SimpleDateFormat f = new SimpleDateFormat("dd.MM.yyyy HH:mm", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Europe/Moscow"));
        Pattern range = Pattern.compile("(\\d{1,2}:\\d{2})\\s*[-–]\\s*(\\d{1,2}:\\d{2})");
        for (int i = 0; rows != null && i < rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            JSONArray t = row.optJSONArray("texts");
            String date = row.optString("date").trim();
            if (t == null || date.length() == 0 || text(t, 1).length() == 0) continue;
            String start = "", end = "";
            Matcher m = range.matcher(text(t, 0));
            if (m.find()) { start = m.group(1); end = m.group(2); }
            else if (times != null && times.optJSONObject(row.optInt("lessonNumber", -1)) != null) {
                JSONObject x = times.optJSONObject(row.optInt("lessonNumber"));
                start = x.optString("start");
                end = x.optString("end");
            }
            if (start.length() == 0) continue;
            long s = f.parse(date + " " + start).getTime();
            long e = end.length() > 0 ? f.parse(date + " " + end).getTime() : s + 95 * 60000L;
            String raw = text(t, 1), title = raw, kind = raw;
            Matcher k = Pattern.compile("^(.+?)\\s*\\(([^)]+)\\)\\s*$").matcher(raw);
            if (k.find()) { title = k.group(1); kind = k.group(2); }
            kind = kind.toLowerCase(new Locale("ru"));
            String type2 = kind.matches(".*(экзамен|зач[её]т|консультац|коллоквиум|пересдач).*") ? "exam"
                    : kind.contains("лаб") ? "lab" : kind.matches(".*(практич|семинар).*") || kind.equals("пр") ? "practice"
                    : kind.contains("лек") ? "lecture" : "other";
            String place = text(t, 3);
            out.add(new JSONObject().put("title", title).put("start", s).put("end", e).put("type", type2)
                    .put("teacher", text(t, 2)).put("place", place.startsWith("http") ? "Онлайн" : place).put("source", "tversu_site"));
        }
    }

    private static String text(JSONArray a, int i) {
        return a.isNull(i) ? "" : a.optString(i).trim();
    }
}
