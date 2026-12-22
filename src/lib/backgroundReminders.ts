import {
  formatDateTimeRu,
  formatTimeRu,
  isTimeInQuietHours,
  toLocalDateKey,
} from './dateUtils';
import type { CalendarEvent, TaskItem, UserProfile } from './types';

export interface SwReminderSettings {
  notificationsEnabled: boolean;
  notifyMinutesBefore: number;
  morningSummaryEnabled: boolean;
  morningSummaryMinutes: number;
  deadline24hEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface ScheduledReminderItem {
  id: string;
  fireAtMs: number;
  title: string;
  body: string;
  tag: string;
  url?: string;
  tab: 'schedule' | 'tasks' | 'notifications';
  isMorningSummary?: boolean;
}

const REMINDER_DB_NAME = 'tversu_pulse_sw_reminders_v1';
const REMINDER_DB_VERSION = 1;
const STORE_STATE = 'state';
const STORE_SENT = 'sent';
export const PERIODIC_SYNC_TAG = 'tversu-pulse-reminders';

function openReminderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(REMINDER_DB_NAME, REMINDER_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SENT)) {
        db.createObjectStore(STORE_SENT, { keyPath: 'tag' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function extractReminderSettings(profile: UserProfile): SwReminderSettings {
  return {
    notificationsEnabled: profile.notificationsEnabled ?? true,
    notifyMinutesBefore: profile.notifyMinutesBefore ?? 1440,
    morningSummaryEnabled: profile.morningSummaryEnabled ?? true,
    morningSummaryMinutes: profile.morningSummaryMinutes ?? 30,
    deadline24hEnabled: profile.deadline24hEnabled ?? true,
    quietHoursEnabled: profile.quietHoursEnabled ?? true,
    quietHoursStart: profile.quietHoursStart ?? '23:00',
    quietHoursEnd: profile.quietHoursEnd ?? '07:30',
  };
}

function parseHm(value: string, fallback: number): number {
  const m = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback;
  return h * 60 + min;
}

/**
 * If a reminder falls inside quiet hours, shift its fire time forward to the end
 * of quiet hours so the user still receives it in the morning instead of losing it.
 */
function adjustForQuietHours(targetMs: number, settings: SwReminderSettings): number {
  if (!settings.quietHoursEnabled) return targetMs;
  const d = new Date(targetMs);
  if (!isTimeInQuietHours(d, settings.quietHoursStart, settings.quietHoursEnd)) {
    return targetMs;
  }
  const endMin = parseHm(settings.quietHoursEnd, 7 * 60 + 30);
  const startMin = parseHm(settings.quietHoursStart, 23 * 60);
  const curMin = d.getHours() * 60 + d.getMinutes();
  const adjusted = new Date(d);
  adjusted.setSeconds(0, 0);
  if (startMin > endMin && curMin >= startMin) {
    adjusted.setDate(adjusted.getDate() + 1);
  }
  adjusted.setHours(Math.floor(endMin / 60), endMin % 60, 0, 0);
  return adjusted.getTime();
}

/**
 * Builds the upcoming reminder queue (next 14 days) for both SW Periodic Sync
 * and the Web Push server scheduler.
 */
export function buildUpcomingReminders(
  profile: UserProfile,
  tasks: TaskItem[],
  events: CalendarEvent[],
  nowMs: number,
): ScheduledReminderItem[] {
  const settings = extractReminderSettings(profile);
  const horizonMs = nowMs + 14 * 24 * 60 * 60 * 1000;
  const minAllowedMs = nowMs - 5 * 60 * 1000;
  const out: ScheduledReminderItem[] = [];

  // 1. Morning summaries for upcoming classes (grouped by local date)
  if (settings.morningSummaryEnabled && events.length > 0) {
    const byDay = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const startMs = new Date(ev.startAt).getTime();
      if (!Number.isFinite(startMs) || startMs < nowMs - 15 * 60_000 || startMs > horizonMs) {
        continue;
      }
      const key = toLocalDateKey(ev.startAt);
      const list = byDay.get(key) ?? [];
      list.push(ev);
      byDay.set(key, list);
    }

    for (const [dayKey, list] of byDay.entries()) {
      if (profile.lastMorningSummaryDate === dayKey) continue;
      list.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
      const first = list[0];
      if (!first) continue;
      const firstStartMs = new Date(first.startAt).getTime();
      const rawFire = firstStartMs - settings.morningSummaryMinutes * 60_000;
      const fireAtMs = adjustForQuietHours(rawFire, settings);
      if (fireAtMs < minAllowedMs || fireAtMs > horizonMs) continue;

      const locText = first.location ? ` · ${first.location}` : '';
      out.push({
        id: `morning-${dayKey}`,
        fireAtMs,
        title: `Первая пара через ${settings.morningSummaryMinutes} мин`,
        body: `${first.subject} (${formatTimeRu(first.startAt)}${locText}). Всего пар сегодня: ${list.length}.`,
        tag: `morning-${dayKey}`,
        tab: 'schedule',
        isMorningSummary: true,
      });
    }
  }

  // 2. Task deadline reminders
  if (settings.notificationsEnabled && tasks.length > 0) {
    const stages: Array<{ stage: '24h' | '3h' | '1h' | 'custom'; leadMin: number; label: string }> = [
      { stage: '24h', leadMin: 24 * 60, label: 'Завтра сдача' },
      { stage: '3h', leadMin: 3 * 60, label: 'Осталось 3 часа' },
      { stage: '1h', leadMin: 60, label: 'Остался 1 час' },
    ];
    if (
      settings.notifyMinutesBefore > 0 &&
      settings.notifyMinutesBefore !== 1440 &&
      settings.notifyMinutesBefore !== 180 &&
      settings.notifyMinutesBefore !== 60
    ) {
      stages.push({
        stage: 'custom',
        leadMin: settings.notifyMinutesBefore,
        label: 'Напоминание о сдаче',
      });
    }

    for (const task of tasks) {
      if (task.status === 'done' || task.archived || !task.dueAt) continue;
      const dueMs = new Date(task.dueAt).getTime();
      if (!Number.isFinite(dueMs) || dueMs < nowMs || dueMs > horizonMs) continue;

      for (const s of stages) {
        if (s.stage === '24h' && !settings.deadline24hEnabled) continue;
        if (s.stage !== '24h' && s.stage !== 'custom' && s.leadMin > settings.notifyMinutesBefore) continue;
        if (s.stage !== 'custom' && task.notifiedStages.includes(s.stage)) continue;

        const rawFire = dueMs - s.leadMin * 60_000;
        const fireAtMs = adjustForQuietHours(rawFire, settings);
        if (fireAtMs < minAllowedMs || fireAtMs > dueMs) continue;

        const title =
          s.stage === '24h'
            ? `Завтра сдача по «${task.subject}»`
            : `${s.label}: ${task.subject}`;
        out.push({
          id: `task-${task.id}-${s.stage}`,
          fireAtMs,
          title: title.slice(0, 140),
          body: `${task.title} — до ${formatDateTimeRu(task.dueAt)}`.slice(0, 320),
          tag: `task-${task.id}-${s.stage}`,
          url: task.url || undefined,
          tab: 'tasks',
        });
      }
    }
  }

  out.sort((a, b) => a.fireAtMs - b.fireAtMs);
  return out.slice(0, 60);
}

export async function saveReminderSnapshotForSw(
  settings: SwReminderSettings,
  items: ScheduledReminderItem[],
): Promise<void> {
  try {
    const db = await openReminderDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      tx.objectStore(STORE_STATE).put({
        key: 'current',
        settings,
        items,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore storage errors silently
  }
}

export async function markReminderTagSentInSw(tag: string): Promise<void> {
  try {
    const db = await openReminderDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SENT, 'readwrite');
      tx.objectStore(STORE_SENT).put({ tag, sentAt: Date.now() });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export type PeriodicSyncStatus = 'registered' | 'unsupported' | 'denied';

export async function registerPeriodicReminderSync(): Promise<PeriodicSyncStatus> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const periodic = (reg as ServiceWorkerRegistration & {
      periodicSync?: {
        register: (tag: string, options: { minInterval: number }) => Promise<void>;
      };
    }).periodicSync;
    if (!periodic) return 'unsupported';
    await periodic.register(PERIODIC_SYNC_TAG, {
      minInterval: 15 * 60 * 1000,
    });
    return 'registered';
  } catch {
    return 'denied';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface PushSyncResult {
  status: 'active' | 'unsupported' | 'permission_needed' | 'error';
  persistentKeys?: boolean;
  error?: string;
}

export async function ensureWebPushSubscription(): Promise<{
  subscription: PushSubscription | null;
  persistentKeys: boolean;
  error?: string;
}> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { subscription: null, persistentKeys: false, error: 'Push API не поддерживается' };
  }

  const keyRes = await fetch('/api/push/vapid-public-key');
  if (!keyRes.ok) {
    return { subscription: null, persistentKeys: false, error: 'Сервер push недоступен' };
  }
  const keyData = (await keyRes.json()) as { publicKey?: string; persistent?: boolean };
  if (!keyData.publicKey) {
    return { subscription: null, persistentKeys: false, error: 'VAPID-ключ не получен' };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const applicationServerKey = urlBase64ToUint8Array(keyData.publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as unknown as BufferSource,
    });
  }

  return {
    subscription: sub,
    persistentKeys: Boolean(keyData.persistent),
  };
}

export async function syncPushScheduleWithServer(
  items: ScheduledReminderItem[],
): Promise<PushSyncResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { status: 'unsupported' };
  }
  if (Notification.permission !== 'granted') {
    return { status: 'permission_needed' };
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { status: 'unsupported' };
  }

  try {
    const { subscription, persistentKeys, error } = await ensureWebPushSubscription();
    if (!subscription) {
      return { status: 'error', error };
    }

    const res = await fetch('/api/push/schedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        reminders: items.map((r) => ({
          id: r.id,
          fireAtMs: r.fireAtMs,
          title: r.title,
          body: r.body,
          tag: r.tag,
          url: r.url || '',
          tab: r.tab,
        })),
      }),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return { status: 'error', error: data.error || 'Не удалось сохранить расписание push' };
    }

    return { status: 'active', persistentKeys };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Ошибка подключения push-канала',
    };
  }
}

export async function sendTestWebPush(): Promise<{ ok: boolean; error?: string }> {
  try {
    const { subscription, error } = await ensureWebPushSubscription();
    if (!subscription) return { ok: false, error };
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Ошибка отправки теста push' };
  }
}

export async function askSwToCheckRemindersNow(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    reg?.active?.postMessage({ type: 'CHECK_REMINDERS_NOW' });
  } catch {
    // Ignore
  }
}
