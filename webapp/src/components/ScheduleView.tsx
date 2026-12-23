import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FolderOpen,
  Paperclip,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  buildMonthGrid,
  buildWeekDays,
  cleanDuplicateEventSubtitle,
  formatDateTimeRu,
  formatDayHeaderRu,
  formatDurationCompact,
  formatMonthYearRu,
  formatShortDayRu,
  formatTimeRu,
  getDeadlineUrgency,
  getEventTypeColorVar,
  getEventTypeLabel,
  toLocalDateKey,
} from '../lib/dateUtils';
import {
  eventMatchesPin,
  resolveDeadlinePin,
  resolveEventPin,
  taskMatchesPin,
  type PinConfig,
} from '../lib/pinsStore';
import type { CalendarEvent, EventType, TaskItem } from '../lib/types';

interface ScheduleViewProps {
  events: CalendarEvent[];
  tasks: TaskItem[];
  pins: PinConfig[];
  nowMs: number;
  attachmentCounts: Record<string, number>;
  lmsBaseUrl: string;
  onAddEvent: (defaultDate?: Date) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onOpenTask: (task: TaskItem) => void;
  onGoToTasks: () => void;
  onOpenSync: () => void;
  onUploadScheduleFile: () => void;
}

type ScheduleMode = 'day' | 'week' | 'list' | 'calendar';

const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  events,
  tasks,
  pins,
  nowMs,
  attachmentCounts,
  lmsBaseUrl,
  onAddEvent,
  onOpenEvent,
  onOpenTask,
  onGoToTasks,
  onOpenSync,
  onUploadScheduleFile,
}) => {
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [mode, setMode] = useState<ScheduleMode>('day');
  const [weekSlideDir, setWeekSlideDir] = useState<'next' | 'prev' | 'none'>('none');
  const [monthSlideDir, setMonthSlideDir] = useState<'next' | 'prev' | 'none'>('none');
  const [labelSlideDir, setLabelSlideDir] = useState<'next' | 'prev' | 'none'>('none');
  const [activePinFilterId, setActivePinFilterId] = useState<string | null>(null);
  const [transitionSeq, setTransitionSeq] = useState(0);
  const [leavingWeek, setLeavingWeek] = useState<{
    key: string;
    days: Date[];
    selectedKey: string;
    dir: 'next' | 'prev';
  } | null>(null);
  const [leavingMonth, setLeavingMonth] = useState<{
    key: string;
    cells: Array<{ date: Date; inCurrentMonth: boolean }>;
    selectedKey: string;
    dir: 'next' | 'prev';
  } | null>(null);
  const weekLeaveTimerRef = useRef<number | null>(null);
  const monthLeaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (weekLeaveTimerRef.current) window.clearTimeout(weekLeaveTimerRef.current);
      if (monthLeaveTimerRef.current) window.clearTimeout(monthLeaveTimerRef.current);
    };
  }, []);

  const todayDate = useMemo(() => {
    const d = new Date(nowMs);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [nowMs]);
  const todayKey = toLocalDateKey(todayDate);
  const selectedKey = toLocalDateKey(selectedDate);
  const weekDays = useMemo(() => buildWeekDays(selectedDate), [selectedDate]);
  const weekKey = weekDays[0] ? toLocalDateKey(weekDays[0]) : selectedKey;
  const monthKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}`;
  const monthLabel = formatMonthYearRu(selectedDate);
  const monthCells = useMemo(() => buildMonthGrid(selectedDate), [selectedDate]);

  const legendItems = useMemo(
    () => pins.filter((p) => p.display !== 'hidden'),
    [pins],
  );

  const activePin = useMemo(
    () => (activePinFilterId ? legendItems.find((p) => p.id === activePinFilterId) ?? null : null),
    [activePinFilterId, legendItems],
  );

  const activeTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done' && !t.archived),
    [tasks],
  );

  const rawEventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const k = toLocalDateKey(ev.startAt);
      if (!k) continue;
      const list = map.get(k) ?? [];
      list.push(ev);
      map.set(k, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        list.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
      );
    }
    return map;
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (!activePin) return events;
    return events.filter((ev) => eventMatchesPin(pins, ev.eventType as EventType, ev.subject, activePin));
  }, [events, pins, activePin]);

  const filteredActiveTasks = useMemo(() => {
    if (!activePin) return activeTasks;
    return activeTasks.filter((t) => taskMatchesPin(pins, t.subject, activePin));
  }, [activeTasks, pins, activePin]);

  const eventsByDay = useMemo(() => {
    if (!activePin) return rawEventsByDay;
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const k = toLocalDateKey(ev.startAt);
      if (!k) continue;
      const list = map.get(k) ?? [];
      list.push(ev);
      map.set(k, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        list.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
      );
    }
    return map;
  }, [activePin, rawEventsByDay, filteredEvents]);

  const tasksByDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of filteredActiveTasks) {
      if (!t.dueAt) continue;
      const k = toLocalDateKey(t.dueAt);
      if (!k) continue;
      const list = map.get(k) ?? [];
      list.push(t);
      map.set(k, list);
    }
    return map;
  }, [filteredActiveTasks]);

  const totalFilteredMatches = useMemo(
    () =>
      filteredEvents.length +
      filteredActiveTasks.filter((t) => Boolean(t.dueAt)).length,
    [filteredEvents, filteredActiveTasks],
  );

  // Live current class / break timer for today (always based on real full schedule)
  const liveClassState = useMemo(() => {
    const todayList = rawEventsByDay.get(todayKey) ?? [];
    if (todayList.length === 0) return null;

    for (let i = 0; i < todayList.length; i++) {
      const ev = todayList[i];
      const start = new Date(ev.startAt).getTime();
      const end = new Date(ev.endAt).getTime();
      if (nowMs >= start && nowMs <= end) {
        const total = Math.max(1, end - start);
        const progress = Math.min(100, Math.max(0, ((nowMs - start) / total) * 100));
        const leftMin = Math.max(0, Math.ceil((end - nowMs) / 60_000));
        const nextEv = todayList[i + 1] ?? null;
        return {
          kind: 'ongoing' as const,
          event: ev,
          nextEvent: nextEv,
          progress,
          leftMin,
        };
      }
      if (nowMs < start) {
        const prev = i > 0 ? todayList[i - 1] : null;
        const prevEnd = prev ? new Date(prev.endAt).getTime() : start - 30 * 60_000;
        const total = Math.max(1, start - prevEnd);
        const progress = prev ? Math.min(100, Math.max(0, ((nowMs - prevEnd) / total) * 100)) : 0;
        const untilMin = Math.max(0, Math.ceil((start - nowMs) / 60_000));
        return {
          kind: prev ? ('break' as const) : ('upcoming' as const),
          event: ev,
          nextEvent: null,
          progress,
          leftMin: untilMin,
        };
      }
    }

    return {
      kind: 'finished' as const,
      event: todayList[todayList.length - 1],
      nextEvent: null,
      progress: 100,
      leftMin: 0,
    };
  }, [rawEventsByDay, todayKey, nowMs]);

  const upcomingDeadlines = useMemo(() => {
    return activeTasks
      .filter((t) => Boolean(t.dueAt))
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
      .slice(0, 3);
  }, [activeTasks]);

  const allGroupedDays = useMemo(() => {
    const keys = new Set<string>();
    for (const k of eventsByDay.keys()) keys.add(k);
    for (const k of tasksByDay.keys()) keys.add(k);
    return Array.from(keys).sort();
  }, [eventsByDay, tasksByDay]);

  const triggerTransition = (nextDate: Date, forcedDir?: 'next' | 'prev') => {
    const dir: 'next' | 'prev' =
      forcedDir ?? (nextDate.getTime() >= selectedDate.getTime() ? 'next' : 'prev');
    const nextWeekDays = buildWeekDays(nextDate);
    const nextWeekKey = nextWeekDays[0] ? toLocalDateKey(nextWeekDays[0]) : toLocalDateKey(nextDate);
    const nextMonthKey = `${nextDate.getFullYear()}-${nextDate.getMonth()}`;

    const isWeekChange = (mode === 'day' || mode === 'week') && nextWeekKey !== weekKey;
    const isMonthChange = nextMonthKey !== monthKey;

    if (isWeekChange) {
      if (weekLeaveTimerRef.current) window.clearTimeout(weekLeaveTimerRef.current);
      setLeavingWeek({ key: weekKey, days: weekDays, selectedKey, dir });
      setWeekSlideDir(dir);
      weekLeaveTimerRef.current = window.setTimeout(() => {
        setLeavingWeek(null);
        setWeekSlideDir('none');
      }, 610);
    }

    if (mode === 'calendar' && isMonthChange) {
      if (monthLeaveTimerRef.current) window.clearTimeout(monthLeaveTimerRef.current);
      setLeavingMonth({ key: monthKey, cells: monthCells, selectedKey, dir });
      setMonthSlideDir(dir);
      monthLeaveTimerRef.current = window.setTimeout(() => {
        setLeavingMonth(null);
        setMonthSlideDir('none');
      }, 610);
    }

    if (isMonthChange) {
      setLabelSlideDir(dir);
    }

    if (isWeekChange || (mode === 'calendar' && isMonthChange) || isMonthChange) {
      setTransitionSeq((n) => n + 1);
    }
    setSelectedDate(nextDate);
  };

  const selectDay = (day: Date) => {
    const next = new Date(day);
    next.setHours(0, 0, 0, 0);
    if (toLocalDateKey(next) === selectedKey) return;
    triggerTransition(next);
  };

  const shiftPeriod = (delta: number) => {
    const next = new Date(selectedDate);
    if (mode === 'calendar') {
      next.setDate(1);
      next.setMonth(next.getMonth() + delta);
    } else {
      next.setDate(next.getDate() + delta * 7);
    }
    triggerTransition(next, delta >= 0 ? 'next' : 'prev');
  };

  const goToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    if (toLocalDateKey(d) === selectedKey) return;
    triggerTransition(d);
  };

  const weekAnimClass =
    weekSlideDir === 'next'
      ? 'anim-week-next'
      : weekSlideDir === 'prev'
        ? 'anim-week-prev'
        : '';

  const monthAnimClass =
    monthSlideDir === 'next'
      ? 'anim-week-next'
      : monthSlideDir === 'prev'
        ? 'anim-week-prev'
        : '';

  const labelAnimClass =
    labelSlideDir === 'next'
      ? 'anim-period-next'
      : labelSlideDir === 'prev'
        ? 'anim-period-prev'
        : '';

  const staggerClass = (idx: number) => `anim-class-item anim-stagger-${Math.min(Math.max(idx, 0), 10)}`;

  const dayEvents = eventsByDay.get(selectedKey) ?? [];
  const dayTasks = tasksByDay.get(selectedKey) ?? [];

  const getEventDotColorsForDay = (key: string): string[] => {
    const dots: string[] = [];
    const seen = new Set<string>();
    const list = eventsByDay.get(key) ?? [];
    for (const ev of list) {
      const pin = resolveEventPin(pins, ev.eventType as EventType, ev.subject);
      if (!pin || pin.display === 'badge') continue;
      const c = pin.color || getEventTypeColorVar(ev.eventType);
      if (!seen.has(c)) {
        seen.add(c);
        dots.push(c);
      }
      if (dots.length >= 4) break;
    }
    const dTasks = tasksByDay.get(key) ?? [];
    for (const t of dTasks) {
      const dPin = resolveDeadlinePin(pins, t.subject);
      if (!dPin || dPin.display === 'badge') continue;
      if (!seen.has(dPin.color) && dots.length < 5) {
        seen.add(dPin.color);
        dots.push(dPin.color);
      }
    }
    return dots;
  };

  const isEventNow = (ev: CalendarEvent) => {
    const start = new Date(ev.startAt).getTime();
    const end = new Date(ev.endAt).getTime();
    return nowMs >= start && nowMs <= end;
  };

  const renderEventRow = (ev: CalendarEvent, idx?: number) => {
    const activeNow = isEventNow(ev);
    const pin = resolveEventPin(pins, ev.eventType as EventType, ev.subject);
    const typeColor = pin?.color || getEventTypeColorVar(ev.eventType as EventType);
    const typeLabel = pin?.label || getEventTypeLabel(ev.eventType);
    const extraSubtitle = cleanDuplicateEventSubtitle(ev.subject, ev.title, ev.eventType);
    const localCount = attachmentCounts[ev.id] ?? 0;
    const cloudCount = ev.externalLinks?.length ?? 0;
    const totalAttach = localCount + cloudCount;

    return (
      <li
        key={ev.id}
        className={`px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-5 transition-colors cursor-pointer ${
          typeof idx === 'number' ? staggerClass(idx) : ''
        } ${
          activeNow
            ? 'app-accent-soft'
            : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
        }`}
        onClick={() => onOpenEvent(ev)}
      >
        <div className="flex items-center sm:block gap-2 w-full sm:w-28 shrink-0 font-mono tabular-nums text-xs sm:text-sm">
          <span className="font-semibold">{formatTimeRu(ev.startAt)}</span>
          <span className="app-text-muted"> – </span>
          <span className="app-text-muted">{formatTimeRu(ev.endAt)}</span>
          {activeNow && (
            <span className="sm:block sm:mt-0.5 text-[11px] font-sans font-semibold app-accent-text">
              Идёт сейчас
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs app-text-muted">
            {pin && (
              <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: typeColor }}>
                {pin.display !== 'badge' && (
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: typeColor }} />
                )}
                {pin.display !== 'dot' && <span>{typeLabel}</span>}
              </span>
            )}
            {ev.location && (
              <>
                {pin && <span aria-hidden="true">·</span>}
                <span className={activeNow ? 'font-semibold text-[var(--app-text)]' : ''}>{ev.location}</span>
              </>
            )}
            {ev.teacher && (
              <>
                <span aria-hidden="true">·</span>
                <span>{ev.teacher}</span>
              </>
            )}
          </div>
          <p className="mt-1 text-sm sm:text-[15px] font-semibold leading-snug break-words">
            {ev.subject}
          </p>
          {extraSubtitle && (
            <p className="mt-0.5 text-xs app-text-muted">{extraSubtitle}</p>
          )}
          {(totalAttach > 0 || ev.folderHint) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] app-text-muted">
              {totalAttach > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Paperclip className="w-3 h-3" />
                  {totalAttach} матер.
                </span>
              )}
              {ev.folderHint && (
                <span className="inline-flex items-center gap-1 truncate max-w-[260px]">
                  <FolderOpen className="w-3 h-3 shrink-0" />
                  <span className="truncate">{ev.folderHint}</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {ev.url && (
            <a
              href={ev.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border app-border app-surface px-3 py-1.5 text-xs font-medium app-accent-text hover:opacity-85 whitespace-nowrap min-h-[36px]"
            >
              <span>Ссылка</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {/* Live timer + nearest deadlines hero strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-7 rounded-2xl border app-surface p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium app-text-muted inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                {liveClassState?.kind === 'ongoing'
                  ? 'Сейчас идёт пара'
                  : liveClassState?.kind === 'break'
                    ? 'Сейчас перерыв'
                    : liveClassState?.kind === 'upcoming'
                      ? 'Ближайшая пара сегодня'
                      : liveClassState?.kind === 'finished'
                        ? 'На сегодня пары закончились'
                        : 'Сегодня занятий нет'}
              </p>
              {liveClassState && liveClassState.kind !== 'finished' ? (
                <>
                  <h2 className="mt-1.5 text-lg sm:text-xl font-bold tracking-tight truncate">
                    {liveClassState.event.subject}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm app-text-muted flex flex-wrap items-center gap-x-2">
                    <span className="font-mono tabular-nums">
                      {formatTimeRu(liveClassState.event.startAt)}–{formatTimeRu(liveClassState.event.endAt)}
                    </span>
                    {liveClassState.event.location && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{liveClassState.event.location}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{getEventTypeLabel(liveClassState.event.eventType)}</span>
                  </p>
                </>
              ) : liveClassState?.kind === 'finished' ? (
                <h2 className="mt-1.5 text-base sm:text-lg font-semibold">
                  Свободный вечер — можно заняться заданиями
                </h2>
              ) : (
                <h2 className="mt-1.5 text-base sm:text-lg font-semibold">
                  Отличный день для самостоятельной работы
                </h2>
              )}
            </div>

            {liveClassState && liveClassState.kind !== 'finished' && (
              <div className="text-right shrink-0">
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums app-accent-text">
                  {formatDurationCompact(liveClassState.leftMin)}
                </p>
                <p className="text-[11px] app-text-muted">
                  {liveClassState.kind === 'ongoing' ? 'до конца пары' : 'до начала'}
                </p>
              </div>
            )}
          </div>

          {liveClassState && liveClassState.kind !== 'finished' && (
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full app-surface-muted overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${liveClassState.kind === 'upcoming' ? 6 : liveClassState.progress}%`,
                    backgroundColor:
                      liveClassState.kind === 'ongoing'
                        ? getEventTypeColorVar(liveClassState.event.eventType)
                        : 'var(--app-accent)',
                  }}
                />
              </div>
              {liveClassState.kind === 'ongoing' && liveClassState.nextEvent && (
                <p className="text-[11px] app-text-muted truncate">
                  Далее в {formatTimeRu(liveClassState.nextEvent.startAt)}: {liveClassState.nextEvent.subject}
                  {liveClassState.nextEvent.location ? ` (${liveClassState.nextEvent.location})` : ''}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Upcoming deadlines preview card */}
        <div className="xl:col-span-5 rounded-2xl border app-surface p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Ближайшие дедлайны</h2>
            <div className="flex items-center gap-3 text-xs">
              <a
                href={lmsBaseUrl || 'https://lms.tversu.ru'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 app-accent-text hover:underline whitespace-nowrap"
              >
                ЛМС
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={onGoToTasks}
                className="inline-flex items-center gap-1 font-medium app-text-muted hover:text-[var(--app-text)] whitespace-nowrap"
              >
                Все
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <p className="text-xs app-text-muted py-2">
              Срочных заданий сейчас нет — всё сдано.
            </p>
          ) : (
            <ul className="divide-y app-border">
              {upcomingDeadlines.map((t) => {
                const u = getDeadlineUrgency(t.dueAt, t.status, nowMs);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onOpenTask(t)}
                      className="w-full py-2 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">{t.title}</p>
                        <p className="text-[11px] app-text-muted truncate">{t.subject}</p>
                      </div>
                      <span
                        className="text-[11px] font-mono tabular-nums font-medium shrink-0"
                        style={{
                          color:
                            u.kind === 'overdue'
                              ? 'var(--type-exam)'
                              : u.kind === 'soon'
                                ? 'var(--type-deadline)'
                                : 'var(--app-text-muted)',
                        }}
                      >
                        {u.kind === 'soon' || u.kind === 'overdue' ? u.label : formatDateTimeRu(t.dueAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Controls & 4-mode switcher */}
      <div className="rounded-2xl border app-surface p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label="Назад"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border app-border hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3.5 py-2 min-h-[40px] rounded-xl border app-border hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition-all text-xs font-medium whitespace-nowrap"
            >
              Сегодня
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label="Вперёд"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border app-border hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="ml-1 overflow-hidden">
              <span
                key={monthKey}
                className={`inline-block text-sm font-semibold capitalize truncate ${labelAnimClass}`}
              >
                {monthLabel}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-4 sm:flex items-center gap-1 p-1 rounded-xl app-surface-muted w-full sm:w-auto">
            {(
              [
                { id: 'day', label: 'День' },
                { id: 'week', label: 'Неделя' },
                { id: 'list', label: 'Список' },
                { id: 'calendar', label: 'Календарь' },
              ] as Array<{ id: ScheduleMode; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`px-2 sm:px-3 py-1.5 min-h-[36px] text-[11px] sm:text-xs font-medium rounded-lg transition-all whitespace-nowrap truncate ${
                  mode === item.id
                    ? 'app-surface shadow-xs font-semibold'
                    : 'app-text-muted hover:text-[var(--app-text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Week strip (shown for day/week) */}
        {(mode === 'day' || mode === 'week') && (
          <div className="relative overflow-hidden py-0.5 -my-0.5">
            {leavingWeek && (
              <div
                key={`leave-${leavingWeek.key}-${transitionSeq}`}
                aria-hidden="true"
                className={`absolute inset-x-0 top-0.5 grid grid-cols-7 gap-1.5 sm:gap-2 pointer-events-none ${
                  leavingWeek.dir === 'next' ? 'anim-week-out-left' : 'anim-week-out-right'
                }`}
              >
                {leavingWeek.days.map((day) => {
                  const key = toLocalDateKey(day);
                  const isSelected = key === leavingWeek.selectedKey;
                  const isToday = key === todayKey;
                  const dots = getEventDotColorsForDay(key);
                  return (
                    <div
                      key={key}
                      className={`flex flex-col items-center justify-center rounded-xl py-2.5 px-1 min-h-[68px] border ${
                        isSelected
                          ? 'border-transparent shadow-xs'
                          : isToday
                            ? 'app-accent-soft border-transparent'
                            : 'bg-transparent border-transparent'
                      }`}
                      style={
                        isSelected
                          ? { backgroundColor: 'var(--app-accent)', color: 'var(--app-accent-contrast)' }
                          : undefined
                      }
                    >
                      <span
                        className={`text-[11px] capitalize ${isSelected ? 'opacity-80' : 'app-text-muted'}`}
                      >
                        {formatShortDayRu(day)}
                      </span>
                      <span className="mt-0.5 text-sm sm:text-base font-semibold font-mono tabular-nums">
                        {day.getDate()}
                      </span>
                      <div className="mt-1 flex items-center justify-center gap-1 h-2">
                        {dots.slice(0, 4).map((color, idx) => (
                          <span
                            key={idx}
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: isSelected ? 'currentColor' : color }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div key={weekKey} className={`grid grid-cols-7 gap-1.5 sm:gap-2 ${weekAnimClass}`}>
              {weekDays.map((day) => {
                const key = toLocalDateKey(day);
                const isSelected = key === selectedKey;
                const isToday = key === todayKey;
                const dots = getEventDotColorsForDay(key);

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectDay(day)}
                    className={`flex flex-col items-center justify-center rounded-xl py-2.5 px-1 transition-all duration-300 min-h-[68px] border active:scale-95 ${
                      isSelected
                        ? 'border-transparent shadow-xs'
                        : isToday
                          ? 'app-accent-soft border-transparent'
                          : 'bg-transparent border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: 'var(--app-accent)', color: 'var(--app-accent-contrast)' }
                        : undefined
                    }
                  >
                    <span
                      className={`text-[11px] capitalize ${isSelected ? 'opacity-80' : 'app-text-muted'}`}
                    >
                      {formatShortDayRu(day)}
                    </span>
                    <span className="mt-0.5 text-sm sm:text-base font-semibold font-mono tabular-nums">
                      {day.getDate()}
                    </span>
                    <div className="mt-1 flex items-center justify-center gap-1 h-2">
                      {dots.slice(0, 4).map((color, idx) => (
                        <span
                          key={idx}
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isSelected ? 'currentColor' : color }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive Pin Filter Bar (Legend) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t app-border text-[11px] app-text-muted">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Фильтр по пинам">
            {legendItems.map((item) => {
              const isActive = activePin?.id === item.id;
              const isDimmed = Boolean(activePin) && !isActive;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() =>
                    setActivePinFilterId((prev) => (prev === item.id ? null : item.id))
                  }
                  title={
                    isActive
                      ? `Сбросить фильтр «${item.label}»`
                      : `Показать только «${item.label}»`
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 border transition-all active:scale-95 ${
                    isActive
                      ? 'font-semibold shadow-xs'
                      : 'border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  } ${isDimmed ? 'opacity-50 hover:opacity-85' : ''}`}
                  style={
                    isActive
                      ? {
                          borderColor: item.color,
                          color: item.color,
                          backgroundColor: `${item.color}18`,
                        }
                      : undefined
                  }
                >
                  {item.display !== 'badge' && (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                  )}
                  <span style={!isActive && item.display === 'badge' ? { color: item.color, fontWeight: 500 } : undefined}>
                    {item.label}
                  </span>
                </button>
              );
            })}
            {activePin && (
              <button
                type="button"
                onClick={() => setActivePinFilterId(null)}
                className="ml-1 inline-flex items-center gap-1 font-medium app-accent-text hover:underline whitespace-nowrap"
              >
                Все ({totalFilteredMatches}) · Сбросить
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onAddEvent(selectedDate)}
            className="inline-flex items-center gap-1 font-medium app-accent-text hover:underline whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить пару
          </button>
        </div>
      </div>

      {/* Content states */}
      {events.length === 0 ? (
        <div className="rounded-2xl border app-surface p-8 sm:p-12 text-center">
          <h2 className="text-base font-semibold">Университетское расписание пока не загружено</h2>
          <p className="mt-2 text-sm app-text-muted max-w-md mx-auto leading-relaxed">
            Выберите ваш факультет и группу в Настройках — пары, преподаватели, аудитории и экзамены подтянутся прямо с сайта tversu.ru.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenSync}
              className="inline-flex items-center gap-2 rounded-xl app-btn-primary px-4 py-2.5 text-sm font-medium whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Выбрать группу ТвГУ
            </button>
            <button
              type="button"
              onClick={onUploadScheduleFile}
              className="inline-flex items-center gap-2 rounded-xl border app-border hover:bg-black/[0.04] dark:hover:bg-white/[0.06] px-4 py-2.5 text-sm font-medium whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Загрузить .ics
            </button>
          </div>
        </div>
      ) : mode === 'day' ? (
        <div className="rounded-2xl border app-surface overflow-hidden">
          <div key={`hdr-${selectedKey}`} className="px-5 py-3.5 border-b app-border flex items-center justify-between anim-gentle-fade">
            <h2 className="text-sm font-semibold capitalize">{formatDayHeaderRu(selectedDate)}</h2>
            <span className="text-xs font-mono tabular-nums app-text-muted">
              {dayEvents.length} пар{dayTasks.length > 0 ? ` · ${dayTasks.length} дедл.` : ''}
            </span>
          </div>

          {dayEvents.length === 0 && !(activePin && dayTasks.length > 0) ? (
            <div key={`empty-${selectedKey}-${activePin?.id ?? 'all'}`} className={`p-6 text-sm app-text-muted space-y-2 ${staggerClass(0)}`}>
              <p>
                {activePin
                  ? `В этот день нет записей с пином «${activePin.label}».`
                  : 'На этот день занятий нет.'}
              </p>
              {activePin && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {totalFilteredMatches > 0 && (
                    <button
                      type="button"
                      onClick={() => setMode('list')}
                      className="font-medium app-accent-text hover:underline"
                    >
                      Показать все ({totalFilteredMatches}) в списке
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActivePinFilterId(null)}
                    className="font-medium app-text-muted hover:text-[var(--app-text)] hover:underline"
                  >
                    Сбросить фильтр
                  </button>
                </div>
              )}
            </div>
          ) : dayEvents.length > 0 ? (
            <ul key={`list-${selectedKey}-${activePin?.id ?? 'all'}`} className="divide-y app-border" role="list">
              {dayEvents.map((ev, idx) => renderEventRow(ev, idx))}
            </ul>
          ) : null}

          {dayTasks.length > 0 && (
            <div key={`tasks-${selectedKey}`} className="border-t app-border app-surface-muted px-5 py-4 space-y-2">
              <h3 className={`text-xs font-semibold app-text-muted ${staggerClass(dayEvents.length)}`}>
                Дедлайны в этот день
              </h3>
              {dayTasks.map((t, idx) => {
                const dPin = resolveDeadlinePin(pins, t.subject);
                const dColor = dPin?.color || 'var(--type-deadline)';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onOpenTask(t)}
                    className={`w-full flex items-center justify-between gap-3 text-left text-sm hover:opacity-80 ${staggerClass(dayEvents.length + idx)}`}
                  >
                    <span className="min-w-0 truncate">
                      <span
                        className="font-mono tabular-nums text-xs mr-2 font-medium"
                        style={{ color: dColor }}
                      >
                        до {formatTimeRu(t.dueAt)}
                      </span>
                      {t.subject} — {t.title}
                    </span>
                    <span className="text-xs app-accent-text shrink-0">Открыть</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : mode === 'week' ? (
        <div key={`week-${weekKey}`} className="space-y-4">
          {(() => {
            let rowCounter = 0;
            return weekDays.map((day) => {
              const key = toLocalDateKey(day);
              const list = eventsByDay.get(key) ?? [];
              const dTasks = tasksByDay.get(key) ?? [];
              if (list.length === 0 && dTasks.length === 0) return null;
              const sectionStart = rowCounter;
              return (
                <section
                  key={key}
                  className={`rounded-2xl border app-surface overflow-hidden ${staggerClass(sectionStart)}`}
                >
                  <div className="px-5 py-3 border-b app-border flex items-center justify-between">
                    <h2 className="text-sm font-semibold capitalize">{formatDayHeaderRu(day)}</h2>
                    <span className="text-xs font-mono tabular-nums app-text-muted">
                      {list.length} пар{dTasks.length > 0 ? ` · ${dTasks.length} дедл.` : ''}
                    </span>
                  </div>
                  {list.length > 0 && (
                    <ul className="divide-y app-border" role="list">
                      {list.map((ev) => renderEventRow(ev, rowCounter++))}
                    </ul>
                  )}
                  {dTasks.length > 0 && (
                    <div className="border-t app-border app-surface-muted px-5 py-3 space-y-1.5">
                      {dTasks.map((t) => {
                        const dPin = resolveDeadlinePin(pins, t.subject);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onOpenTask(t)}
                            className={`w-full flex items-center justify-between gap-2 text-xs text-left hover:opacity-80 ${staggerClass(rowCounter++)}`}
                          >
                            <span className="truncate">
                              <span
                                className="font-mono tabular-nums mr-2 font-medium"
                                style={{ color: dPin?.color || 'var(--type-deadline)' }}
                              >
                                до {formatTimeRu(t.dueAt)}
                              </span>
                              {dPin?.display !== 'dot' && dPin?.label ? `${dPin.label}: ` : ''}
                              {t.subject} — {t.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            });
          })()}
          {weekDays.every(
            (day) =>
              (eventsByDay.get(toLocalDateKey(day))?.length ?? 0) === 0 &&
              (tasksByDay.get(toLocalDateKey(day))?.length ?? 0) === 0,
          ) && (
            <div className={`rounded-2xl border app-surface p-8 text-center text-sm app-text-muted space-y-2 ${staggerClass(0)}`}>
              <p>
                {activePin
                  ? `На выбранной неделе нет записей с пином «${activePin.label}».`
                  : 'На выбранной неделе нет запланированных пар и дедлайнов.'}
              </p>
              {activePin && (
                <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
                  {totalFilteredMatches > 0 && (
                    <button
                      type="button"
                      onClick={() => setMode('list')}
                      className="font-medium app-accent-text hover:underline"
                    >
                      Показать все ({totalFilteredMatches}) в списке
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActivePinFilterId(null)}
                    className="font-medium app-text-muted hover:text-[var(--app-text)] hover:underline"
                  >
                    Сбросить фильтр
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : mode === 'list' ? (
        <div className="space-y-4 anim-fade-slide">
          {allGroupedDays.length === 0 && activePin && (
            <div className="rounded-2xl border app-surface p-8 text-center text-sm app-text-muted space-y-2">
              <p>Записей с пином «{activePin.label}» пока не найдено.</p>
              <button
                type="button"
                onClick={() => setActivePinFilterId(null)}
                className="text-xs font-medium app-accent-text hover:underline"
              >
                Сбросить фильтр
              </button>
            </div>
          )}
          {allGroupedDays.map((key) => {
            const [y, m, d] = key.split('-').map(Number);
            const dateObj = new Date(y, m - 1, d);
            const list = eventsByDay.get(key) ?? [];
            const dTasks = tasksByDay.get(key) ?? [];
            const isToday = key === todayKey;
            return (
              <section key={key} className="rounded-2xl border app-surface overflow-hidden">
                <div
                  className={`px-5 py-3 border-b app-border flex items-center justify-between ${
                    isToday ? 'app-accent-soft' : ''
                  }`}
                >
                  <h2 className="text-sm font-semibold capitalize">
                    {isToday ? `Сегодня · ${formatDayHeaderRu(dateObj)}` : formatDayHeaderRu(dateObj)}
                  </h2>
                  <span className="text-xs font-mono tabular-nums app-text-muted">
                    {list.length} пар{dTasks.length > 0 ? ` · ${dTasks.length} дедл.` : ''}
                  </span>
                </div>
                {list.length > 0 && (
                  <ul className="divide-y app-border" role="list">
                    {list.map((ev) => renderEventRow(ev))}
                  </ul>
                )}
                {dTasks.length > 0 && (
                  <div className="border-t app-border app-surface-muted px-5 py-3 space-y-1.5">
                    {dTasks.map((t) => {
                      const dPin = resolveDeadlinePin(pins, t.subject);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onOpenTask(t)}
                          className="w-full flex items-center justify-between gap-2 text-xs text-left hover:opacity-80"
                        >
                          <span className="truncate">
                            <span
                              className="font-mono tabular-nums mr-2 font-medium"
                              style={{ color: dPin?.color || 'var(--type-deadline)' }}
                            >
                              до {formatTimeRu(t.dueAt)}
                            </span>
                            {dPin?.display !== 'dot' && dPin?.label ? `${dPin.label}: ` : ''}
                            {t.subject} — {t.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4 anim-fade-slide">
          <div className="rounded-2xl border app-surface p-3 sm:p-5 overflow-hidden">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium app-text-muted mb-2">
              {WEEKDAYS_RU.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="relative overflow-hidden">
              {leavingMonth && (
                <div
                  key={`leave-m-${leavingMonth.key}-${transitionSeq}`}
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 grid grid-cols-7 gap-1 sm:gap-1.5 pointer-events-none ${
                    leavingMonth.dir === 'next' ? 'anim-week-out-left' : 'anim-week-out-right'
                  }`}
                >
                  {leavingMonth.cells.map(({ date, inCurrentMonth }) => {
                    const key = toLocalDateKey(date);
                    const isSelected = key === leavingMonth.selectedKey;
                    const isToday = key === todayKey;
                    const evCount = eventsByDay.get(key)?.length ?? 0;
                    const tCount = tasksByDay.get(key)?.length ?? 0;
                    const dots = getEventDotColorsForDay(key);
                    return (
                      <div
                        key={key}
                        className={`min-h-[54px] sm:min-h-[68px] rounded-xl p-1.5 flex flex-col items-center justify-start border ${
                          isSelected
                            ? 'border-transparent shadow-sm'
                            : isToday
                              ? 'app-accent-soft border-transparent'
                              : 'border-transparent'
                        } ${inCurrentMonth ? '' : 'opacity-40'}`}
                        style={
                          isSelected
                            ? { backgroundColor: 'var(--app-accent)', color: 'var(--app-accent-contrast)' }
                            : undefined
                        }
                      >
                        <span className="text-xs sm:text-sm font-semibold font-mono tabular-nums">
                          {date.getDate()}
                        </span>
                        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1">
                          {dots.map((c, idx) => (
                            <span
                              key={idx}
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: isSelected ? 'currentColor' : c }}
                            />
                          ))}
                        </div>
                        {evCount + tCount > 0 && (
                          <span
                            className={`hidden sm:block mt-1 text-[10px] font-mono tabular-nums ${
                              isSelected ? 'opacity-85' : 'app-text-muted'
                            }`}
                          >
                            {evCount + tCount}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div key={monthKey} className={`grid grid-cols-7 gap-1 sm:gap-1.5 ${monthAnimClass}`}>
                {monthCells.map(({ date, inCurrentMonth }) => {
                  const key = toLocalDateKey(date);
                  const isSelected = key === selectedKey;
                  const isToday = key === todayKey;
                  const evCount = eventsByDay.get(key)?.length ?? 0;
                  const tCount = tasksByDay.get(key)?.length ?? 0;
                  const dots = getEventDotColorsForDay(key);

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => selectDay(date)}
                      className={`min-h-[54px] sm:min-h-[68px] rounded-xl p-1.5 flex flex-col items-center justify-start border transition-all duration-300 active:scale-95 ${
                        isSelected
                          ? 'border-transparent shadow-sm'
                          : isToday
                            ? 'app-accent-soft border-transparent'
                            : 'border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      } ${inCurrentMonth ? '' : 'opacity-40'}`}
                      style={
                        isSelected
                          ? { backgroundColor: 'var(--app-accent)', color: 'var(--app-accent-contrast)' }
                          : undefined
                      }
                    >
                      <span className="text-xs sm:text-sm font-semibold font-mono tabular-nums">
                        {date.getDate()}
                      </span>
                      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1">
                        {dots.map((c, idx) => (
                          <span
                            key={idx}
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: isSelected ? 'currentColor' : c }}
                          />
                        ))}
                      </div>
                      {evCount + tCount > 0 && (
                        <span
                          className={`hidden sm:block mt-1 text-[10px] font-mono tabular-nums ${
                            isSelected ? 'opacity-85' : 'app-text-muted'
                          }`}
                        >
                          {evCount + tCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Selected day preview under month calendar */}
          <div className="rounded-2xl border app-surface overflow-hidden">
            <div key={`cal-hdr-${selectedKey}`} className="px-5 py-3.5 border-b app-border flex items-center justify-between anim-gentle-fade">
              <h2 className="text-sm font-semibold capitalize">{formatDayHeaderRu(selectedDate)}</h2>
              <span className="text-xs font-mono tabular-nums app-text-muted">
                {dayEvents.length} пар{dayTasks.length > 0 ? ` · ${dayTasks.length} дедл.` : ''}
              </span>
            </div>
            {dayEvents.length === 0 && dayTasks.length === 0 ? (
              <p key={`cal-empty-${selectedKey}`} className={`p-6 text-sm app-text-muted ${staggerClass(0)}`}>
                На выбранный день ничего не запланировано.
              </p>
            ) : (
              <>
                {dayEvents.length > 0 && (
                  <ul key={`cal-list-${selectedKey}`} className="divide-y app-border" role="list">
                    {dayEvents.map((ev, idx) => renderEventRow(ev, idx))}
                  </ul>
                )}
                {dayTasks.length > 0 && (
                  <div className="border-t app-border app-surface-muted px-5 py-3.5 space-y-1.5">
                    {dayTasks.map((t) => {
                      const dPin = resolveDeadlinePin(pins, t.subject);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onOpenTask(t)}
                          className="w-full flex items-center justify-between gap-2 text-xs text-left hover:opacity-80"
                        >
                          <span className="truncate">
                            <span
                              className="font-mono tabular-nums mr-2 font-medium"
                              style={{ color: dPin?.color || 'var(--type-deadline)' }}
                            >
                              до {formatTimeRu(t.dueAt)}
                            </span>
                            {dPin?.display !== 'dot' && dPin?.label ? `${dPin.label}: ` : ''}
                            {t.subject} — {t.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
