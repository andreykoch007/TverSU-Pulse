export const db = {};
export const auth = {};
export enum OperationType { CREATE = 'create', UPDATE = 'update', DELETE = 'delete', LIST = 'list', GET = 'get', WRITE = 'write' }
export function handleFirestoreError(error: unknown, op: OperationType, path: string | null): never {
  console.error('Ошибка хранилища', op, path, error);
  throw error instanceof Error ? error : new Error(String(error));
}
export async function signInWithGoogle() {}
export async function signOutAccount() {}
