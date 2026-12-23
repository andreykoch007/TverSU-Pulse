package ru.tversu.pulse;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.app.ProgressDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Проверяет последний релиз на GitHub, скачивает APK и передаёт его системному установщику. */
final class Updater {
    static final String REPO = "andreykoch007/TverSU-Pulse";
    private static boolean busy;
    private static String[] waitingForPermission; // {версия, ссылка}

    static String installedVersion(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; }
        catch (PackageManager.NameNotFoundException e) { return "0"; }
    }

    /** Сравнение "v2.0.10" и "2.0.9" по числам. */
    static boolean newer(String latest, String current) {
        String[] a = latest.replaceAll("^[^0-9]+", "").split("[^0-9]+"), b = current.split("[^0-9]+");
        for (int i = 0; i < Math.max(a.length, b.length); i++) {
            long x = i < a.length && a[i].length() > 0 ? Long.parseLong(a[i]) : 0;
            long y = i < b.length && b[i].length() > 0 ? Long.parseLong(b[i]) : 0;
            if (x != y) return x > y;
        }
        return false;
    }

    /** manual = по кнопке: сообщать о любом результате и не учитывать «Позже». */
    static void check(final Activity a, final boolean manual) {
        final SharedPreferences p = a.getSharedPreferences("update", Context.MODE_PRIVATE);
        if (busy || (!manual && System.currentTimeMillis() - p.getLong("checked", 0) < 3 * 3600000L)) return;
        busy = true;
        new Thread(new Runnable() { public void run() {
            String version = null, url = null, notes = "", problem = null;
            try {
                HttpURLConnection h = (HttpURLConnection) new URL("https://api.github.com/repos/" + REPO + "/releases/latest").openConnection();
                h.setConnectTimeout(10000);
                h.setReadTimeout(10000);
                h.setRequestProperty("Accept", "application/vnd.github+json");
                h.setRequestProperty("User-Agent", "TverSUPulse");
                if (h.getResponseCode() != 200) {
                    problem = h.getResponseCode() == 404 ? "Релиз не найден. Репозиторий должен быть публичным." : "GitHub временно недоступен.";
                } else {
                    InputStream in = h.getInputStream();
                    ByteArrayOutputStream buf = new ByteArrayOutputStream();
                    byte[] b = new byte[8192];
                    for (int n; (n = in.read(b)) > 0; ) buf.write(b, 0, n);
                    in.close();
                    JSONObject r = new JSONObject(buf.toString("UTF-8"));
                    version = r.getString("tag_name");
                    notes = r.isNull("body") ? "" : r.optString("body");
                    JSONArray assets = r.getJSONArray("assets");
                    for (int i = 0; i < assets.length(); i++) {
                        JSONObject x = assets.getJSONObject(i);
                        if (x.getString("name").toLowerCase().endsWith(".apk")) { url = x.getString("browser_download_url"); break; }
                    }
                    p.edit().putLong("checked", System.currentTimeMillis()).apply();
                }
            } catch (Exception e) { problem = "Не удалось проверить обновления. Проверьте интернет."; }
            final String v = version, u = url, text = notes, err = problem;
            a.runOnUiThread(new Runnable() { public void run() {
                busy = false;
                if (a.isFinishing()) return;
                if (err != null) { if (manual) toast(a, err); return; }
                if (!newer(v, installedVersion(a))) { if (manual) toast(a, "У вас последняя версия (" + installedVersion(a) + ")"); return; }
                if (u == null || !u.startsWith("https://github.com/")) { if (manual) toast(a, "В релизе " + v + " нет APK-файла"); return; }
                if (!manual && v.equals(p.getString("skipped", "")) && System.currentTimeMillis() - p.getLong("skippedAt", 0) < 86400000L) return;
                new AlertDialog.Builder(a)
                        .setTitle("Доступна новая версия " + v)
                        .setMessage(text.length() > 600 ? text.substring(0, 600) + "…" : text.length() > 0 ? text : "Скачать и установить обновление? Ваши данные сохранятся.")
                        .setPositiveButton("Обновить", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) { install(a, v, u); }
                        })
                        .setNegativeButton("Позже", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) {
                                p.edit().putString("skipped", v).putLong("skippedAt", System.currentTimeMillis()).apply();
                            }
                        })
                        .show();
            }});
        }}).start();
    }

    /** Вызывается при возврате в приложение: продолжить после выдачи разрешения на установку. */
    static void resume(Activity a) {
        String[] w = waitingForPermission;
        waitingForPermission = null;
        if (w != null && allowed(a)) install(a, w[0], w[1]);
    }

    private static boolean allowed(Context c) {
        try { return (Boolean) PackageManager.class.getMethod("canRequestPackageInstalls").invoke(c.getPackageManager()); }
        catch (Exception e) { return true; }
    }

    private static void install(final Activity a, final String version, final String url) {
        if (!allowed(a)) {
            waitingForPermission = new String[]{version, url};
            toast(a, "Разрешите установку из этого приложения и вернитесь назад");
            a.startActivity(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES", Uri.parse("package:" + a.getPackageName())));
            return;
        }
        final ProgressDialog progress = new ProgressDialog(a);
        progress.setTitle("Загрузка " + version);
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        progress.setMax(100);
        progress.setCancelable(false);
        progress.show();
        new Thread(new Runnable() { public void run() {
            PackageInstaller.Session session = null;
            try {
                HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
                h.setConnectTimeout(15000);
                h.setReadTimeout(30000);
                if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
                long total = h.getContentLength(), done = 0;
                PackageInstaller installer = a.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(a.getPackageName()); // чужой пакет установить не получится
                int id = installer.createSession(params);
                session = installer.openSession(id);
                InputStream in = h.getInputStream();
                OutputStream out = session.openWrite("update.apk", 0, -1);
                byte[] b = new byte[65536];
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);
                    done += n;
                    if (total > 0) progress.setProgress((int) (done * 100 / total));
                }
                session.fsync(out);
                out.close();
                in.close();
                PendingIntent result = PendingIntent.getBroadcast(a, id, new Intent(a, InstallReceiver.class),
                        PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? 0x02000000 : 0)); // FLAG_MUTABLE
                session.commit(result.getIntentSender());
                session.close();
                a.runOnUiThread(new Runnable() { public void run() { progress.dismiss(); } });
            } catch (Exception e) {
                android.util.Log.e("Pulse", "update", e);
                if (session != null) try { session.abandon(); } catch (Exception ignored) { }
                a.runOnUiThread(new Runnable() { public void run() {
                    progress.dismiss();
                    toast(a, "Не удалось скачать обновление. Попробуйте ещё раз.");
                }});
            }
        }}).start();
    }

    private static void toast(Context c, String text) { Toast.makeText(c, text, Toast.LENGTH_LONG).show(); }
}
