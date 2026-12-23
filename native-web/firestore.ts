// Локальная замена Firestore: данные лежат в памяти приложения на телефоне.
type Data = Record<string, any>;
const KEY = 'tversu_local_db_v1';

export class Timestamp {
  constructor(public seconds: number, public nanoseconds: number) {}
  static fromMillis(ms: number) { return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6); }
  static now() { return Timestamp.fromMillis(Date.now()); }
  toMillis() { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6); }
  toDate() { return new Date(this.toMillis()); }
}

const revive = (_k: string, v: any) =>
  v && typeof v === 'object' && typeof v.seconds === 'number' && typeof v.nanoseconds === 'number'
    ? new Timestamp(v.seconds, v.nanoseconds) : v;

let store: Record<string, Data> = {};
try { store = JSON.parse(localStorage.getItem(KEY) || '{}', revive); } catch { store = {}; }

const listeners = new Set<() => void>();
function commit() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); }
  catch (e) { console.error('Не удалось сохранить данные', e); throw e; }
  queueMicrotask(() => listeners.forEach((fn) => fn()));
}

interface Ref { path: string }
export const doc = (_db: unknown, ...p: string[]): Ref => ({ path: p.join('/') });
export const collection = doc;
export const query = (ref: Ref, ..._constraints: unknown[]) => ref;
export const where = (..._a: unknown[]) => null;
export const limit = (_n: number) => null;
export const serverTimestamp = () => Timestamp.now();

const docSnap = (path: string) => ({ exists: () => path in store, data: () => (store[path] ? { ...store[path] } : undefined) });
export async function getDoc(ref: Ref) { return docSnap(ref.path); }
export async function setDoc(ref: Ref, data: Data) { store[ref.path] = { ...data }; commit(); }
function patch(path: string, data: Data) {
  if (!(path in store)) throw new Error('Запись не найдена: ' + path);
  store[path] = { ...store[path], ...data };
}
export async function updateDoc(ref: Ref, data: Data) { patch(ref.path, data); commit(); }
export async function deleteDoc(ref: Ref) { delete store[ref.path]; commit(); }
export function writeBatch(_db: unknown) {
  const ops: Array<() => void> = [];
  return {
    set: (r: Ref, d: Data) => { ops.push(() => { store[r.path] = { ...d }; }); },
    update: (r: Ref, d: Data) => { ops.push(() => patch(r.path, d)); },
    delete: (r: Ref) => { ops.push(() => { delete store[r.path]; }); },
    commit: async () => { ops.forEach((op) => op()); commit(); },
  };
}

export function onSnapshot(ref: Ref, next: (snap: any) => void, _err?: unknown) {
  const isDoc = ref.path.split('/').length % 2 === 0;
  let last = '';
  const emit = () => {
    const prefix = ref.path + '/';
    const keys = isDoc ? [ref.path] : Object.keys(store).filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'));
    const sig = JSON.stringify(keys.map((k) => store[k] ?? null));
    if (sig === last) return;
    last = sig;
    next(isDoc ? docSnap(ref.path) : { docs: keys.map((k) => docSnap(k)) });
  };
  listeners.add(emit);
  queueMicrotask(emit);
  return () => { listeners.delete(emit); };
}
