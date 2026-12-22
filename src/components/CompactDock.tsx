import React, { useMemo } from 'react';
import { CheckCircle2, Circle, Clock, ExternalLink, X } from 'lucide-react';
import {
  formatDateTimeRu,
  formatDurationCompact,
  formatTimeRu,
  getDeadlineUrgency,
  getEventTypeColorVar,
  toLocalDateKey,
} from '../lib/dateUtils';
import type { CalendarEvent, TaskItem, TaskStatus } from '../lib/types';

interface CompactDockProps {
  open: boolean;
  tasks: TaskItem[];
  events: CalendarEvent[];
  nowMs: number;
  onClose: () => void;
  onToggleStatus: (task: TaskItem, next: TaskStatus) => Promise<void>;
}

export const CompactDock: React.FC<CompactDockProps> = ({
  open,
  tasks,
  events,
  nowMs,
  onClose,
  onToggleStatus,
}) => {
  const todayKey = toLocalDateKey(new Date(nowMs));

  const classBanner = useMemo(() => {
    const list = events
      .filter((e) => toLocalDateKey(e.startAt) === todayKey)
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
    for (const ev of list) {
      const start = new Date(ev.startAt).getTime();
      const end = new Date(ev.endAt).getTime();
      if (nowMs >= start && nowMs <= end) {
        const progress = Math.min(100, Math.max(0, ((nowMs - start) / Math.max(1, end - start)) * 100));
        return {
          mode: 'now' as const,
          ev,
          progress,
          leftMin: Math.max(0, Math.ceil((end - nowMs) / 60_000)),
        };
      }
      if (nowMs < start) {
        return {
          mode: 'next' as const,
          ev,
          progress: 0,
          leftMin: Math.max(0, Math.ceil((start - nowMs) / 60_000)),
        };
      }
    }
    return null;
  }, [events, todayKey, nowMs]);

  if (!open) return null;

  const nearest = tasks
    .filter((t) => t.status !== 'done' && !t.archived && Boolean(t.dueAt))
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
    .slice(0, 5);

  return (
    <aside
      aria-label="Мини-виджет пар и дедлайнов"
      className="fixed bottom-20 lg:bottom-5 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border app-surface shadow-2xl overflow-hidden anim-modal-in"
    >
      <div className="px-4 py-3 border-b app-border flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold">Мини-виджет дня</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Свернуть виджет"
          className="p-1 -m-1 rounded-lg app-text-muted hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {classBanner && (
        <div className="px-4 py-3 border-b app-border app-surface-muted space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium truncate">
              <Clock className="w-3.5 h-3.5 shrink-0 app-accent-text" />
              <span className="truncate">{classBanner.ev.subject}</span>
            </span>
            <span className="font-mono tabular-nums font-semibold app-accent-text shrink-0">
              {formatDurationCompact(classBanner.leftMin)}
            </span>
          </div>
          <p className="text-[11px] app-text-muted truncate">
            {classBanner.mode === 'now' ? 'До конца пары' : `Начало в ${formatTimeRu(classBanner.ev.startAt)}`}
            {classBanner.ev.location ? ` · ${classBanner.ev.location}` : ''}
          </p>
          {classBanner.mode === 'now' && (
            <div className="h-1 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${classBanner.progress}%`,
                  backgroundColor: getEventTypeColorVar(classBanner.ev.eventType),
                }}
              />
            </div>
          )}
        </div>
      )}

      {nearest.length === 0 ? (
        <p className="px-4 py-5 text-xs app-text-muted">Активных дедлайнов сейчас нет.</p>
      ) : (
        <ul className="divide-y app-border max-h-64 overflow-y-auto">
          {nearest.map((task) => {
            const u = getDeadlineUrgency(task.dueAt, task.status, nowMs);
            return (
              <li key={task.id} className="px-4 py-2.5 flex items-start gap-2.5">
                <button
                  type="button"
                  onClick={() => void onToggleStatus(task, task.status === 'done' ? 'pending' : 'done')}
                  aria-label="Отметить как сдано"
                  className="mt-0.5 app-text-muted shrink-0"
                >
                  {task.status === 'done' ? (
                    <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--type-practice)' }} />
                  ) : (
                    <Circle className="w-4 h-4" />
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] app-text-muted truncate">{task.subject}</p>
                  <p className="text-xs font-medium leading-snug line-clamp-2">{task.title}</p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className="font-mono tabular-nums"
                      style={{
                        color:
                          u.kind === 'overdue'
                            ? 'var(--type-exam)'
                            : u.kind === 'soon'
                              ? 'var(--type-deadline)'
                              : 'var(--app-text-muted)',
                      }}
                    >
                      {formatDateTimeRu(task.dueAt)} · {u.label}
                    </span>
                    {task.url && (
                      <a
                        href={task.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 app-accent-text hover:underline shrink-0"
                      >
                        ЛМС
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
};
