import type { EventType } from './types';

export type PinTarget = 'lecture' | 'practice' | 'lab' | 'exam' | 'deadline' | 'other' | 'custom';
export type PinDisplayMode = 'both' | 'dot' | 'badge' | 'hidden';

export interface PinConfig {
  id: string;
  label: string;
  color: string;
  display: PinDisplayMode;
  target: PinTarget;
  subjectMatch: string;
  builtIn?: boolean;
}

const STORAGE_PREFIX = 'tversu_pulse_pins_';

export const PIN_COLOR_PRESETS: string[] = [
  '#2563eb', // blue
  '#0ea5e9', // sky
  '#059669', // emerald
  '#0891b2', // cyan/teal
  '#d97706', // amber
  '#e11d48', // rose/exam
  '#dc2626', // red
  '#7c3aed', // violet
  '#4f46e5', // indigo
  '#64748b', // slate
];

export const PIN_DISPLAY_OPTIONS: Array<{ value: PinDisplayMode; label: string }> = [
  { value: 'both', label: 'Точка и название' },
  { value: 'dot', label: 'Только точка' },
  { value: 'badge', label: 'Только название' },
  { value: 'hidden', label: 'Скрыть' },
];

export const PIN_TARGET_OPTIONS: Array<{ value: PinTarget; label: string }> = [
  { value: 'lecture', label: 'Лекция' },
  { value: 'practice', label: 'Практика' },
  { value: 'lab', label: 'Лаб.' },
  { value: 'exam', label: 'Экзамен' },
  { value: 'deadline', label: 'Дедлайн' },
  { value: 'other', label: 'Другое' },
  { value: 'custom', label: 'Свой пин (по предмету)' },
];

export const DEFAULT_PINS: PinConfig[] = [
  {
    id: 'pin-lecture',
    label: 'Лекция',
    color: '#2563eb',
    display: 'both',
    target: 'lecture',
    subjectMatch: '',
    builtIn: true,
  },
  {
    id: 'pin-practice',
    label: 'Практика',
    color: '#059669',
    display: 'both',
    target: 'practice',
    subjectMatch: '',
    builtIn: true,
  },
  {
    id: 'pin-lab',
    label: 'Лаб.',
    color: '#0891b2',
    display: 'both',
    target: 'lab',
    subjectMatch: '',
    builtIn: true,
  },
  {
    id: 'pin-exam',
    label: 'Экзамен',
    color: '#e11d48',
    display: 'both',
    target: 'exam',
    subjectMatch: '',
    builtIn: true,
  },
  {
    id: 'pin-deadline',
    label: 'Дедлайн',
    color: '#d97706',
    display: 'both',
    target: 'deadline',
    subjectMatch: '',
    builtIn: true,
  },
];

function sanitizeHexColor(raw: unknown, fallback = '#2563eb'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function isValidTarget(val: unknown): val is PinTarget {
  return (
    val === 'lecture' ||
    val === 'practice' ||
    val === 'lab' ||
    val === 'exam' ||
    val === 'deadline' ||
    val === 'other' ||
    val === 'custom'
  );
}

function isValidDisplay(val: unknown): val is PinDisplayMode {
  return val === 'both' || val === 'dot' || val === 'badge' || val === 'hidden';
}

export function loadPins(uid?: string): PinConfig[] {
  if (typeof window === 'undefined' || !uid) return DEFAULT_PINS;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return DEFAULT_PINS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_PINS;
    const clean: PinConfig[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<PinConfig>;
      if (typeof obj.id !== 'string' || !obj.id.trim()) continue;
      clean.push({
        id: obj.id.trim().slice(0, 64),
        label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 40) : 'Пин',
        color: sanitizeHexColor(obj.color),
        display: isValidDisplay(obj.display) ? obj.display : 'both',
        target: isValidTarget(obj.target) ? obj.target : 'custom',
        subjectMatch: typeof obj.subjectMatch === 'string' ? obj.subjectMatch.trim().slice(0, 120) : '',
        builtIn: Boolean(obj.builtIn),
      });
    }
    return clean;
  } catch {
    return DEFAULT_PINS;
  }
}

export function savePins(uid: string, pins: PinConfig[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(pins));
  } catch {
    // Ignore storage errors
  }
}

export function resetPins(uid: string): PinConfig[] {
  if (typeof window !== 'undefined' && uid) {
    try {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${uid}`);
    } catch {
      // Ignore storage errors
    }
  }
  return DEFAULT_PINS;
}

function subjectMatches(pinSubject: string, targetSubject: string): boolean {
  const needle = pinSubject.trim().toLowerCase();
  if (!needle) return false;
  return targetSubject.toLowerCase().includes(needle);
}

/**
 * Resolves the pin to render for a calendar event, prioritizing subject-bound pins
 * before falling back to the general pin for that event type.
 * Returns null if the matching pin was deleted or explicitly hidden.
 */
export function resolveEventPin(
  pins: PinConfig[],
  eventType: EventType,
  subject: string,
): PinConfig | null {
  // 1. Subject-bound pin matching exact event type
  const exactBound = pins.find(
    (p) => p.target === eventType && p.subjectMatch && subjectMatches(p.subjectMatch, subject),
  );
  if (exactBound) return exactBound.display === 'hidden' ? null : exactBound;

  // 2. Subject-bound custom pin
  const customBound = pins.find(
    (p) => p.target === 'custom' && p.subjectMatch && subjectMatches(p.subjectMatch, subject),
  );
  if (customBound) return customBound.display === 'hidden' ? null : customBound;

  // 3. General pin for the event type
  const general = pins.find((p) => p.target === eventType && !p.subjectMatch);
  if (!general) return null;
  return general.display === 'hidden' ? null : general;
}

/**
 * Resolves the pin to render for a task deadline, prioritizing subject-bound pins.
 * Returns null if the matching pin was deleted or explicitly hidden.
 */
export function resolveDeadlinePin(pins: PinConfig[], subject: string): PinConfig | null {
  const exactBound = pins.find(
    (p) => p.target === 'deadline' && p.subjectMatch && subjectMatches(p.subjectMatch, subject),
  );
  if (exactBound) return exactBound.display === 'hidden' ? null : exactBound;

  const customBound = pins.find(
    (p) => p.target === 'custom' && p.subjectMatch && subjectMatches(p.subjectMatch, subject),
  );
  if (customBound) return customBound.display === 'hidden' ? null : customBound;

  const general = pins.find((p) => p.target === 'deadline' && !p.subjectMatch);
  if (!general) return null;
  return general.display === 'hidden' ? null : general;
}

/**
 * Returns any non-hidden custom pins bound specifically to the given subject
 * (for displaying subtle subject badges on task rows).
 */
export function resolveTaskSubjectPins(pins: PinConfig[], subject: string): PinConfig[] {
  if (!subject) return [];
  return pins.filter(
    (p) => p.display !== 'hidden' && p.subjectMatch && subjectMatches(p.subjectMatch, subject),
  );
}

/**
 * Checks whether a calendar event matches the currently selected pin filter.
 */
export function eventMatchesPin(
  pins: PinConfig[],
  eventType: EventType,
  subject: string,
  activePin: PinConfig,
): boolean {
  const resolved = resolveEventPin(pins, eventType, subject);
  if (resolved && resolved.id === activePin.id) return true;

  if (activePin.target === 'deadline') {
    return false;
  }
  if (activePin.target === 'custom') {
    return Boolean(activePin.subjectMatch) && subjectMatches(activePin.subjectMatch, subject);
  }
  if (eventType !== activePin.target) return false;
  if (activePin.subjectMatch) {
    return subjectMatches(activePin.subjectMatch, subject);
  }
  return true;
}

/**
 * Checks whether a task deadline matches the currently selected pin filter.
 */
export function taskMatchesPin(
  pins: PinConfig[],
  subject: string,
  activePin: PinConfig,
): boolean {
  if (activePin.target === 'deadline') {
    if (activePin.subjectMatch) {
      return subjectMatches(activePin.subjectMatch, subject);
    }
    return true;
  }
  if (activePin.target === 'custom') {
    return Boolean(activePin.subjectMatch) && subjectMatches(activePin.subjectMatch, subject);
  }
  const bound = resolveTaskSubjectPins(pins, subject);
  return bound.some((p) => p.id === activePin.id);
}

