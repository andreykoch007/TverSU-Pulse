import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Link2,
  Lock,
  Paperclip,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  canPickLocalDirectory,
  deleteLocalAttachment,
  formatFileSize,
  getSavedDirectoryEntries,
  listLocalAttachments,
  pickAndSaveDirectoryHandle,
  saveLocalAttachment,
  type LocalAttachmentRecord,
} from '../lib/attachmentsDb';
import {
  formatTimeRu,
  getEventTypeColorVar,
  getEventTypeLabel,
  getSourceLabel,
  isExternalSource,
  toLocalDateTimeInput,
} from '../lib/dateUtils';
import { sanitizeHttpUrl } from '../lib/icsParser';
import { FIELD_LIMITS, type CalendarEvent, type EventType, type ExternalLink as ExtLink } from '../lib/types';
import { CustomSelect } from './CustomSelect';

interface EventModalProps {
  open: boolean;
  initialEvent?: CalendarEvent | null;
  defaultDate?: Date;
  defaultFolderHint?: string;
  onClose: () => void;
  onAttachmentsChanged?: () => void;
  onSave: (data: {
    id?: string;
    subject: string;
    title: string;
    startAt: string;
    endAt: string;
    location: string;
    teacher: string;
    eventType: EventType;
    url: string;
    source: 'tversu_site' | 'schedule_ics' | 'lms_ics' | 'manual';
    externalUid?: string;
    folderHint?: string;
    externalLinks?: ExtLink[];
  }, isExisting: boolean) => Promise<void>;
  onSaveMaterials?: (eventId: string, folderHint: string, externalLinks: ExtLink[]) => Promise<void>;
  onDelete?: (eventId: string) => Promise<void>;
}

const EVENT_TYPE_OPTIONS = [
  { value: 'lecture', label: 'Лекция', dotColor: 'var(--type-lecture)' },
  { value: 'practice', label: 'Практика', dotColor: 'var(--type-practice)' },
  { value: 'lab', label: 'Лабораторная', dotColor: 'var(--type-lab)' },
  { value: 'exam', label: 'Экзамен / зачёт', dotColor: 'var(--type-exam)' },
  { value: 'other', label: 'Другое', dotColor: 'var(--type-other)' },
];

export const EventModal: React.FC<EventModalProps> = ({
  open,
  initialEvent,
  defaultDate,
  defaultFolderHint,
  onClose,
  onAttachmentsChanged,
  onSave,
  onSaveMaterials,
  onDelete,
}) => {
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [location, setLocation] = useState('');
  const [teacher, setTeacher] = useState('');
  const [eventType, setEventType] = useState<EventType>('lecture');
  const [url, setUrl] = useState('');
  const [folderHint, setFolderHint] = useState('');
  const [externalLinks, setExternalLinks] = useState<ExtLink[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [editUnlocked, setEditUnlocked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Local IndexedDB attachments
  const [attachments, setAttachments] = useState<LocalAttachmentRecord[]>([]);
  const [previewItem, setPreviewItem] = useState<{ name: string; mime: string; url: string } | null>(null);
  const [dirEntries, setDirEntries] = useState<{
    label: string;
    files: Array<{ name: string; kind: 'file' | 'directory'; getFile?: () => Promise<File> }>;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isAuto = Boolean(initialEvent && isExternalSource(initialEvent.source));

  useEffect(() => {
    if (!open) {
      if (previewItem?.url) URL.revokeObjectURL(previewItem.url);
      setPreviewItem(null);
      return;
    }
    setError('');
    setNewLinkLabel('');
    setNewLinkUrl('');
    if (initialEvent) {
      setSubject(initialEvent.subject);
      setTitle(initialEvent.title);
      setStartLocal(toLocalDateTimeInput(initialEvent.startAt));
      setEndLocal(toLocalDateTimeInput(initialEvent.endAt));
      setLocation(initialEvent.location);
      setTeacher(initialEvent.teacher);
      setEventType(initialEvent.eventType);
      setUrl(initialEvent.url);
      setFolderHint(initialEvent.folderHint ?? '');
      setExternalLinks(initialEvent.externalLinks ?? []);
      setEditUnlocked(!isExternalSource(initialEvent.source));
      void listLocalAttachments(initialEvent.id).then(setAttachments);
      void getSavedDirectoryEntries(`event_${initialEvent.id}`).then(setDirEntries);
    } else {
      const start = defaultDate ? new Date(defaultDate) : new Date();
      start.setHours(9, 45, 0, 0);
      const end = new Date(start.getTime() + 95 * 60 * 1000);
      setSubject('');
      setTitle('');
      setStartLocal(toLocalDateTimeInput(start.toISOString()));
      setEndLocal(toLocalDateTimeInput(end.toISOString()));
      setLocation('');
      setTeacher('');
      setEventType('lecture');
      setUrl('');
      setFolderHint(defaultFolderHint ?? '');
      setExternalLinks([]);
      setEditUnlocked(true);
      setAttachments([]);
      setDirEntries(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialEvent, defaultDate]);

  if (!open) return null;

  const handleAttachFile = async (file: File | undefined) => {
    if (!file || !initialEvent) return;
    setError('');
    try {
      await saveLocalAttachment(initialEvent.id, file);
      const list = await listLocalAttachments(initialEvent.id);
      setAttachments(list);
      onAttachmentsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить файл.');
    }
  };

  const handleDeleteAttachment = async (id: string) => {
    if (!initialEvent) return;
    await deleteLocalAttachment(id);
    setAttachments(await listLocalAttachments(initialEvent.id));
    onAttachmentsChanged?.();
  };

  const handleOpenBlob = (name: string, mime: string, blob: Blob) => {
    if (previewItem?.url) URL.revokeObjectURL(previewItem.url);
    const objectUrl = URL.createObjectURL(blob);
    if (mime.startsWith('image/') || mime === 'application/pdf' || mime.startsWith('text/')) {
      setPreviewItem({ name, mime, url: objectUrl });
    } else {
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  };

  const handlePickPcFolder = async () => {
    if (!initialEvent) return;
    try {
      const label = await pickAndSaveDirectoryHandle(`event_${initialEvent.id}`);
      if (label) {
        const nextHint = folderHint || label;
        setFolderHint(nextHint);
        const entries = await getSavedDirectoryEntries(`event_${initialEvent.id}`);
        setDirEntries(entries);
        if (onSaveMaterials) {
          await onSaveMaterials(initialEvent.id, nextHint, externalLinks);
        }
      }
    } catch {
      // User cancelled picker
    }
  };

  const handleAddCloudLink = async () => {
    const cleanUrl = sanitizeHttpUrl(newLinkUrl);
    if (!cleanUrl) {
      setError('Укажите корректную ссылку (https://...).');
      return;
    }
    const label = newLinkLabel.trim().slice(0, FIELD_LIMITS.linkLabelMax) || 'Материалы';
    const next = [...externalLinks, { label, url: cleanUrl }].slice(0, FIELD_LIMITS.maxExternalLinks);
    setExternalLinks(next);
    setNewLinkLabel('');
    setNewLinkUrl('');
    setError('');
    if (initialEvent && !editUnlocked && onSaveMaterials) {
      await onSaveMaterials(initialEvent.id, folderHint, next);
    }
  };

  const handleRemoveCloudLink = async (idx: number) => {
    const next = externalLinks.filter((_, i) => i !== idx);
    setExternalLinks(next);
    if (initialEvent && !editUnlocked && onSaveMaterials) {
      await onSaveMaterials(initialEvent.id, folderHint, next);
    }
  };

  const handleSaveFolderHint = async () => {
    if (initialEvent && onSaveMaterials) {
      await onSaveMaterials(initialEvent.id, folderHint, externalLinks);
    }
  };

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
    const startDate = new Date(startLocal);
    const endDate = new Date(endLocal);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setError('Укажите корректное время начала и окончания.');
      return;
    }
    if (endDate.getTime() <= startDate.getTime()) {
      setError('Время окончания должно быть позже времени начала.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          id: initialEvent?.id,
          subject: subject.trim(),
          title: title.trim() || subject.trim(),
          startAt: startDate.toISOString(),
          endAt: endDate.toISOString(),
          location: location.trim(),
          teacher: teacher.trim(),
          eventType,
          url: url.trim(),
          source: initialEvent?.source ?? 'manual',
          externalUid: initialEvent?.externalUid ?? '',
          folderHint: folderHint.trim(),
          externalLinks,
        },
        Boolean(initialEvent),
      );
      onClose();
    } catch {
      setError('Не удалось сохранить пару.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialEvent || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(initialEvent.id);
      onClose();
    } catch {
      setError('Не удалось удалить событие.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border app-surface p-5 sm:p-6 shadow-2xl anim-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs app-text-muted">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: getEventTypeColorVar(eventType) }}
              />
              <span>{getEventTypeLabel(eventType)}</span>
              {initialEvent && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{getSourceLabel(initialEvent.source)}</span>
                </>
              )}
            </div>
            <h2 id="event-modal-title" className="mt-1 text-lg font-bold tracking-tight">
              {initialEvent ? (editUnlocked ? 'Редактирование занятия' : initialEvent.subject) : 'Добавить занятие'}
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

        {/* Locked read-only view for auto-synced classes */}
        {initialEvent && !editUnlocked ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border app-border app-surface-muted p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="app-text-muted">Время</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatTimeRu(initialEvent.startAt)} – {formatTimeRu(initialEvent.endAt)}
                </span>
              </div>
              {initialEvent.location && (
                <div className="flex items-center justify-between gap-2">
                  <span className="app-text-muted">Аудитория</span>
                  <span className="font-medium text-right">{initialEvent.location}</span>
                </div>
              )}
              {initialEvent.teacher && (
                <div className="flex items-center justify-between gap-2">
                  <span className="app-text-muted">Преподаватель</span>
                  <span className="font-medium text-right">{initialEvent.teacher}</span>
                </div>
              )}
              {initialEvent.url && (
                <div className="pt-2 border-t app-border">
                  <a
                    href={initialEvent.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium app-accent-text hover:underline"
                  >
                    Открыть ссылку на пару
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>

            {isAuto && (
              <div className="flex items-center justify-between gap-3 rounded-xl border app-border px-3.5 py-2.5 text-xs app-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Данные из расписания защищены от случайных правок
                </span>
                <button
                  type="button"
                  onClick={() => setEditUnlocked(true)}
                  className="inline-flex items-center gap-1 font-medium app-accent-text hover:underline whitespace-nowrap shrink-0"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Изменить
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor="ev-subject" className="block text-xs font-medium app-text-muted mb-1.5">
                Дисциплина
              </label>
              <input
                id="ev-subject"
                type="text"
                maxLength={FIELD_LIMITS.subjectMax}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Конституционное право"
                className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CustomSelect
                label="Тип занятия"
                value={eventType}
                options={EVENT_TYPE_OPTIONS}
                onChange={(v) => setEventType(v as EventType)}
              />
              <div>
                <label htmlFor="ev-location" className="block text-xs font-medium app-text-muted mb-1.5">
                  Аудитория / корпус
                </label>
                <input
                  id="ev-location"
                  type="text"
                  maxLength={FIELD_LIMITS.locationMax}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Корпус 3, ауд. 214"
                  className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ev-start" className="block text-xs font-medium app-text-muted mb-1.5">
                  Начало
                </label>
                <input
                  id="ev-start"
                  type="datetime-local"
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                  className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                  required
                />
              </div>
              <div>
                <label htmlFor="ev-end" className="block text-xs font-medium app-text-muted mb-1.5">
                  Окончание
                </label>
                <input
                  id="ev-end"
                  type="datetime-local"
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                  className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ev-teacher" className="block text-xs font-medium app-text-muted mb-1.5">
                  Преподаватель
                </label>
                <input
                  id="ev-teacher"
                  type="text"
                  maxLength={FIELD_LIMITS.teacherMax}
                  value={teacher}
                  onChange={(e) => setTeacher(e.target.value)}
                  placeholder="Иванов И.И."
                  className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                />
              </div>
              <div>
                <label htmlFor="ev-url" className="block text-xs font-medium app-text-muted mb-1.5">
                  Онлайн-ссылка
                </label>
                <input
                  id="ev-url"
                  type="url"
                  maxLength={FIELD_LIMITS.urlMax}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ev-title" className="block text-xs font-medium app-text-muted mb-1.5">
                Тема (необязательно)
              </label>
              <input
                id="ev-title"
                type="text"
                maxLength={FIELD_LIMITS.eventTitleMax}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Семинар №4"
                className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
            </div>
          </div>
        )}

        {/* Attachments & folder section (available for existing events) */}
        {initialEvent && (
          <div className="mt-5 pt-4 border-t app-border space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold inline-flex items-center gap-1.5">
                <Paperclip className="w-4 h-4 app-text-muted" />
                Материалы к паре
              </h3>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border app-border px-3 py-1.5 text-xs font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Файл
                </button>
                {canPickLocalDirectory() && (
                  <button
                    type="button"
                    onClick={() => void handlePickPcFolder()}
                    className="inline-flex items-center gap-1.5 rounded-xl border app-border px-3 py-1.5 text-xs font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Папка
                  </button>
                )}
              </div>
            </div>

            {/* Folder path hint */}
            <div className="flex gap-2">
              <input
                type="text"
                value={folderHint}
                maxLength={FIELD_LIMITS.folderHintMax}
                onChange={(e) => setFolderHint(e.target.value)}
                onBlur={() => void handleSaveFolderHint()}
                placeholder="Ориентир папки (напр. Внутреннее хранилище — Материалы ТвГУ)"
                className="flex-1 rounded-xl border app-border app-surface px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
            </div>

            {/* Saved PC Directory entries */}
            {dirEntries && dirEntries.files.length > 0 && (
              <div className="rounded-xl border app-border app-surface-muted p-3 space-y-1.5">
                <p className="text-[11px] font-medium app-text-muted">
                  Папка на ПК: {dirEntries.label}
                </p>
                <div className="max-h-32 overflow-y-auto divide-y app-border">
                  {dirEntries.files.map((entry) => (
                    <div key={entry.name} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate inline-flex items-center gap-1.5">
                        {entry.kind === 'directory' ? (
                          <FolderOpen className="w-3.5 h-3.5 app-text-muted shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 app-text-muted shrink-0" />
                        )}
                        {entry.name}
                      </span>
                      {entry.getFile && (
                        <button
                          type="button"
                          onClick={async () => {
                            const f = await entry.getFile!();
                            handleOpenBlob(f.name, f.type, f);
                          }}
                          className="app-accent-text hover:underline shrink-0"
                        >
                          Открыть
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Local IndexedDB files */}
            {attachments.length > 0 && (
              <ul className="divide-y app-border rounded-xl border app-border overflow-hidden">
                {attachments.map((att) => (
                  <li key={att.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{att.name}</p>
                      <p className="text-[11px] app-text-muted">{formatFileSize(att.size)} · на устройстве</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenBlob(att.name, att.mimeType, att.blob)}
                        aria-label="Открыть файл"
                        className="p-1.5 rounded-lg app-accent-text hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        {att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf' || att.mimeType.startsWith('text/') ? (
                          <Eye className="w-4 h-4" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAttachment(att.id)}
                        aria-label="Удалить файл"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* In-app file previewer */}
            {previewItem && (
              <div className="rounded-xl border app-border overflow-hidden">
                <div className="px-3 py-2 border-b app-border app-surface-muted flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium truncate">{previewItem.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(previewItem.url);
                      setPreviewItem(null);
                    }}
                    className="app-text-muted hover:text-[var(--app-text)] shrink-0"
                  >
                    Закрыть
                  </button>
                </div>
                {previewItem.mime.startsWith('image/') ? (
                  <img
                    src={previewItem.url}
                    alt={previewItem.name}
                    className="max-h-72 w-full object-contain bg-black/5"
                  />
                ) : (
                  <iframe
                    src={previewItem.url}
                    title={previewItem.name}
                    className="w-full h-72 bg-white"
                  />
                )}
              </div>
            )}

            {/* Cloud links */}
            <div className="space-y-2">
              {externalLinks.map((lnk, idx) => (
                <div
                  key={`${lnk.url}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border app-border px-3 py-2 text-xs"
                >
                  <a
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-w-0 font-medium app-accent-text hover:underline"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lnk.label}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleRemoveCloudLink(idx)}
                    aria-label="Удалить ссылку"
                    className="p-1 text-red-500 hover:bg-red-500/10 rounded"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newLinkLabel}
                  maxLength={FIELD_LIMITS.linkLabelMax}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Название (Яндекс.Диск)"
                  className="sm:col-span-4 rounded-xl border app-border app-surface px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                />
                <input
                  type="url"
                  value={newLinkUrl}
                  maxLength={FIELD_LIMITS.urlMax}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://disk.yandex.ru/..."
                  className="sm:col-span-6 rounded-xl border app-border app-surface px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                />
                <button
                  type="button"
                  onClick={() => void handleAddCloudLink()}
                  className="sm:col-span-2 rounded-xl border app-border px-3 py-2 text-xs font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Добавить
                </button>
              </div>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-xs text-red-500">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-between gap-3 pt-4 border-t app-border">
          {initialEvent && editUnlocked && onDelete ? (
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
