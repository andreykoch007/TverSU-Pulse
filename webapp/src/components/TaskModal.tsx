import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ExternalLink,
  Lock,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  formatDateTimeRu,
  getSourceLabel,
  getStatusLabel,
  isExternalSource,
  toLocalDateTimeInput,
} from '../lib/dateUtils';
import { FIELD_LIMITS, type TaskItem, type TaskStatus } from '../lib/types';
import { CustomSelect } from './CustomSelect';

interface TaskModalProps {
  open: boolean;
  initialTask?: TaskItem | null;
  onClose: () => void;
  onToggleStatus?: (task: TaskItem, next: TaskStatus) => Promise<void>;
  onToggleArchive?: (task: TaskItem, archived: boolean) => Promise<void>;
  onSave: (data: {
    id?: string;
    subject: string;
    title: string;
    dueAt: string;
    url: string;
    description: string;
    status: TaskStatus;
    source: 'lms_ics' | 'canvas_api' | 'moodle_api' | 'manual';
    externalUid?: string;
    notifiedStages?: TaskItem['notifiedStages'];
    completedAt?: string;
    archived?: boolean;
    courseId?: string;
  }, isExisting: boolean) => Promise<void>;
  onDelete?: (taskId: string) => Promise<void>;
}

const STATUS_OPTIONS = [
  { value: 'pending', label: 'К выполнению' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'done', label: 'Сдано' },
];

export const TaskModal: React.FC<TaskModalProps> = ({
  open,
  initialTask,
  onClose,
  onToggleStatus,
  onToggleArchive,
  onSave,
  onDelete,
}) => {
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [dueLocal, setDueLocal] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [editUnlocked, setEditUnlocked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isAuto = Boolean(initialTask && isExternalSource(initialTask.source));

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialTask) {
      setSubject(initialTask.subject);
      setTitle(initialTask.title);
      setDueLocal(initialTask.dueAt ? toLocalDateTimeInput(initialTask.dueAt) : '');
      setUrl(initialTask.url);
      setDescription(initialTask.description);
      setStatus(initialTask.status);
      setEditUnlocked(!isExternalSource(initialTask.source));
    } else {
      setSubject('');
      setTitle('');
      setDueLocal(toLocalDateTimeInput());
      setUrl('');
      setDescription('');
      setStatus('pending');
      setEditUnlocked(true);
    }
  }, [open, initialTask]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUnlocked) {
      onClose();
      return;
    }
    if (!subject.trim()) {
      setError('Укажите дисциплину.');
      return;
    }
    if (!title.trim()) {
      setError('Укажите название задания.');
      return;
    }
    let dueIso = '';
    if (dueLocal) {
      const parsedDue = new Date(dueLocal);
      if (Number.isNaN(parsedDue.getTime())) {
        setError('Укажите корректные дату и время сдачи.');
        return;
      }
      dueIso = parsedDue.toISOString();
    }
    if (url.trim()) {
      try {
        const u = new URL(url.trim());
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          setError('Ссылка должна начинаться с http:// или https://.');
          return;
        }
      } catch {
        setError('Введите корректную ссылку на задание.');
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          id: initialTask?.id,
          subject: subject.trim(),
          title: title.trim(),
          dueAt: dueIso || new Date().toISOString(),
          url: url.trim(),
          description: description.trim(),
          status,
          source: initialTask?.source ?? 'manual',
          externalUid: initialTask?.externalUid ?? '',
          courseId: initialTask?.courseId ?? '',
          completedAt: status === 'done' ? (initialTask?.completedAt || new Date().toISOString()) : '',
          archived: status === 'done' ? Boolean(initialTask?.archived) : false,
          notifiedStages:
            initialTask && initialTask.dueAt === dueIso
              ? initialTask.notifiedStages
              : [],
        },
        Boolean(initialTask),
      );
      onClose();
    } catch {
      setError('Не удалось сохранить задание. Проверьте подключение.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialTask || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(initialTask.id);
      onClose();
    } catch {
      setError('Не удалось удалить задание.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border app-surface p-5 sm:p-6 shadow-2xl anim-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs app-text-muted">
              {initialTask && (
                <>
                  <span>{initialTask.subject}</span>
                  <span aria-hidden="true">·</span>
                  <span>{getSourceLabel(initialTask.source)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{getStatusLabel(initialTask.status)}</span>
                </>
              )}
              {!initialTask && <span>Новое задание</span>}
            </div>
            <h2 id="task-modal-title" className="mt-1 text-lg font-bold tracking-tight break-words">
              {initialTask ? (editUnlocked ? 'Редактирование задания' : initialTask.title) : 'Добавить задание'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-2 -m-2 rounded-xl app-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Read-only spacious viewer for LMS tasks */}
        {initialTask && !editUnlocked ? (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono tabular-nums font-semibold">
                Срок: {initialTask.dueAt ? formatDateTimeRu(initialTask.dueAt) : 'Без дедлайна'}
              </span>
              {initialTask.archived && (
                <span className="app-text-muted">· В архиве</span>
              )}
            </div>

            <div className="rounded-xl border app-border app-surface-muted p-4 sm:p-5 min-h-[160px] max-h-[45vh] overflow-y-auto">
              <p className="text-xs font-medium app-text-muted mb-2">Описание задания</p>
              {initialTask.description ? (
                <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                  {initialTask.description}
                </div>
              ) : (
                <p className="text-sm app-text-muted">Описание не указано в ЛМС ТвГУ.</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {initialTask.url && (
                <a
                  href={initialTask.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl app-btn-primary px-4 py-2.5 text-sm font-medium whitespace-nowrap"
                >
                  Открыть в ЛМС
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              {onToggleStatus && (
                <button
                  type="button"
                  onClick={async () => {
                    const next: TaskStatus = initialTask.status === 'done' ? 'pending' : 'done';
                    await onToggleStatus(initialTask, next);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border app-border px-4 py-2.5 text-sm font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--type-practice)' }} />
                  {initialTask.status === 'done' ? 'Вернуть в активные' : 'Отметить сдано'}
                </button>
              )}
              {onToggleArchive && initialTask.status === 'done' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onToggleArchive(initialTask, !initialTask.archived);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border app-border px-3.5 py-2.5 text-sm font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  {initialTask.archived ? (
                    <>
                      <ArchiveRestore className="w-4 h-4" />
                      Из архива
                    </>
                  ) : (
                    <>
                      <Archive className="w-4 h-4" />
                      В архив
                    </>
                  )}
                </button>
              )}
            </div>

            {isAuto && (
              <div className="flex items-center justify-between gap-3 rounded-xl border app-border px-3.5 py-2.5 text-xs app-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Задание из ЛМС ТвГУ защищено от случайных правок
                </span>
                <button
                  type="button"
                  onClick={() => setEditUnlocked(true)}
                  className="inline-flex items-center gap-1 font-medium app-accent-text hover:underline whitespace-nowrap shrink-0"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Разрешить редактирование
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="task-subject" className="block text-xs font-medium app-text-muted mb-1.5">
                Дисциплина
              </label>
              <input
                id="task-subject"
                type="text"
                maxLength={FIELD_LIMITS.subjectMax}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Например: Гражданское право"
                className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                required
              />
            </div>

            <div>
              <label htmlFor="task-title" className="block text-xs font-medium app-text-muted mb-1.5">
                Задание
              </label>
              <input
                id="task-title"
                type="text"
                maxLength={FIELD_LIMITS.taskTitleMax}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Реферат или контрольная работа"
                className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-due" className="block text-xs font-medium app-text-muted mb-1.5">
                  Дедлайн (дата и время)
                </label>
                <input
                  id="task-due"
                  type="datetime-local"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                  className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                />
              </div>
              <CustomSelect
                label="Статус"
                value={status}
                options={STATUS_OPTIONS}
                onChange={(v) => setStatus(v as TaskStatus)}
              />
            </div>

            <div>
              <label htmlFor="task-url" className="block text-xs font-medium app-text-muted mb-1.5">
                Ссылка на задание в ЛМС ТвГУ
              </label>
              <input
                id="task-url"
                type="url"
                maxLength={FIELD_LIMITS.urlMax}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://lms.tversu.ru/courses/..."
                className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
            </div>

            <div>
              <label htmlFor="task-desc" className="block text-xs font-medium app-text-muted mb-1.5">
                Описание / заметка ({description.length}/{FIELD_LIMITS.descriptionMax})
              </label>
              <textarea
                id="task-desc"
                rows={7}
                maxLength={FIELD_LIMITS.descriptionMax}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Требования к сдаче, текст задания, критерии оценивания…"
                className="w-full rounded-xl border app-border app-surface px-3.5 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)] resize-y min-h-[140px]"
              />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-xs text-red-500">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between gap-3 pt-4 border-t app-border">
          {initialTask && editUnlocked && onDelete ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10 whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              Удалить
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border app-border px-4 py-2 text-sm font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              {editUnlocked ? 'Отмена' : 'Закрыть'}
            </button>
            {editUnlocked && (
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl app-btn-primary disabled:opacity-60 px-4 py-2 text-sm font-medium whitespace-nowrap"
              >
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};
