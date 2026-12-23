import React, { useMemo } from 'react';
import { Bell, CheckCircle2, ExternalLink } from 'lucide-react';
import {
  formatDateTimeRu,
  getDeadlineUrgency,
  getNotifyPresetLabel,
} from '../lib/dateUtils';
import type { PeriodicSyncStatus, PushSyncResult } from '../lib/backgroundReminders';
import type { TaskItem, UserProfile } from '../lib/types';
import { CustomSelect } from './CustomSelect';

interface NotificationsViewProps {
  profile: UserProfile | null;
  tasks: TaskItem[];
  nowMs: number;
  permission: NotificationPermission | 'unsupported';
  pushState: PushSyncResult;
  periodicSyncStatus: PeriodicSyncStatus;
  scheduledCount: number;
  onRequestPermission: () => Promise<void>;
  onSendTestNotification: () => Promise<void>;
  onUpdateNotifySettings: (updates: {
    notificationsEnabled?: boolean;
    notifyMinutesBefore?: number;
    morningSummaryEnabled?: boolean;
    morningSummaryMinutes?: number;
    deadline24hEnabled?: boolean;
    quietHoursEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
  }) => Promise<void>;
  onMarkDone: (task: TaskItem) => Promise<void>;
}

const LEAD_OPTIONS = [15, 60, 180, 720, 1440, 2880, 10080].map((m) => ({
  value: String(m),
  label: getNotifyPresetLabel(m),
}));

const SUMMARY_OPTIONS = [15, 30, 45, 60, 90].map((m) => ({
  value: String(m),
  label: `За ${m} мин до первой пары`,
}));

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  profile,
  tasks,
  nowMs,
  permission,
  pushState,
  periodicSyncStatus,
  scheduledCount,
  onRequestPermission,
  onSendTestNotification,
  onUpdateNotifySettings,
  onMarkDone,
}) => {
  const leadMinutes = profile?.notifyMinutesBefore ?? 1440;
  const enabled = profile?.notificationsEnabled ?? true;
  const morningEnabled = profile?.morningSummaryEnabled ?? true;
  const morningMin = profile?.morningSummaryMinutes ?? 30;
  const deadline24hEnabled = profile?.deadline24hEnabled ?? true;
  const quietEnabled = profile?.quietHoursEnabled ?? true;
  const quietStart = profile?.quietHoursStart ?? '23:00';
  const quietEnd = profile?.quietHoursEnd ?? '07:30';

  const alerts = useMemo(() => {
    return tasks
      .filter((t) => t.status !== 'done' && !t.archived && Boolean(t.dueAt))
      .map((t) => ({ task: t, urgency: getDeadlineUrgency(t.dueAt, t.status, nowMs) }))
      .filter((x) => x.urgency.diffMinutes <= Math.max(leadMinutes, 7 * 24 * 60))
      .sort((a, b) => a.urgency.diffMinutes - b.urgency.diffMinutes);
  }, [tasks, nowMs, leadMinutes]);

  const permissionText =
    permission === 'granted'
      ? 'Разрешены в браузере'
      : permission === 'denied'
        ? 'Заблокированы в настройках браузера'
        : permission === 'unsupported'
          ? 'Системные пуши недоступны — работают уведомления внутри окна'
          : 'Ещё не запрошено разрешение';

  const Toggle = ({ checked, onClick, label }: { checked: boolean; onClick: () => void; label: string }) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      className="relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors"
      style={{
        backgroundColor: checked ? 'var(--app-accent)' : 'var(--app-border)',
      }}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0 overflow-x-clip">
      <div className="lg:col-span-5 min-w-0 rounded-2xl border app-surface p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold">Умные уведомления</h2>
          <p className="mt-1 text-xs app-text-muted">{permissionText}</p>
        </div>

        <div className="divide-y app-border border-y app-border">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <p className="text-sm font-medium">Отслеживать дедлайны</p>
              <p className="text-xs app-text-muted">Напоминания о приближающейся сдаче</p>
            </div>
            <Toggle
              checked={enabled}
              label="Отслеживать дедлайны"
              onClick={() => void onUpdateNotifySettings({ notificationsEnabled: !enabled })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <p className="text-sm font-medium">Напоминание за 24 часа</p>
              <p className="text-xs app-text-muted">«Завтра сдача по предмету…»</p>
            </div>
            <Toggle
              checked={deadline24hEnabled}
              label="Напоминание за 24 часа"
              onClick={() => void onUpdateNotifySettings({ deadline24hEnabled: !deadline24hEnabled })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <p className="text-sm font-medium">Утренняя сводка пар</p>
              <p className="text-xs app-text-muted">Корпус и аудитория до первой пары</p>
            </div>
            <Toggle
              checked={morningEnabled}
              label="Утренняя сводка пар"
              onClick={() => void onUpdateNotifySettings({ morningSummaryEnabled: !morningEnabled })}
            />
          </div>

          <div className="py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Тихие часы</p>
                <p className="text-xs app-text-muted">Не беспокоить уведомлениями ночью</p>
              </div>
              <Toggle
                checked={quietEnabled}
                label="Тихие часы"
                onClick={() => void onUpdateNotifySettings({ quietHoursEnabled: !quietEnabled })}
              />
            </div>

            {quietEnabled && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="quiet-start" className="block text-[11px] app-text-muted mb-1">
                    С
                  </label>
                  <input
                    id="quiet-start"
                    type="time"
                    value={quietStart}
                    onChange={(e) => void onUpdateNotifySettings({ quietHoursStart: e.target.value })}
                    className="w-full rounded-xl border app-border app-surface px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="quiet-end" className="block text-[11px] app-text-muted mb-1">
                    До
                  </label>
                  <input
                    id="quiet-end"
                    type="time"
                    value={quietEnd}
                    onChange={(e) => void onUpdateNotifySettings({ quietHoursEnd: e.target.value })}
                    className="w-full rounded-xl border app-border app-surface px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <CustomSelect
            label="Напоминать заранее о дедлайне"
            value={String(leadMinutes)}
            options={LEAD_OPTIONS}
            onChange={(v) => void onUpdateNotifySettings({ notifyMinutesBefore: Number(v) })}
          />
          {morningEnabled && (
            <CustomSelect
              label="Время утренней сводки"
              value={String(morningMin)}
              options={SUMMARY_OPTIONS}
              onChange={(v) => void onUpdateNotifySettings({ morningSummaryMinutes: Number(v) })}
            />
          )}
        </div>

        <div className="rounded-xl border app-border app-surface-muted p-3.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted">Фоновый Web Push</span>
            <span
              className="font-medium"
              style={{
                color:
                  pushState.status === 'active'
                    ? 'var(--type-practice)'
                    : pushState.status === 'error'
                      ? 'var(--type-exam)'
                      : 'var(--app-text-muted)',
              }}
            >
              {pushState.status === 'active'
                ? 'Активен'
                : pushState.status === 'permission_needed'
                  ? 'Нужно разрешение'
                  : pushState.status === 'unsupported'
                    ? 'Не поддерживается'
                    : 'Не подключён'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted">Локальная проверка в фоне</span>
            <span className="font-medium">
              {periodicSyncStatus === 'registered'
                ? 'Включена (SW)'
                : periodicSyncStatus === 'denied'
                  ? 'Ограничена браузером'
                  : 'Через Web Push'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="app-text-muted">В очереди (14 дней)</span>
            <span className="font-mono tabular-nums font-medium">{scheduledCount}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          {permission === 'default' && (
            <button
              type="button"
              onClick={() => void onRequestPermission()}
              className="inline-flex items-center gap-2 rounded-xl app-btn-primary px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              <Bell className="w-4 h-4" />
              Включить фоновые уведомления
            </button>
          )}
          <button
            type="button"
            onClick={() => void onSendTestNotification()}
            className="inline-flex items-center gap-2 rounded-xl border app-border hover:bg-black/[0.04] dark:hover:bg-white/[0.06] px-4 py-2 text-sm font-medium whitespace-nowrap"
          >
            Проверить push-уведомление
          </button>
        </div>

        <p className="text-[11px] app-text-muted leading-relaxed">
          Уведомления приходят через Web Push и фоновый Service Worker, даже если приложение закрыто. На iPhone (iOS 16.4+) сначала добавьте приложение на экран «Домой» в Safari.
        </p>
        <p className="text-[11px] app-text-muted leading-relaxed">
          Мы отправляем уведомления с высоким приоритетом, звуком и вибрацией, чтобы баннер всплывал сверху экрана автоматически. Отдельное разрешение на баннеры браузеры не запрашивают — если на телефоне они всё же падают только в шторку, включите «Всплывающие уведомления / Баннеры» для приложения в настройках системы.
        </p>
      </div>

      <div className="lg:col-span-7 min-w-0 rounded-2xl border app-surface overflow-hidden">
        <div className="px-5 py-3.5 border-b app-border flex items-center justify-between">
          <h2 className="text-sm font-semibold">Ближайшие и просроченные дедлайны</h2>
          <span className="text-xs font-mono tabular-nums app-text-muted">{alerts.length}</span>
        </div>

        {alerts.length === 0 ? (
          <div className="p-8 text-center text-sm app-text-muted">
            Срочных или просроченных заданий нет — всё под контролем.
          </div>
        ) : (
          <ul className="divide-y app-border" role="list">
            {alerts.map(({ task, urgency }) => (
              <li
                key={task.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span
                      className="font-medium"
                      style={{
                        color:
                          urgency.kind === 'overdue'
                            ? 'var(--type-exam)'
                            : urgency.kind === 'soon'
                              ? 'var(--type-deadline)'
                              : 'var(--app-text-muted)',
                      }}
                    >
                      {urgency.label}
                    </span>
                    <span aria-hidden="true" className="app-text-muted">·</span>
                    <span className="font-mono tabular-nums app-text-muted">
                      {formatDateTimeRu(task.dueAt)}
                    </span>
                    <span aria-hidden="true" className="app-text-muted">·</span>
                    <span className="app-text-muted truncate max-w-full sm:max-w-[200px]">{task.subject}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium break-words">{task.title}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {task.url && (
                    <a
                      href={task.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border app-border px-2.5 py-1.5 text-xs font-medium app-accent-text hover:opacity-85 whitespace-nowrap"
                    >
                      ЛМС
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void onMarkDone(task)}
                    className="inline-flex items-center gap-1 rounded-xl border app-border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                    style={{ color: 'var(--type-practice)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Сдано
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
