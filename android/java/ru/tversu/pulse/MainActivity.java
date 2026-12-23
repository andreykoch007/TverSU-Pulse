package ru.tversu.pulse;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final String HOST = "app.tversupulse.local";
    private static final String HOME = "https://" + HOST + "/";
    private static final int PICK_FILE = 1, NOTIFY_PERMISSION = 2;
    private final ExecutorService pool = Executors.newFixedThreadPool(6);
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                return HOST.equals(u.getHost()) ? asset(u.getPath()) : null;
            }
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                open(r.getUrl().toString());
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, PICK_FILE); }
                catch (Exception e) { fileCallback = null; return false; }
                return true;
            }
        });
        Notifs.createChannels(this);
        Shortcuts.publish(this);
        String tab = getIntent().getStringExtra("tab");
        web.loadUrl(HOME + (tab != null ? "?tab=" + Uri.encode(tab) : ""));
    }

    @Override protected void onResume() {
        super.onResume();
        Updater.resume(this);
        Updater.check(this, false);
    }

    private WebResourceResponse asset(String path) {
        if (path == null || path.equals("/")) path = "/index.html";
        String mime = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css"
                : path.endsWith(".html") ? "text/html" : path.endsWith(".svg") ? "image/svg+xml"
                : path.endsWith(".png") ? "image/png" : path.endsWith(".jpg") ? "image/jpeg"
                : path.endsWith(".json") ? "application/json" : "application/octet-stream";
        try {
            return new WebResourceResponse(mime, "UTF-8", getAssets().open("web" + path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    private void open(String url) {
        Uri u = Uri.parse(url);
        String scheme = u.getScheme();
        if (!"http".equals(scheme) && !"https".equals(scheme) && !"mailto".equals(scheme) && !"tel".equals(scheme)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
        catch (Exception e) { Toast.makeText(this, "Нет приложения, чтобы открыть ссылку", Toast.LENGTH_SHORT).show(); }
    }

    private void js(final String code) {
        runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(code, null); } });
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String tab = intent.getStringExtra("tab");
        if (tab != null) js("window.__openTab && window.__openTab(" + JSONObject.quote(tab) + ")");
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK_FILE || fileCallback == null) return;
        List<Uri> uris = new ArrayList<Uri>();
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                for (int i = 0; i < data.getClipData().getItemCount(); i++) uris.add(data.getClipData().getItemAt(i).getUri());
            } else if (data.getData() != null) uris.add(data.getData());
        }
        fileCallback.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
        fileCallback = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (code == NOTIFY_PERMISSION) js("window.__permission && window.__permission('" + Notifs.permission(this) + "')");
    }

    class Bridge {
        /** Запрос к расписанию и ЛМС напрямую с телефона. Редиректы обрабатывает веб-часть. */
        @JavascriptInterface public void http(final String id, final String url, final String headers) {
            pool.execute(new Runnable() { public void run() {
                int status = 0;
                String location = "", error = "";
                byte[] body = new byte[0];
                HttpURLConnection c = null;
                try {
                    URL u = new URL(url);
                    if (!u.getProtocol().equals("https") && !u.getProtocol().equals("http")) throw new IOException();
                    c = (HttpURLConnection) u.openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(12000);
                    c.setReadTimeout(12000);
                    JSONObject h = new JSONObject(headers);
                    for (Iterator<String> k = h.keys(); k.hasNext(); ) { String n = k.next(); c.setRequestProperty(n, h.getString(n)); }
                    status = c.getResponseCode();
                    String loc = c.getHeaderField("Location");
                    if (loc != null) location = loc;
                    InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        byte[] buf = new byte[8192];
                        for (int n; (n = in.read(buf)) > 0; ) {
                            out.write(buf, 0, n);
                            if (out.size() > 2 * 1024 * 1024) { error = "Ответ сервера превышает 2 МБ."; break; }
                        }
                        in.close();
                        body = out.toByteArray();
                    }
                } catch (Exception e) {
                    error = "Нет связи с сервером. Проверьте интернет и ссылку.";
                } finally {
                    if (c != null) c.disconnect();
                }
                js("window.__http(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(location) + ",'"
                        + Base64.encodeToString(body, Base64.NO_WRAP) + "'," + JSONObject.quote(error) + ")");
            }});
        }
        @JavascriptInterface public String permission() { return Notifs.permission(MainActivity.this); }
        @JavascriptInterface public void requestPermission() {
            runOnUiThread(new Runnable() { public void run() {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    getSharedPreferences("app", MODE_PRIVATE).edit().putBoolean("asked", true).apply();
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, NOTIFY_PERMISSION);
                } else {
                    String p = Notifs.permission(MainActivity.this);
                    if (!"granted".equals(p)) {
                        startActivity(new Intent("android.settings.APP_NOTIFICATION_SETTINGS")
                                .putExtra("android.provider.extra.APP_PACKAGE", getPackageName()));
                    }
                    js("window.__permission && window.__permission('" + p + "')");
                }
            }});
        }
        @JavascriptInterface public void notify(String tag, String title, String body, String tab, boolean urgent) {
            Notifs.show(MainActivity.this, tag, title, body, tab, urgent);
        }
        @JavascriptInterface public void markSent(String tag) { Notifs.markSent(MainActivity.this, tag); }
        @JavascriptInterface public void schedule(String json) { Scheduler.save(MainActivity.this, json); }
        @JavascriptInterface public void widgetData(String json) {
            getSharedPreferences("widget", MODE_PRIVATE).edit().putString("data", json).apply();
            Widgets.updateAll(MainActivity.this);
        }
        @JavascriptInterface public void openExternal(final String url) {
            runOnUiThread(new Runnable() { public void run() { open(url); } });
        }
        @JavascriptInterface public boolean pinWidget(String kind) {
            if (Build.VERSION.SDK_INT < 26) return false;
            try {
                ComponentName cn = new ComponentName(MainActivity.this, "schedule".equals(kind) ? ScheduleWidget.class : DeadlineWidget.class);
                Object ok = AppWidgetManager.class.getMethod("requestPinAppWidget", ComponentName.class, Bundle.class, android.app.PendingIntent.class)
                        .invoke(AppWidgetManager.getInstance(MainActivity.this), cn, null, null);
                return (Boolean) ok;
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void saveFile(String name, String mime, String base64) {
            String message;
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put("_display_name", safe);
                    v.put("mime_type", mime);
                    Uri uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                    OutputStream out = getContentResolver().openOutputStream(uri);
                    out.write(bytes);
                    out.close();
                    message = "Сохранено в «Загрузки»: " + safe;
                } else {
                    File f = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), safe);
                    FileOutputStream out = new FileOutputStream(f);
                    out.write(bytes);
                    out.close();
                    message = "Сохранено: " + f.getAbsolutePath();
                }
            } catch (Exception e) { message = "Не удалось сохранить файл"; }
            final String m = message;
            runOnUiThread(new Runnable() { public void run() { Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show(); } });
        }
        @JavascriptInterface public String version() { return Updater.installedVersion(MainActivity.this); }
        @JavascriptInterface public void checkUpdate() {
            runOnUiThread(new Runnable() { public void run() { Updater.check(MainActivity.this, true); } });
        }
        @JavascriptInterface public void exit() {
            runOnUiThread(new Runnable() { public void run() { finish(); } });
        }
    }
}
