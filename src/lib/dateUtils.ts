import type { EventType, NotifyStage, TaskSource, TaskStatus } from './types';

export function formatDateTimeRu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Без даты';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatTimeRu(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDayHeaderRu(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

export function formatShortDayRu(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
}

export function formatMonthYearRu(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(date);
}

export function toLocalDateKey(dateOrIso: Date | string): string {
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

export function getDeadlineUrgency(dueAt: string, status: TaskStatus, nowMs: number): {
  kind: 'done' | 'overdue' | 'soon' | 'upcoming' | 'later';
  label: string;
  stage: NotifyStage | null;
  diffMinutes: number;
} {
  if (status === 'done') {
    return { kind: 'done', label: 'Сдано', stage: null, diffMinutes: Infinity };
  }
  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) {
    return { kind: 'later', label: 'Без срока', stage: null, diffMinutes: Infinity };
  }
  const diffMin = Math.round((dueMs - nowMs) / 60_000);

  if (diffMin < 0) {
    const absMin = Math.abs(diffMin);
    if (absMin < 60) {
      return { kind: 'overdue', label: `Просрочено на ${absMin} мин`, stage: 'overdue', diffMinutes: diffMin };
    }
    const hours = Math.floor(absMin / 60);
    if (hours < 48) {
      return { kind: 'overdue', label: `Просрочено на ${hours} ч`, stage: 'overdue', diffMinutes: diffMin };
    }
    const days = Math.floor(hours / 24);
    return { kind: 'overdue', label: `Просрочено на ${days} дн`, stage: 'overdue', diffMinutes: diffMin };
  }

  if (diffMin <= 60) {
    return { kind: 'soon', label: `Осталось ${diffMin} мин`, stage: '1h', diffMinutes: diffMin };
  }
  if (diffMin <= 180) {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return { kind: 'soon', label: m > 0 ? `Через ${h} ч ${m} мин` : `Через ${h} ч`, stage: '3h', diffMinutes: diffMin };
  }
  if (diffMin <= 24 * 60) {
    const h = Math.floor(diffMin / 60);
    return { kind: 'soon', label: `Через ${h} ч`, stage: '24h', diffMinutes: diffMin };
  }
  const days = Math.floor(diffMin / (24 * 60));
  if (days <= 7) {
    return { kind: 'upcoming', label: `Через ${days} дн`, stage: '7d', diffMinutes: diffMin };
  }
  return { kind: 'later', label: `Через ${days} дн`, stage: null, diffMinutes: diffMin };
}

export function getSourceLabel(source: TaskSource | 'tversu_site' | 'schedule_ics'): string {
  switch (source) {
    case 'canvas_api':
      return 'ЛМС ТвГУ';
    case 'lms_ics':
      return 'ЛМС (.ics)';
    case 'moodle_api':
      return 'ЛМС API';
    case 'tversu_site':
      return 'Сайт ТвГУ';
    case 'schedule_ics':
      return 'Календарь';
    case 'manual':
      return 'Вручную';
  }
}

export function isExternalSource(source: TaskSource | 'tversu_site' | 'schedule_ics'): boolean {
  return source !== 'manual';
}

export function getEventTypeLabel(eventType: EventType): string {
  switch (eventType) {
    case 'lecture':
      return 'Лекция';
    case 'practice':
      return 'Практика';
    case 'lab':
      return 'Лабораторная';
    case 'exam':
      return 'Экзамен / зачёт';
    case 'other':
      return 'Занятие';
  }
}

export function getEventTypeColorVar(eventType: EventType): string {
  switch (eventType) {
    case 'lecture':
      return 'var(--type-lecture)';
    case 'practice':
      return 'var(--type-practice)';
    case 'lab':
      return 'var(--type-lab)';
    case 'exam':
      return 'var(--type-exam)';
    case 'other':
      return 'var(--type-other)';
  }
}

export function getStatusLabel(status: TaskStatus): string {
  switch (status) {
    case 'pending':
      return 'К выполнению';
    case 'in_progress':
      return 'В работе';
    case 'done':
      return 'Сдано';
  }
}

export function buildWeekDays(anchorDate: Date): Date[] {
  const d = new Date(anchorDate);
  d.setHours(0, 0, 0, 0);
  const jsDay = d.getDay();
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  d.setDate(d.getDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(d);
    day.setDate(d.getDate() + i);
    return day;
  });
}

export function buildMonthGrid(anchorDate: Date): Array<{ date: Date; inCurrentMonth: boolean }> {
  const year = anchorDate.getFullYear();
  const month = anchorDate.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const jsDay = firstOfMonth.getDay();
  const offset = jsDay === 0 ? 6 : jsDay - 1; // Monday first
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return {
      date: d,
      inCurrentMonth: d.getMonth() === month,
    };
  });
}

export function getNotifyPresetLabel(minutes: number): string {
  if (minutes < 60) return `За ${minutes} мин`;
  if (minutes === 60) return 'За 1 час';
  if (minutes === 180) return 'За 3 часа';
  if (minutes === 720) return 'За 12 часов';
  if (minutes === 1440) return 'За 24 часа';
  if (minutes === 2880) return 'За 2 дня';
  if (minutes === 10080) return 'За 7 дней';
  const h = Math.round(minutes / 60);
  return `За ${h} ч`;
}

export function formatRelativeSyncTime(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Ещё не синхронизировано';
  const d = ts.toDate();
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return 'Только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDurationCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} мин`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
}

export function isTimeInQuietHours(nowDate: Date, startHm?: string, endHm?: string): boolean {
  if (!startHm || !endHm) return false;
  const parse = (v: string): number | null => {
    const m = v.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const s = parse(startHm);
  const e = parse(endHm);
  if (s === null || e === null || s === e) return false;
  const cur = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (s < e) return cur >= s && cur < e;
  // Wraps past midnight (e.g., 23:00 - 07:30)
  return cur >= s || cur < e;
}

export function cleanDuplicateEventSubtitle(subject: string, title: string, eventType: EventType): string {
  const normSub = subject.trim().toLowerCase();
  const normTitle = title.trim();
  if (!normTitle) return '';
  if (normTitle.toLowerCase() === normSub) return '';
  // Strip trailing parenthetical type that duplicates eventType label, e.g. "Философия (Практическое занятие)"
  const stripped = normTitle.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (stripped.toLowerCase() === normSub) {
    // Check if parenthetical actually contains extra non-redundant info
    const parenMatch = normTitle.match(/\(([^)]+)\)\s*$/);
    if (!parenMatch) return '';
    const inner = parenMatch[1].trim().toLowerCase();
    const typeLabel = getEventTypeLabel(eventType).toLowerCase();
    if (
      inner === typeLabel ||
      /лекци|практич|семинар|лабораторн|экзамен|зач[её]т|консультац|\bпр\b|\bлек\b|\bлаб\b/.test(inner)
    ) {
      return '';
    }
    return parenMatch[1].trim();
  }
  return normTitle;
}

export function getFirstName(fullName?: string | null): string {
  const cleaned = (fullName || '').trim();
  if (!cleaned) return 'Студент';
  const first = cleaned.split(/\s+/)[0];
  return first || 'Студент';
}
