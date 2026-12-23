import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildUpcomingReminders,
  extractReminderSettings,
  markReminderTagSentInSw,
  registerPeriodicReminderSync,
  saveReminderSnapshotForSw,
  sendTestWebPush,
  syncPushScheduleWithServer,
  type PeriodicSyncStatus,
  type PushSyncResult,
} from '../lib/backgroundReminders';
import {
  formatDateTimeRu,
  formatTimeRu,
  getDeadlineUrgency,
  isTimeInQuietHours,
  toLocalDateKey,
} from '../lib/dateUtils';
import { markTaskNotified, updateUserSettings } from '../lib/firestoreSync';
import type { CalendarEvent, TaskItem, UserProfile } from '../lib/types';

export interface InAppBanner {
  id: number;
  title: string;
  body: string;
  tab?: 'schedule' | 'tasks' | 'notifications';
  url?: string;
}

async function showBrowserNotification(
  title: string,
  body: string,
  tag?: string,
  url?: string,
  tab: 'schedule' | 'tasks' | 'notifications' = 'tasks',
  urgent = false,
) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png?v=ny2',
          badge: '/pwa-192x192.png?v=ny2',
          tag,
          renotify: true,
          silent: false,
          requireInteraction: urgent,
          vibrate: [200, 100, 200],
          timestamp: Date.now(),
          data: { url, tab },
        } as NotificationOptions);
        return true;
      }
    }
    const n = new Notification(title, {
      body,
      icon: '/pwa-192x192.png?v=ny2',
      tag,
      renotify: true,
      silent: false,
      requireInteraction: urgent,
    } as NotificationOptions);
    if (url) {
      n.onclick = () => {
        window.focus();
        n.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function useDeadlineNotifier(
  uid: string | undefined,
  profile: UserProfile | null,
  tasks: TaskItem[],
  events: CalendarEvent[],
  nowMs: number,
  onInAppToast: (message: string) => void,
  onInAppBanner?: (banner: InAppBanner) => void,
) {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [pushState, setPushState] = useState<PushSyncResult>({
    status: 'permission_needed',
  });
  const [periodicSyncStatus, setPeriodicSyncStatus] = useState<PeriodicSyncStatus>('unsupported');

  const upcomingReminders = useMemo(() => {
    if (!profile) return [];
    return buildUpcomingReminders(profile, tasks, events, nowMs);
  }, [profile, tasks, events, nowMs]);

  const upcomingRef = useRef(upcomingReminders);
  upcomingRef.current = upcomingReminders;

  const lastPushSignatureRef = useRef('');

  // Keep IndexedDB snapshot fresh for Service Worker Periodic Sync (works offline & closed)
  useEffect(() => {
    if (!profile) return;
    const settings = extractReminderSettings(profile);
    void saveReminderSnapshotForSw(settings, upcomingReminders);
  }, [profile, upcomingReminders]);

  // Listen for live push messages forwarded by Service Worker while app is visible
  useEffect(() => {
    if (!onInAppBanner || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        title?: string;
        body?: string;
        tab?: 'schedule' | 'tasks' | 'notifications';
        url?: string;
      } | null;
      if (!data || data.type !== 'IN_APP_BANNER' || !data.title) return;
      onInAppBanner({
        id: Date.now(),
        title: data.title,
        body: data.body || '',
        tab: data.tab,
        url: data.url,
      });
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage);
  }, [onInAppBanner]);

  // Register Periodic Sync and sync Web Push schedule when permission is granted
  useEffect(() => {
    if (!uid || !profile) return;
    if (permission !== 'granted') {
      setPushState({
        status: permission === 'unsupported' ? 'unsupported' : 'permission_needed',
      });
      return;
    }

    const signature = upcomingReminders
      .map((r) => `${r.id}:${Math.round(r.fireAtMs / 60_000)}`)
      .join('|');

    const timer = window.setTimeout(() => {
      void registerPeriodicReminderSync().then(setPeriodicSyncStatus);
      if (lastPushSignatureRef.current !== signature) {
        lastPushSignatureRef.current = signature;
        void syncPushScheduleWithServer(upcomingReminders).then((result) => {
          setPushState(result);
          if (result.status === 'error') {
            lastPushSignatureRef.current = '';
          }
        });
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [uid, profile, permission, upcomingReminders]);

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      setPushState({ status: 'unsupported' });
      onInAppToast('Браузер не поддерживает системные уведомления — напоминания появятся внутри окна.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        const [pSync, pushRes] = await Promise.all([
          registerPeriodicReminderSync(),
          syncPushScheduleWithServer(upcomingRef.current),
        ]);
        setPeriodicSyncStatus(pSync);
        setPushState(pushRes);
        if (pushRes.status === 'active') {
          onInAppToast('Фоновые push-уведомления включены.');
        } else {
          onInAppToast('Уведомления включены.');
        }
      } else if (result === 'denied') {
        onInAppToast('Уведомления заблокированы в настройках браузера.');
      }
    } catch {
      onInAppToast('Не удалось запросить разрешение на уведомления.');
    }
  }, [onInAppToast]);

  const sendTestNotification = useCallback(async () => {
    const title = 'ТвГУ Пульс — тест уведомлений';
    const body = 'Напоминания о дедлайнах и утренней сводке пар работают корректно.';
    onInAppBanner?.({
      id: Date.now(),
      title,
      body,
      tab: 'notifications',
    });
    if (permission === 'granted') {
      const pushTest = await sendTestWebPush();
      if (pushTest.ok) {
        onInAppToast('Тестовое push-уведомление отправлено через фоновый канал.');
        return;
      }
    }
    const sent = await showBrowserNotification(
      title,
      body,
      `tversu-pulse-test-${Date.now()}`,
      undefined,
      'notifications',
      true,
    );
    if (sent) {
      onInAppToast('Тестовое уведомление отправлено.');
    } else {
      onInAppToast('Тест: разрешите уведомления в браузере, чтобы получать их в фоне.');
    }
  }, [permission, onInAppToast, onInAppBanner]);

  // Foreground fallback check (also marks tags in SW IndexedDB to prevent duplicates)
  useEffect(() => {
    if (!uid || !profile) return;
    if (!profile.notificationsEnabled && !profile.morningSummaryEnabled) return;

    const nowDate = new Date(nowMs);
    const inQuiet =
      (profile.quietHoursEnabled ?? true) &&
      isTimeInQuietHours(nowDate, profile.quietHoursStart ?? '23:00', profile.quietHoursEnd ?? '07:30');
    if (inQuiet) return;

    let cancelled = false;

    const check = async () => {
      // 1. Morning summary before first class of the day
      const morningEnabled = profile.morningSummaryEnabled ?? true;
      const morningLeadMin = profile.morningSummaryMinutes ?? 30;
      const todayKey = toLocalDateKey(nowDate);
      if (morningEnabled && profile.lastMorningSummaryDate !== todayKey && events.length > 0) {
        const todayEvents = events
          .filter((e) => toLocalDateKey(e.startAt) === todayKey)
          .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
        const first = todayEvents[0];
        if (first) {
          const diffMin = Math.round((new Date(first.startAt).getTime() - nowMs) / 60_000);
          if (diffMin <= morningLeadMin && diffMin >= -10) {
            const locText = first.location ? ` · ${first.location}` : '';
            const title = `Первая пара через ${Math.max(0, diffMin)} мин`;
            const body = `${first.subject} (${formatTimeRu(first.startAt)}${locText}). Всего пар сегодня: ${todayEvents.length}.`;
            const tag = `morning-${todayKey}`;
            const shown = await showBrowserNotification(title, body, tag, undefined, 'schedule', false);
            await markReminderTagSentInSw(tag);
            onInAppBanner?.({ id: Date.now(), title, body, tab: 'schedule' });
            if (!shown && !onInAppBanner) onInAppToast(`${title}: ${body}`);
            try {
              await updateUserSettings(uid, { lastMorningSummaryDate: todayKey });
            } catch {
              // Retry later when online
            }
            return;
          }
        }
      }

      // 2. Smart deadline notifications (including 24h explicit prompt)
      if (!profile.notificationsEnabled || tasks.length === 0) return;
      const leadMin = profile.notifyMinutesBefore ?? 1440;
      const deadline24hEnabled = profile.deadline24hEnabled ?? true;

      for (const task of tasks) {
        if (cancelled) return;
        if (task.status === 'done' || task.archived || !task.dueAt) continue;
        const u = getDeadlineUrgency(task.dueAt, task.status, nowMs);
        if (!u.stage) continue;
        if (u.stage === '24h' && !deadline24hEnabled) continue;
        if (u.diffMinutes > leadMin && u.stage !== 'overdue' && u.stage !== '24h') continue;
        if (task.notifiedStages.includes(u.stage)) continue;

        const heading =
          u.stage === 'overdue'
            ? `Просрочено: ${task.subject}`
            : u.stage === '24h'
              ? `Завтра сдача по «${task.subject}»`
              : `Дедлайн (${u.label}): ${task.subject}`;
        const body = `${task.title} — до ${formatDateTimeRu(task.dueAt)}`;
        const tag = `task-${task.id}-${u.stage}`;

        const isUrgent = u.stage === 'overdue' || u.stage === '1h' || u.stage === '3h';
        const shown = await showBrowserNotification(heading, body, tag, task.url, 'tasks', isUrgent);
        await markReminderTagSentInSw(tag);
        onInAppBanner?.({ id: Date.now(), title: heading, body, tab: 'tasks', url: task.url });
        if (!shown && !onInAppBanner) onInAppToast(`${heading}: ${task.title}`);
        try {
          await markTaskNotified(uid, task, u.stage);
        } catch {
          // Skip while offline
        }
        break;
      }
    };

    void check();
    return () => {
      cancelled = true;
    };
  }, [uid, profile, tasks, events, nowMs, onInAppToast, onInAppBanner]);

  return {
    permission,
    pushState,
    periodicSyncStatus,
    scheduledCount: upcomingReminders.length,
    requestPermission,
    sendTestNotification,
  };
}
