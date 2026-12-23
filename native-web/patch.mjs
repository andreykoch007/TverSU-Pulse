// Накладывает Android-изменения на копию веб-приложения (build/web).
// Если веб-версия сильно изменится и фрагмент не найдётся, сборка остановится с понятной ошибкой.
import fs from 'node:fs';
import path from 'node:path';
const [root, here] = [process.argv[2], path.dirname(new URL(import.meta.url).pathname)];
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, s) => fs.writeFileSync(path.join(root, f), s);
function sub(file, from, to, required = true) {
  const s = read(file);
  const out = s.replace(from, to);
  if (out === s) {
    const msg = `patch: в ${file} не найдено: ${from}`;
    if (required) throw new Error(msg);
    console.warn(msg);
  }
  write(file, out);
}
fs.mkdirSync(path.join(root, 'src/native'), { recursive: true });
const copy = (a, b) => fs.copyFileSync(path.join(here, a), path.join(root, b));
copy('bridge.ts', 'src/native/bridge.ts');
copy('firestore.ts', 'src/native/firestore.ts');
copy('auth.ts', 'src/native/auth.ts');
copy('firebase.ts', 'src/lib/firebase.ts');
copy('main.tsx', 'src/main.tsx');
copy('vite.config.mjs', 'vite.config.mjs');

// Напоминания
for (const name of ['syncPushScheduleWithServer', 'sendTestWebPush', 'registerPeriodicReminderSync', 'markReminderTagSentInSw'])
  sub('src/lib/backgroundReminders.ts', `export async function ${name}(`, `async function _web_${name}(`);
write('src/lib/backgroundReminders.ts', read('src/lib/backgroundReminders.ts') + fs.readFileSync(path.join(here, 'reminders.ts'), 'utf8'));

// Встроенная синхронизация: маршруты из server.ts выполняются прямо в приложении
let srv = read('server.ts');
const cut = (from, to) => {
  const a = srv.indexOf(from), b = srv.indexOf(to);
  if (a < 0 || b < 0 || b <= a) throw new Error('patch: не найден блок server.ts: ' + from);
  srv = srv.slice(0, a) + srv.slice(b);
};
const fa = srv.indexOf('function isPrivateOrBlockedIp(');
const fb = srv.indexOf('function stripHtmlPreserveLines(');
if (fa < 0 || fb < 0) throw new Error('patch: не найдена safeFetchText');
srv = srv.slice(0, fa) + fs.readFileSync(path.join(here, 'safeFetch.ts'), 'utf8') + srv.slice(fb);
cut('const PushSubscriptionSchema', 'interface CanvasCourseRaw');
cut('  // 5. Web Push', '  if (process.env.NODE_ENV');
const end = srv.indexOf('  if (process.env.NODE_ENV');
srv = srv.slice(0, end) + '}\n';
const za = srv.indexOf("import { z }");
const zb = srv.indexOf('const PORT');
const imports = srv.slice(za, zb).split('\n').filter((l) => /zod|icsParser|types/.test(l)).join('\n').replaceAll("'./src/", "'../");
const ca = srv.indexOf('const MAX_BODY_BYTES');
srv = imports + "\nimport { nativeGet } from './bridge';\nimport { app, type Request, type Response } from './router';\n" + srv.slice(ca);
srv = srv.replace(/async function startServer\(\) \{[\s\S]*?app\.get\('\/api\/health'/, "function registerRoutes() {\n  app.get('/api/health'") + 'registerRoutes();\n';
write('src/native/api.ts', srv);
copy('router.ts', 'src/native/router.ts');

// Интерфейс
const APP = 'src/App.tsx';
sub(APP, "    window.history.back();\n    window.setTimeout(() => {\n      window.close();", "    window.setTimeout(() => {\n      window.AndroidApp?.exit();");
sub(APP, '  const showInAppBanner = useCallback(', `  // Android: переход по нажатию на виджет/уведомление и данные для виджетов
  useEffect(() => {
    window.__openTab = (t) => { if ((TAB_ORDER as string[]).includes(t)) switchTab(t as TabId); };
    return () => { delete window.__openTab; };
  }, [switchTab]);
  useEffect(() => {
    if (dataLoading) return;
    const from = new Date().setHours(0, 0, 0, 0);
    window.AndroidApp?.widgetData(JSON.stringify({
      events: events.filter((e) => new Date(e.endAt).getTime() > from)
        .sort((a, b) => a.startAt.localeCompare(b.startAt)).slice(0, 60)
        .map((e) => ({ title: e.subject, start: new Date(e.startAt).getTime(), end: new Date(e.endAt).getTime(), place: e.location, teacher: e.teacher, type: e.eventType, source: e.source })),
      group: profile?.groupName || '',
      tasks: tasks.filter((t) => t.status !== 'done' && !t.archived && t.dueAt && new Date(t.dueAt).getTime() > Date.now() - 7 * 86400_000)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)).slice(0, 40)
        .map((t) => ({ title: t.title, subject: t.subject, due: new Date(t.dueAt).getTime() })),
    }));
  }, [events, tasks, dataLoading, profile?.groupName]);

  const showInAppBanner = useCallback(`);
write('src/components/PWAInstallButton.tsx', "import React from 'react';\nexport const PWAInstallButton: React.FC<{ compact?: boolean }> = () => null;\n");

// Тексты и лишние кнопки (необязательные замены)
const S = 'src/components/SyncSettingsView.tsx';
sub(S, /<button\s+type="button"\s+onClick=\{onSignOut\}[\s\S]*?<\/button>/, '', false);
sub(S, /<p className="mt-1 text-xs app-text-muted">Вход выполнен как \{userEmail\}<\/p>/, '<p className="mt-1 text-xs app-text-muted">Данные хранятся только на этом телефоне</p>', false);
sub(S, /После установки на рабочий стол телефона удерживайте[^<]*/, 'Удерживайте иконку приложения для быстрых ярлыков. Виджеты «Расписание» и «Дедлайны» добавляются на главный экран кнопками ниже или через меню виджетов.\n            ', false);
sub(S, /<PWAInstallButton compact \/>/, `{['schedule', 'tasks'].map((k) => (
                <button key={k} type="button" onClick={() => { if (!window.AndroidApp?.pinWidget(k)) alert('Добавьте виджет вручную: удерживайте пустое место на главном экране → Виджеты → ТвГУ Пульс.'); }}
                  className="inline-flex items-center gap-2 rounded-xl border app-border px-3.5 py-2 text-sm font-medium">
                  {k === 'schedule' ? 'Виджет расписания' : 'Виджет дедлайнов'}
                </button>
              ))}`, false);
const N = 'src/components/NotificationsView.tsx';
sub(N, 'Фоновый Web Push', 'Уведомления при закрытом приложении', false);
sub(N, 'Локальная проверка в фоне', 'Системные будильники Android', false);
sub(N, "'Включена (SW)'", "'Включены'", false);
sub(N, 'Разрешены в браузере', 'Разрешены', false);
sub(N, 'Заблокированы в настройках браузера', 'Заблокированы в настройках телефона', false);
sub(N, 'Проверить push-уведомление', 'Проверить уведомление', false);
sub(N, /Уведомления приходят через Web Push[^<]*/, 'Напоминания ставит сам Android, поэтому они приходят и при закрытом приложении. Список обновляется, когда вы открываете приложение.\n        ', false);
sub(N, /<p className="text-\[11px\] app-text-muted leading-relaxed">\s*Мы отправляем уведомления[\s\S]*?<\/p>/, '', false);
sub('src/components/EventModal.tsx', "mime === 'application/pdf' || ", '', false);
sub('src/components/EventModal.tsx', "mime.startsWith('text/')", "mime === 'text/plain'", false);

// Обновление данных при открытии приложения (не чаще раза в 15 минут)
sub(APP, '  // Periodic background sync when visible & online', `  const syncAllRef = useRef(handleSyncAll);
  syncAllRef.current = handleSyncAll;
  const hasSources = Boolean(profile?.groupName || profile?.lmsCalendarUrl || profile?.scheduleCalendarUrl || savedCanvasCreds?.token);
  useEffect(() => {
    if (!uid || !hasSources) return;
    const run = () => {
      const last = Number(localStorage.getItem('tversu_last_auto_sync') || 0);
      if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - last < 15 * 60_000) return;
      localStorage.setItem('tversu_last_auto_sync', String(Date.now()));
      void syncAllRef.current();
    };
    const t = window.setTimeout(run, 1500);
    document.addEventListener('visibilitychange', run);
    return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', run); };
  }, [uid, hasSources]);

  // Periodic background sync when visible & online`);

// Версия приложения и проверка обновлений
sub(S, '{/* 7. Account */}', `{/* Обновления */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Обновление приложения</h2>
          <p className="mt-1 text-xs app-text-muted">Установлена версия {window.AndroidApp?.version()}</p>
        </div>
        <button type="button" onClick={() => window.AndroidApp?.checkUpdate()}
          className="rounded-xl app-btn-primary px-4 py-2 text-sm font-medium">Проверить обновления</button>
      </section>

      {/* 7. Account */}`);
