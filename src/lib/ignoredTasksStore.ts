const STORAGE_PREFIX = 'tversu_pulse_ignored_tasks_';

export function loadIgnoredTaskUids(uid?: string): string[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

export function addIgnoredTaskUid(uid: string, externalUid: string): string[] {
  const clean = externalUid.trim();
  if (!uid || !clean) return loadIgnoredTaskUids(uid);
  const current = new Set(loadIgnoredTaskUids(uid));
  current.add(clean);
  const list = Array.from(current).slice(-500);
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
  return list;
}

export function clearIgnoredTaskUids(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors
  }
}
