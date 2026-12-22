import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

interface SwWindowClientLike {
  url: string;
  visibilityState?: string;
  focus(): Promise<SwWindowClientLike>;
  navigate?(url: string): Promise<SwWindowClientLike>;
  postMessage?(message: unknown): void;
}

interface SwClientsLike {
  matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SwWindowClientLike[]>;
  openWindow?(url: string): Promise<SwWindowClientLike | null>;
}

interface SwGlobalScopeLike {
  location: Location;
  registration: ServiceWorkerRegistration;
  clients: SwClientsLike;
  skipWaiting(): Promise<void>;
  addEventListener(type: string, listener: (event: Event) => void): void;
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
}

interface SwExtendableEventLike extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwPushEventLike extends SwExtendableEventLike {
  data?: {
    json(): unknown;
    text(): string;
  } | null;
}

interface SwNotificationEventLike extends SwExtendableEventLike {
  notification: Notification;
}

interface SwMessageEventLike extends SwExtendableEventLike {
  data?: { type?: string };
}

interface PeriodicSyncEventLike extends SwExtendableEventLike {
  tag: string;
}

declare const self: SwGlobalScopeLike;

interface SwReminderSettings {
  notificationsEnabled: boolean;
  notifyMinutesBefore: number;
  morningSummaryEnabled: boolean;
  morningSummaryMinutes: number;
  deadline24hEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

interface SwScheduledItem {
  id: string;
  fireAtMs: number;
  title: string;
  body: string;
  tag: string;
  url?: string;
  tab?: 'schedule' | 'tasks' | 'notifications';
  isMorningSummary?: boolean;
}

interface SwReminderState {
  key: string;
  settings: SwReminderSettings;
  items: SwScheduledItem[];
  updatedAt: number;
}

interface SwSentRecord {
  tag: string;
  sentAt: number;
}

const REMINDER_DB_NAME = 'tversu_pulse_sw_reminders_v1';
const REMINDER_DB_VERSION = 1;
const STORE_STATE = 'state';
const STORE_SENT = 'sent';
const PERIODIC_SYNC_TAG = 'tversu-pulse-reminders';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Workbox precache manifest injected by vite-plugin-pwa
precacheAndRoute(self.__WB_MANIFEST || []);

// SPA navigation fallback (skip /api/ routes)
try {
  const navHandler = createHandlerBoundToURL('/index.html');
  const navRoute = new NavigationRoute(navHandler, {
    denylist: [/^\/api\//],
  });
  registerRoute(navRoute);
} catch {
  // In dev mode /index.html may not be in precache manifest
}

// Runtime caching for Google Fonts
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);

function openSwDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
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

async function readReminderState(): Promise<SwReminderState | null> {
  try {
    const db = await openSwDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const req = tx.objectStore(STORE_STATE).get('current');
      req.onsuccess = () => {
        db.close();
        resolve((req.result as SwReminderState | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

async function wasTagSent(tag: string): Promise<boolean> {
  try {
    const db = await openSwDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SENT, 'readonly');
      const req = tx.objectStore(STORE_SENT).get(tag);
      req.onsuccess = () => {
        db.close();
        resolve(Boolean(req.result));
      };
      req.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

async function markTagSent(tag: string): Promise<void> {
  try {
    const db = await openSwDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SENT, 'readwrite');
      const record: SwSentRecord = { tag, sentAt: Date.now() };
      tx.objectStore(STORE_SENT).put(record);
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
    // Ignore storage errors
  }
}

function parseHm(value: string, fallback: number): number {
  const m = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback;
  return h * 60 + min;
}

function isQuietNow(settings: SwReminderSettings, now: Date): boolean {
  if (!settings.quietHoursEnabled) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = parseHm(settings.quietHoursStart, 23 * 60);
  const end = parseHm(settings.quietHoursEnd, 7 * 60 + 30);
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

function sanitizeNotificationUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw, self.location.origin);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return undefined;
  } catch {
    return undefined;
  }
}

async function checkAndFireDueReminders(): Promise<void> {
  const state = await readReminderState();
  if (!state || !Array.isArray(state.items) || state.items.length === 0) return;

  const now = new Date();
  const nowMs = now.getTime();
  if (isQuietNow(state.settings, now)) return;

  // Fire reminders whose fireAtMs has passed within the last 6 hours (to avoid stale spam)
  const staleCutoffMs = nowMs - 6 * 60 * 60 * 1000;
  let fired = 0;

  for (const item of state.items) {
    if (fired >= 3) break;
    if (item.fireAtMs > nowMs || item.fireAtMs < staleCutoffMs) continue;
    if (await wasTagSent(item.tag)) continue;

    const isUrgent = /просрочен|1 ч|3 ч/i.test(item.title);
    await self.registration.showNotification(item.title, {
      body: item.body,
      icon: '/pwa-192x192.png?v=ny2',
      badge: '/pwa-192x192.png?v=ny2',
      tag: item.tag,
      renotify: true,
      silent: false,
      requireInteraction: isUrgent,
      vibrate: [200, 100, 200],
      timestamp: Date.now(),
      data: {
        url: sanitizeNotificationUrl(item.url),
        tab: item.tab || (item.isMorningSummary ? 'schedule' : 'tasks'),
      },
    } as NotificationOptions);
    await markTagSent(item.tag);
    fired += 1;
  }
}

// Web Push notification handler — runs even when app is completely closed
self.addEventListener('push', (rawEvent: Event) => {
  const event = rawEvent as SwPushEventLike;
  let payload: {
    title?: string;
    body?: string;
    tag?: string;
    url?: string;
    tab?: string;
    urgent?: boolean;
  } = {};

  if (event.data) {
    try {
      payload = event.data.json() as typeof payload;
    } catch {
      payload = { title: 'ТвГУ Пульс', body: event.data.text() };
    }
  }

  const title = (payload.title || 'ТвГУ Пульс').slice(0, 140);
  const body = (payload.body || 'Новое напоминание о парах или дедлайне').slice(0, 400);
  const tag = (payload.tag || `push-${Date.now()}`).slice(0, 120);
  const targetUrl = sanitizeNotificationUrl(payload.url);
  const targetTab = payload.tab || 'schedule';
  const isUrgent = Boolean(payload.urgent) || /просрочен|1 ч|3 ч|тест/i.test(title);

  event.waitUntil(
    (async () => {
      if (tag && !tag.startsWith('test-') && (await wasTagSent(tag))) {
        return;
      }

      // Also notify any open visible app window so it shows the in-app top banner
      try {
        const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clientList) {
          if (client.visibilityState === 'visible' && client.postMessage) {
            client.postMessage({
              type: 'IN_APP_BANNER',
              title,
              body,
              tab: targetTab,
              url: targetUrl,
            });
          }
        }
      } catch {
        // Ignore client postMessage errors
      }

      await self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png?v=ny2',
        badge: '/pwa-192x192.png?v=ny2',
        tag,
        renotify: true,
        silent: false,
        requireInteraction: isUrgent,
        vibrate: [200, 100, 200],
        timestamp: Date.now(),
        data: {
          url: targetUrl,
          tab: targetTab,
        },
      } as NotificationOptions);
      if (tag && !tag.startsWith('test-')) {
        await markTagSent(tag);
      }
    })(),
  );
});

// Notification click handler — focuses app or opens target URL
self.addEventListener('notificationclick', (rawEvent: Event) => {
  const event = rawEvent as SwNotificationEventLike;
  event.notification.close();
  const data = (event.notification.data || {}) as { url?: string; tab?: string };
  const tab =
    data.tab === 'schedule' || data.tab === 'tasks' || data.tab === 'notifications'
      ? data.tab
      : 'schedule';
  const targetAppUrl = `${self.location.origin}/?tab=${tab}`;
  const externalUrl = sanitizeNotificationUrl(data.url);

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          if (client.navigate) {
            await client.navigate(targetAppUrl).catch(() => undefined);
          }
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(
          externalUrl && externalUrl.startsWith(self.location.origin) ? externalUrl : targetAppUrl,
        );
      }
    })(),
  );
});

// Periodic Background Sync (Chromium / Android installed PWAs)
self.addEventListener('periodicsync', (event: Event) => {
  const periodicEvent = event as PeriodicSyncEventLike;
  if (periodicEvent.tag !== PERIODIC_SYNC_TAG) return;
  periodicEvent.waitUntil(checkAndFireDueReminders());
});

// Messages from the active client
self.addEventListener('message', (rawEvent: Event) => {
  const event = rawEvent as SwMessageEventLike;
  const data = event.data;
  if (!data) return;
  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  } else if (data.type === 'CHECK_REMINDERS_NOW') {
    event.waitUntil(checkAndFireDueReminders());
  }
});
