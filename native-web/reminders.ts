
// ---- Android: напоминания ставит система (AlarmManager), сервер не нужен ----
export async function syncPushScheduleWithServer(items: ScheduledReminderItem[]): Promise<PushSyncResult> {
  if (Notification.permission !== 'granted') return { status: 'permission_needed' };
  window.AndroidApp?.schedule(JSON.stringify(items));
  return { status: 'active', persistentKeys: true };
}
export async function sendTestWebPush(): Promise<{ ok: boolean; error?: string }> { return { ok: false }; }
export async function registerPeriodicReminderSync(): Promise<PeriodicSyncStatus> { return 'registered'; }
export async function markReminderTagSentInSw(tag: string): Promise<void> { window.AndroidApp?.markSent(tag); }
