// Вход не нужен: один локальный пользователь.
export interface User { uid: string; email: string | null; displayName: string | null }
const user: User = { uid: 'local', email: '', displayName: 'Студент ТвГУ' };
export function onAuthStateChanged(_auth: unknown, cb: (u: User | null) => void) {
  queueMicrotask(() => cb(user));
  return () => {};
}
