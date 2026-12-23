import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Circle,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatDateTimeRu,
  getDeadlineUrgency,
  getSourceLabel,
  getStatusLabel,
  toLocalDateKey,
} from '../lib/dateUtils';
import { resolveTaskSubjectPins, type PinConfig } from '../lib/pinsStore';
import type { CourseItem, TaskItem, TaskStatus } from '../lib/types';
import { CustomSelect, type CustomSelectOption } from './CustomSelect';

interface TasksViewProps {
  tasks: TaskItem[];
  courses: CourseItem[];
  pins: PinConfig[];
  nowMs: number;
  loading: boolean;
  lmsBaseUrl: string;
  courseFilterEnabled: boolean;
  courseFilterText: string;
  autoArchiveEnabled: boolean;
  autoArchiveDays: number;
  onToggleStatus: (task: TaskItem, next: TaskStatus) => Promise<void>;
  onToggleArchive: (task: TaskItem, archived: boolean) => Promise<void>;
  onDeleteTask: (task: TaskItem) => Promise<void>;
  onOpenTask: (task: TaskItem) => void;
  onAddTask: () => void;
  onOpenSync: () => void;
  onUploadLmsFile: () => void;
}

type StatusView = 'active' | 'done' | 'archive' | 'program';
type DueFilter = 'all' | 'overdue' | 'today' | '3d' | 'week' | 'later' | 'no_date';

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  courses,
  pins,
  nowMs,
  loading,
  lmsBaseUrl,
  courseFilterEnabled,
  courseFilterText,
  autoArchiveEnabled,
  autoArchiveDays,
  onToggleStatus,
  onToggleArchive,
  onDeleteTask,
  onOpenTask,
  onAddTask,
  onOpenSync,
  onUploadLmsFile,
}) => {
  const [statusView, setStatusView] = useState<StatusView>('active');
  const [dueFilter, setDueFilter] = useState<DueFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TaskItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const todayKey = useMemo(() => toLocalDateKey(new Date(nowMs)), [nowMs]);

  const matchesDueBucket = (dueAt: string, bucket: DueFilter, isDone: boolean): boolean => {
    if (bucket === 'all') return true;
    if (isDone) return false;
    if (!dueAt) return bucket === 'no_date';
    const dueMs = new Date(dueAt).getTime();
    if (Number.isNaN(dueMs)) return bucket === 'no_date';
    const diffMs = dueMs - nowMs;
    const diffDays = diffMs / (24 * 60 * 60 * 1000);
    if (bucket === 'overdue') return diffMs < 0;
    if (bucket === 'today') return diffMs >= 0 && toLocalDateKey(dueAt) === todayKey;
    if (bucket === '3d') return diffMs >= 0 && diffDays <= 3;
    if (bucket === 'week') return diffMs >= 0 && diffDays <= 7;
    if (bucket === 'later') return diffDays > 7;
    return true;
  };

  // Tasks matching the active section (active / done / archive)
  const scopedTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (statusView === 'archive') return Boolean(t.archived);
      if (statusView === 'done') return t.status === 'done' && !t.archived;
      return t.status !== 'done' && !t.archived;
    });
  }, [tasks, statusView]);

  const metrics = useMemo(() => {
    let active = 0;
    let urgent = 0;
    let overdue = 0;
    for (const t of tasks) {
      if (t.status === 'done' || t.archived) continue;
      active += 1;
      if (!t.dueAt) continue;
      const u = getDeadlineUrgency(t.dueAt, t.status, nowMs);
      if (u.kind === 'overdue') overdue += 1;
      else if (u.kind === 'soon') urgent += 1;
    }
    return { active, urgent, overdue };
  }, [tasks, nowMs]);

  const subjectOptions: CustomSelectOption[] = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of scopedTasks) {
      if (!t.subject) continue;
      map.set(t.subject, (map.get(t.subject) ?? 0) + 1);
    }
    const items = Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'ru'))
      .map(([name, count]) => ({ value: name, label: name, meta: String(count) }));
    return [{ value: 'all', label: 'Все дисциплины', meta: String(scopedTasks.length) }, ...items];
  }, [scopedTasks]);

  const dueOptions: CustomSelectOption[] = useMemo(() => {
    const labels: Array<{ value: DueFilter; label: string; dotColor?: string }> = [
      { value: 'all', label: 'Все сроки' },
      { value: 'overdue', label: 'Просрочено', dotColor: 'var(--type-exam)' },
      { value: 'today', label: 'Сегодня', dotColor: 'var(--type-deadline)' },
      { value: '3d', label: 'До 3 дней', dotColor: 'var(--type-deadline)' },
      { value: 'week', label: 'На неделе', dotColor: 'var(--type-lecture)' },
      { value: 'later', label: 'Позже' },
      { value: 'no_date', label: 'Без срока' },
    ];
    return labels.map((l) => ({
      ...l,
      meta: String(
        scopedTasks.filter(
          (t) =>
            (subjectFilter === 'all' || t.subject === subjectFilter) &&
            matchesDueBucket(t.dueAt, l.value, t.status === 'done'),
        ).length,
      ),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedTasks, subjectFilter, nowMs, todayKey]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTasks
      .filter((t) => {
        if (subjectFilter !== 'all' && t.subject !== subjectFilter) return false;
        if (statusView === 'active' && !matchesDueBucket(t.dueAt, dueFilter, false)) return false;
        if (q) {
          return (
            t.subject.toLowerCase().includes(q) ||
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const at = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const bt = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        return at - bt;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedTasks, subjectFilter, dueFilter, search, statusView, nowMs, todayKey]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (courseFilterEnabled && courseFilterText.trim()) {
        const hay = `${c.name} ${c.courseCode}`.toLowerCase();
        const tokens = courseFilterText.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matches = hay.includes(courseFilterText.trim().toLowerCase()) || tokens.every((tok) => hay.includes(tok));
        if (!matches && !c.matchesFilter) return false;
      }
      if (!q) return true;
      return (
        c.cleanName.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.syllabusSummary.toLowerCase().includes(q)
      );
    });
  }, [courses, courseFilterEnabled, courseFilterText, search]);

  const tasksByCourse = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks) {
      const key = t.courseId || '';
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    for (const [k, list] of map.entries()) {
      map.set(
        k,
        list.sort((a, b) => {
          const at = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
          const bt = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
          return at - bt;
        }),
      );
    }
    return map;
  }, [tasks]);

  const archiveCount = useMemo(() => tasks.filter((t) => t.archived).length, [tasks]);
  const hasFilters = search.trim().length > 0 || subjectFilter !== 'all' || dueFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setSubjectFilter('all');
    setDueFilter('all');
  };

  return (
    <div className="space-y-5 min-w-0 overflow-x-clip">
      {/* Compact 3-column metrics strip (no submitted count!) */}
      <div className="grid grid-cols-3 rounded-2xl border app-surface divide-x app-border min-w-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium app-text-muted">Активных</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums">{metrics.active}</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium app-text-muted">До 24 часов</p>
          <p
            className="mt-1 text-2xl font-bold font-mono tabular-nums"
            style={{ color: metrics.urgent > 0 ? 'var(--type-deadline)' : undefined }}
          >
            {metrics.urgent}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium app-text-muted">Просрочено</p>
          <p
            className="mt-1 text-2xl font-bold font-mono tabular-nums"
            style={{ color: metrics.overdue > 0 ? 'var(--type-exam)' : undefined }}
          >
            {metrics.overdue}
          </p>
        </div>
      </div>

      {/* Main container */}
      <div className="rounded-2xl border app-surface overflow-visible">
        {/* Toolbar */}
        <div className="p-4 border-b app-border space-y-3">
          {/* Row 1: View switcher + LMS Home Link + Add button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-xl app-surface-muted w-full sm:w-auto">
              {(
                [
                  { id: 'active', label: 'Активные' },
                  { id: 'program', label: 'Дисциплины' },
                  { id: 'done', label: 'Сданные' },
                  { id: 'archive', label: archiveCount > 0 ? `Архив (${archiveCount})` : 'Архив' },
                ] as Array<{ id: StatusView; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusView(tab.id);
                    setSubjectFilter('all');
                    if (tab.id !== 'active') setDueFilter('all');
                  }}
                  className={`px-1.5 sm:px-3 py-1.5 min-h-[34px] text-[11px] sm:text-xs font-medium rounded-lg transition-all whitespace-nowrap truncate ${
                    statusView === tab.id
                      ? 'app-surface shadow-xs font-semibold'
                      : 'app-text-muted hover:text-[var(--app-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={lmsBaseUrl || 'https://lms.tversu.ru'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border app-border px-3 py-2 text-xs font-medium app-accent-text hover:opacity-85 whitespace-nowrap min-h-[36px]"
              >
                <span>lms.tversu.ru</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={onAddTask}
                className="inline-flex items-center gap-1.5 rounded-xl app-btn-primary px-3 py-2 text-xs font-medium whitespace-nowrap min-h-[36px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить</span>
              </button>
            </div>
          </div>

          {/* Row 2: Short non-truncating search + custom dropdown filters */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <div className={`${statusView === 'program' ? 'sm:col-span-12' : statusView === 'active' ? 'sm:col-span-5' : 'sm:col-span-7'} relative`}>
              <Search className="w-4 h-4 app-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={statusView === 'program' ? 'Поиск по курсу…' : 'Поиск по заданиям…'}
                aria-label="Поиск"
                className="w-full min-h-[40px] rounded-xl border app-border app-surface-muted pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Очистить поиск"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded app-text-muted"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {statusView !== 'program' && (
              <>
                <div className={statusView === 'active' ? 'sm:col-span-4' : 'sm:col-span-5'}>
                  <CustomSelect
                    value={subjectFilter}
                    options={subjectOptions}
                    onChange={setSubjectFilter}
                    placeholder="Дисциплина"
                    searchable
                  />
                </div>
                {statusView === 'active' && (
                  <div className="sm:col-span-3">
                    <CustomSelect
                      value={dueFilter}
                      options={dueOptions}
                      onChange={(v) => setDueFilter(v as DueFilter)}
                      placeholder="Срок"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {hasFilters && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium app-accent-text hover:underline"
              >
                <X className="w-3.5 h-3.5" />
                Сбросить фильтры
              </button>
            </div>
          )}

          {statusView === 'archive' && (
            <p className="text-xs app-text-muted">
              {autoArchiveEnabled
                ? `Сданные задания автоматически переносятся в архив через ${autoArchiveDays} дн. Их можно восстановить в любой момент.`
                : 'Автоархивация отключена в Настройках — здесь хранятся задания, перенесённые вручную.'}
            </p>
          )}
        </div>

        {/* PROGRAM / SYLLABUS VIEW */}
        {statusView === 'program' ? (
          filteredCourses.length === 0 ? (
            <div className="p-8 sm:p-12 text-center">
              <BookOpen className="w-8 h-8 mx-auto app-text-muted opacity-60" />
              <h2 className="mt-3 text-base font-semibold">Программа дисциплин ещё не загружена</h2>
              <p className="mt-1.5 text-sm app-text-muted max-w-md mx-auto leading-relaxed">
                Выполните синхронизацию по маркеру доступа Canvas в Настройках — подтянутся все актуальные дисциплины
                {courseFilterEnabled && courseFilterText ? ` («${courseFilterText}»)` : ''}, их программы обучения и полный список заданий.
              </p>
              <button
                type="button"
                onClick={onOpenSync}
                className="mt-5 inline-flex items-center gap-2 rounded-xl app-btn-primary px-4 py-2.5 text-sm font-medium"
              >
                <RefreshCw className="w-4 h-4" />
                Открыть Настройки
              </button>
            </div>
          ) : (
            <ul className="divide-y app-border anim-fade-slide">
              {filteredCourses.map((course) => {
                const isOpen = expandedCourseId === course.id;
                const courseTasks = tasksByCourse.get(course.canvasId) ?? [];
                return (
                  <li key={course.id}>
                    <button
                      type="button"
                      onClick={() => setExpandedCourseId(isOpen ? null : course.id)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm sm:text-[15px] font-semibold leading-snug">
                          {course.cleanName}
                        </p>
                        <p className="mt-0.5 text-xs app-text-muted truncate">
                          {courseTasks.length > 0
                            ? `${courseTasks.length} заданий`
                            : course.assignmentsCount > 0
                              ? `${course.assignmentsCount} заданий в ЛМС`
                              : 'Без заданий'}
                          {course.syllabusSummary ? ' · есть программа обучения' : ''}
                        </p>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 app-text-muted shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className="px-5 pb-5 space-y-4 app-surface-muted border-t app-border pt-4 anim-fade-slide">
                        {course.url && (
                          <a
                            href={course.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium app-accent-text hover:underline"
                          >
                            Открыть курс в ЛМС ТвГУ
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}

                        {course.syllabusSummary && (
                          <div className="rounded-xl border app-border app-surface p-4">
                            <p className="text-xs font-semibold app-text-muted mb-1.5">Программа обучения</p>
                            <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
                              {course.syllabusSummary}
                            </p>
                          </div>
                        )}

                        {courseTasks.length > 0 ? (
                          <ul className="rounded-xl border app-border app-surface divide-y app-border overflow-hidden">
                            {courseTasks.map((t) => (
                              <li key={t.id}>
                                <button
                                  type="button"
                                  onClick={() => onOpenTask(t)}
                                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                                >
                                  <div className="min-w-0">
                                    <p
                                      className={`text-sm font-medium truncate ${
                                        t.status === 'done' ? 'line-through app-text-muted' : ''
                                      }`}
                                    >
                                      {t.title}
                                    </p>
                                    <p className="text-[11px] app-text-muted">
                                      {getStatusLabel(t.status)}
                                      {t.dueAt ? ` · до ${formatDateTimeRu(t.dueAt)}` : ' · без дедлайна'}
                                    </p>
                                  </div>
                                  <span className="text-xs app-accent-text shrink-0">Открыть</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs app-text-muted">По этой дисциплине заданий пока не найдено.</p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : loading ? (
          <div className="divide-y app-border">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="p-4 flex items-center gap-4 animate-pulse">
                <div className="w-5 h-5 rounded-full app-surface-muted shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-32 app-surface-muted rounded" />
                  <div className="h-4 w-56 app-surface-muted rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <h2 className="text-base font-semibold">Заданий из ЛМС ТвГУ пока нет</h2>
            <p className="mt-2 text-sm app-text-muted max-w-md mx-auto leading-relaxed">
              Подключите маркер доступа Canvas или веб-канал календаря lms.tversu.ru в Настройках — все задания, описания и ссылки появятся здесь.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenSync}
                className="inline-flex items-center gap-2 rounded-xl app-btn-primary px-4 py-2.5 text-sm font-medium"
              >
                <RefreshCw className="w-4 h-4" />
                Подключить ЛМС
              </button>
              <button
                type="button"
                onClick={onUploadLmsFile}
                className="inline-flex items-center gap-2 rounded-xl border app-border px-4 py-2.5 text-sm font-medium"
              >
                <Upload className="w-4 h-4" />
                Загрузить .ics
              </button>
            </div>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm app-text-muted">
              {statusView === 'archive'
                ? 'Архив пока пуст.'
                : statusView === 'done'
                  ? 'Сданных заданий вне архива нет.'
                  : 'По выбранным фильтрам заданий не найдено.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 text-xs font-medium app-accent-text hover:underline"
              >
                Сбросить фильтры
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y app-border anim-fade-slide" role="list">
            {filteredTasks.map((task) => {
              const urgency = task.dueAt
                ? getDeadlineUrgency(task.dueAt, task.status, nowMs)
                : { kind: 'later' as const, label: 'Без срока', stage: null, diffMinutes: Infinity };
              const isDone = task.status === 'done';
              const urgencyColor =
                urgency.kind === 'overdue'
                  ? 'var(--type-exam)'
                  : urgency.kind === 'soon'
                    ? 'var(--type-deadline)'
                    : urgency.kind === 'done'
                      ? 'var(--type-practice)'
                      : 'var(--app-text-muted)';

              return (
                <li
                  key={task.id}
                  onClick={() => onOpenTask(task)}
                  className="px-4 py-3.5 sm:px-5 sm:py-4 hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onToggleStatus(task, isDone ? 'pending' : 'done');
                      }}
                      aria-label={isDone ? 'Вернуть в активные' : 'Отметить как сдано'}
                      className="mt-0.5 min-w-[36px] min-h-[36px] -m-2 flex items-center justify-center rounded-lg app-text-muted shrink-0"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--type-practice)' }} />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs app-text-muted min-w-0">
                        <span className="font-medium text-[var(--app-text)] opacity-85 truncate max-w-full sm:max-w-[260px]">
                          {task.subject}
                        </span>
                        {resolveTaskSubjectPins(pins, task.subject).slice(0, 2).map((p) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: p.color }}
                          >
                            {p.display !== 'badge' && (
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                            )}
                            {p.display !== 'dot' && <span>{p.label}</span>}
                          </span>
                        ))}
                        <span aria-hidden="true">·</span>
                        <span>{getSourceLabel(task.source)}</span>
                      </div>
                      <p
                        className={`mt-1 text-sm sm:text-[15px] font-medium leading-snug break-words ${
                          isDone ? 'line-through app-text-muted' : ''
                        }`}
                      >
                        {task.title}
                      </p>
                      {task.description && (
                        <p className="mt-1 text-xs app-text-muted line-clamp-1">{task.description}</p>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 pl-9 sm:pl-0 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="sm:text-right">
                      <p className="text-xs font-mono tabular-nums whitespace-nowrap">
                        {task.dueAt ? formatDateTimeRu(task.dueAt) : 'Без дедлайна'}
                      </p>
                      <p
                        className="text-xs font-medium whitespace-nowrap"
                        style={{ color: urgencyColor }}
                      >
                        {urgency.label}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isDone && (
                        <button
                          type="button"
                          onClick={() => void onToggleArchive(task, !task.archived)}
                          aria-label={task.archived ? 'Восстановить из архива' : 'Отправить в архив'}
                          title={task.archived ? 'Восстановить из архива' : 'Отправить в архив'}
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl app-text-muted hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          {task.archived ? (
                            <ArchiveRestore className="w-4 h-4" />
                          ) : (
                            <Archive className="w-4 h-4" />
                          )}
                        </button>
                      )}
                      {task.url && (
                        <a
                          href={task.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border app-border px-2.5 py-1.5 text-xs font-medium app-accent-text hover:opacity-85 whitespace-nowrap min-h-[36px]"
                        >
                          <span>ЛМС</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setPendingDelete(task)}
                        aria-label="Удалить задание"
                        title="Удалить (если не для меня)"
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl app-text-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-task-confirm-title"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border app-border app-surface p-5 sm:p-6 shadow-2xl anim-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="delete-task-confirm-title" className="text-base font-semibold">
              Удалить это задание?
            </h3>
            <p className="mt-2 text-sm font-medium leading-snug break-words">
              {pendingDelete.title}
            </p>
            <p className="mt-1 text-xs app-text-muted">{pendingDelete.subject}</p>
            {pendingDelete.externalUid && (
              <p className="mt-2.5 text-xs app-text-muted leading-relaxed">
                Задание из ЛМС будет скрыто и не вернётся при следующей синхронизации (при желании его можно вернуть в Настройках → Пины и метки).
              </p>
            )}
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="rounded-xl border app-border px-4 py-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteTask(pendingDelete);
                    setPendingDelete(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-medium"
              >
                {deleting ? 'Удаление…' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
