// Local IndexedDB storage for class file attachments (works offline on desktop & mobile)

export interface LocalAttachmentRecord {
  id: string;
  eventId: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
  blob: Blob;
}

export interface LocalFolderHandleRecord {
  key: string;
  label: string;
  handle: FileSystemDirectoryHandle;
}

const DB_NAME = 'tversu_pulse_attachments_v1';
const DB_VERSION = 1;
const STORE_FILES = 'files';
const STORE_HANDLES = 'folders';

export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB per file

function openAttachmentsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Хранилище IndexedDB недоступно в этом браузере.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        const store = db.createObjectStore(STORE_FILES, { keyPath: 'id' });
        store.createIndex('by_event', 'eventId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Не удалось открыть локальное хранилище файлов.'));
  });
}

export async function saveLocalAttachment(eventId: string, file: File): Promise<LocalAttachmentRecord> {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('Файл превышает 15 МБ. Для больших файлов лучше добавить ссылку на облако.');
  }
  const db = await openAttachmentsDb();
  const record: LocalAttachmentRecord = {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    eventId,
    name: file.name.slice(0, 180) || 'Файл',
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    createdAt: Date.now(),
    blob: file,
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readwrite');
    tx.objectStore(STORE_FILES).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Не удалось сохранить файл.'));
    };
  });
}

export async function listLocalAttachments(eventId: string): Promise<LocalAttachmentRecord[]> {
  try {
    const db = await openAttachmentsDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readonly');
      const index = tx.objectStore(STORE_FILES).index('by_event');
      const req = index.getAll(IDBKeyRange.only(eventId));
      req.onsuccess = () => {
        db.close();
        const rows = (Array.isArray(req.result) ? req.result : []) as LocalAttachmentRecord[];
        rows.sort((a, b) => b.createdAt - a.createdAt);
        resolve(rows);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function listAttachmentCountsByEvent(): Promise<Record<string, number>> {
  try {
    const db = await openAttachmentsDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_FILES, 'readonly');
      const req = tx.objectStore(STORE_FILES).getAll();
      req.onsuccess = () => {
        db.close();
        const counts: Record<string, number> = {};
        const rows = (Array.isArray(req.result) ? req.result : []) as LocalAttachmentRecord[];
        for (const r of rows) {
          counts[r.eventId] = (counts[r.eventId] ?? 0) + 1;
        }
        resolve(counts);
      };
      req.onerror = () => {
        db.close();
        resolve({});
      };
    });
  } catch {
    return {};
  }
}

export async function deleteLocalAttachment(id: string): Promise<void> {
  const db = await openAttachmentsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FILES, 'readwrite');
    tx.objectStore(STORE_FILES).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Не удалось удалить файл.'));
    };
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function canPickLocalDirectory(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickAndSaveDirectoryHandle(key: string): Promise<string | null> {
  if (!canPickLocalDirectory()) return null;
  const picker = (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  const handle = await picker();
  const db = await openAttachmentsDb();
  const record: LocalFolderHandleRecord = {
    key,
    label: handle.name,
    handle,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    tx.objectStore(STORE_HANDLES).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
  return handle.name;
}

export async function getSavedDirectoryEntries(
  key: string,
): Promise<{ label: string; files: Array<{ name: string; kind: 'file' | 'directory'; getFile?: () => Promise<File> }> } | null> {
  if (!canPickLocalDirectory()) return null;
  try {
    const db = await openAttachmentsDb();
    const record = await new Promise<LocalFolderHandleRecord | undefined>((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_HANDLES).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result as LocalFolderHandleRecord | undefined);
      };
      req.onerror = () => {
        db.close();
        resolve(undefined);
      };
    });
    if (!record?.handle) return null;

    const handleWithPerm = record.handle as FileSystemDirectoryHandle & {
      queryPermission?: (opts: { mode: string }) => Promise<string>;
      requestPermission?: (opts: { mode: string }) => Promise<string>;
      values: () => AsyncIterable<FileSystemHandle>;
    };

    if (typeof handleWithPerm.queryPermission === 'function') {
      const state = await handleWithPerm.queryPermission({ mode: 'read' });
      if (state !== 'granted' && typeof handleWithPerm.requestPermission === 'function') {
        const next = await handleWithPerm.requestPermission({ mode: 'read' });
        if (next !== 'granted') return { label: record.label, files: [] };
      }
    }

    const files: Array<{ name: string; kind: 'file' | 'directory'; getFile?: () => Promise<File> }> = [];
    for await (const entry of handleWithPerm.values()) {
      if (entry.kind === 'file') {
        const fileHandle = entry as FileSystemFileHandle;
        files.push({
          name: entry.name,
          kind: 'file',
          getFile: () => fileHandle.getFile(),
        });
      } else {
        files.push({ name: entry.name, kind: 'directory' });
      }
      if (files.length >= 60) break;
    }
    files.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'ru') : a.kind === 'directory' ? -1 : 1));
    return { label: record.label, files };
  } catch {
    return null;
  }
}
