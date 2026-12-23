// Связь веб-части с нативным Android-кодом.
export interface AndroidBridge {
  http(id: string, url: string, headersJson: string): void;
  permission(): string;
  requestPermission(): void;
  notify(tag: string, title: string, body: string, tab: string, urgent: boolean): void;
  markSent(tag: string): void;
  schedule(json: string): void;
  widgetData(json: string): void;
  saveFile(name: string, mime: string, base64: string): void;
  openExternal(url: string): void;
  pinWidget(kind: string): boolean;
  exit(): void;
  version(): string;
  checkUpdate(): void;
}
declare global {
  interface Window {
    AndroidApp?: AndroidBridge;
    __http?: (id: string, status: number, location: string, b64: string, error: string) => void;
    __permission?: (state: string) => void;
    __openTab?: (tab: string) => void;
  }
}
export const native = () => window.AndroidApp;

const pending = new Map<string, (r: { status: number; location: string; text: string; error: string }) => void>();
let seq = 0;
window.__http = (id, status, location, b64, error) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  pending.get(id)?.({ status, location, text: new TextDecoder().decode(bytes), error });
  pending.delete(id);
};
export function nativeGet(url: string, headers: Record<string, string>) {
  return new Promise<{ status: number; location: string; text: string; error: string }>((resolve) => {
    const id = String(++seq);
    pending.set(id, resolve);
    native()!.http(id, url, JSON.stringify(headers));
  });
}

// В Android WebView нет Notification API — подставляем нативный.
let permissionWaiters: Array<(s: NotificationPermission) => void> = [];
window.__permission = (state) => {
  permissionWaiters.forEach((w) => w(state as NotificationPermission));
  permissionWaiters = [];
};
class NativeNotification {
  static get permission() { return (native()?.permission() ?? 'denied') as NotificationPermission; }
  static requestPermission() {
    return new Promise<NotificationPermission>((resolve) => { permissionWaiters.push(resolve); native()?.requestPermission(); });
  }
  onclick: (() => void) | null = null;
  constructor(title: string, o: { body?: string; tag?: string; requireInteraction?: boolean; data?: { tab?: string } } = {}) {
    const tab = o.tag?.startsWith('morning-') ? 'schedule' : o.tag?.includes('test') ? 'notifications' : 'tasks';
    native()?.notify(o.tag || String(Date.now()), title, o.body || '', tab, Boolean(o.requireInteraction));
  }
  close() {}
}
(window as any).Notification = NativeNotification;
try { delete (Navigator.prototype as any).serviceWorker; } catch {}

// Скачивание вложений (blob-ссылки) сохраняем в «Загрузки».
async function saveBlob(a: HTMLAnchorElement) {
  const blob = await (await fetch(a.href)).blob();
  const reader = new FileReader();
  reader.onload = () => native()?.saveFile(a.download || 'file', blob.type || 'application/octet-stream', String(reader.result).split(',')[1] || '');
  reader.readAsDataURL(blob);
}
const isDownload = (a: HTMLAnchorElement) => a.hasAttribute('download') && /^(blob|data):/.test(a.href);
const origClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () { if (isDownload(this)) void saveBlob(this); else origClick.call(this); };
document.addEventListener('click', (e) => {
  const a = (e.target as Element | null)?.closest?.('a');
  if (a && isDownload(a)) { e.preventDefault(); void saveBlob(a); }
}, true);
