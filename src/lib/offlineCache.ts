import type { CalendarEvent, CourseItem, TaskItem } from './types';

interface OfflineSnapshot {
  savedAt: number;
  tasks: Omit<TaskItem, 'createdAt' | 'updatedAt'>[];
  events: Omit<CalendarEvent, 'createdAt' | 'updatedAt'>[];
  courses: Omit<CourseItem, 'createdAt' | 'updatedAt'>[];
}

function keyFor(uid: string): string {
  return `tversu_pulse_offline_${uid}`;
}

export function saveOfflineSnapshot(
  uid: string,
  tasks: TaskItem[],
  events: CalendarEvent[],
  courses: CourseItem[],
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const payload: OfflineSnapshot = {
      savedAt: Date.now(),
      tasks: tasks.slice(0, 200).map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest),
      events: events.slice(0, 300).map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest),
      courses: courses.slice(0, 80).map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest),
    };
    window.localStorage.setItem(keyFor(uid), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadOfflineSnapshot(uid: string): OfflineSnapshot | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(keyFor(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineSnapshot;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}
