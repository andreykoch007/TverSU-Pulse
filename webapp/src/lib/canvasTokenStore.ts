export interface SavedCanvasCreds {
  baseUrl: string;
  token: string;
}

const STORAGE_PREFIX = 'tversu_pulse_canvas_token_';

export function loadSavedCanvasToken(uid: string): SavedCanvasCreds | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCanvasCreds>;
    if (typeof parsed.token === 'string' && parsed.token.trim()) {
      return {
        baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl.trim() : 'https://lms.tversu.ru',
        token: parsed.token.trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCanvasTokenLocal(uid: string, baseUrl: string, token: string): void {
  if (typeof window === 'undefined' || !uid || !token.trim()) return;
  try {
    const payload: SavedCanvasCreds = {
      baseUrl: baseUrl.trim() || 'https://lms.tversu.ru',
      token: token.trim(),
    };
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function clearSavedCanvasToken(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors
  }
}
