import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ExternalLink,
  Folder,
  FolderOpen,
  LogOut,
  Palette,
  Pencil,
  PictureInPicture2,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatRelativeSyncTime } from '../lib/dateUtils';
import { sanitizeHttpUrl } from '../lib/icsParser';
import {
  CUSTOM_CSS_TEMPLATE,
  SCHEME_OPTIONS,
  SKIN_OPTIONS,
  applyThemeToDocument,
  deleteSavedCustomTheme,
  extractThemePalette,
  getActiveCustomThemeId,
  loadSavedCustomThemes,
  saveNewCustomTheme,
  setActiveCustomThemeId,
  updateSavedCustomTheme,
  type BaseScheme,
  type SavedCustomTheme,
} from '../lib/themeEngine';
import {
  DEFAULT_COURSE_FILTER,
  DEFAULT_LMS_BASE_URL,
  FIELD_LIMITS,
  type ThemeMode,
  type UserProfile,
} from '../lib/types';
import type { PinConfig } from '../lib/pinsStore';
import { CustomSelect, type CustomSelectOption } from './CustomSelect';
import { PinsManagerSection } from './PinsManagerSection';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeAutoIcon } from './ThemeAutoIcon';

interface TversuGroup {
  groupName: string;
  facultyName: string;
}

interface SyncSettingsViewProps {
  profile: UserProfile | null;
  userEmail: string;
  theme: ThemeMode;
  baseScheme: BaseScheme;
  syncingAny: boolean;
  syncingLms: boolean;
  syncingCanvas: boolean;
  syncingTversuSchedule: boolean;
  syncingScheduleIcs: boolean;
  onSyncAll: () => Promise<void>;
  onChangeTheme: (next: ThemeMode) => Promise<void>;
  onChangeBaseScheme: (next: BaseScheme) => Promise<void>;
  onCustomCssChanged: (message: string) => void;
  onSaveProfile: (updates: {
    displayName: string;
    groupName: string;
    autoSyncMinutes: number;
  }) => Promise<void>;
  onUpdateSettings: (updates: {
    courseFilterEnabled?: boolean;
    courseFilterText?: string;
    autoArchiveEnabled?: boolean;
    autoArchiveDays?: number;
    lmsBaseUrl?: string;
    defaultMaterialsFolderLabel?: string;
  }) => Promise<void>;
  onSaveAndSyncLms: (url: string) => Promise<void>;
  savedCanvasCreds: { baseUrl: string; token: string } | null;
  onSaveCanvasToken: (baseUrl: string, token: string) => void;
  onClearCanvasToken: () => void;
  pins: PinConfig[];
  subjects: string[];
  ignoredTasksCount: number;
  onChangePins: (next: PinConfig[]) => void;
  onResetPins: () => void;
  onRestoreIgnoredTasks: () => void;
  onSyncCanvasToken: (baseUrl: string, token: string) => Promise<void>;
  onSyncTversuSchedule: (groupName: string, includeExams: boolean) => Promise<void>;
  onSaveAndSyncScheduleIcs: (url: string) => Promise<void>;
  onUploadLmsFile: () => void;
  onUploadScheduleFile: () => void;
  onOpenCompactDock: () => void;
  onSignOut: () => Promise<void>;
}

const SYNC_INTERVAL_OPTIONS: CustomSelectOption[] = [
  { value: '5', label: 'Каждые 5 мин' },
  { value: '15', label: 'Каждые 15 мин' },
  { value: '30', label: 'Каждые 30 мин' },
  { value: '60', label: 'Каждый час' },
];

export const SyncSettingsView: React.FC<SyncSettingsViewProps> = ({
  profile,
  userEmail,
  theme,
  baseScheme,
  syncingAny,
  syncingLms,
  syncingCanvas,
  syncingTversuSchedule,
  syncingScheduleIcs,
  onSyncAll,
  onChangeTheme,
  onChangeBaseScheme,
  onCustomCssChanged,
  onSaveProfile,
  onUpdateSettings,
  onSaveAndSyncLms,
  savedCanvasCreds,
  onSaveCanvasToken,
  onClearCanvasToken,
  pins,
  subjects,
  ignoredTasksCount,
  onChangePins,
  onResetPins,
  onRestoreIgnoredTasks,
  onSyncCanvasToken,
  onSyncTversuSchedule,
  onSaveAndSyncScheduleIcs,
  onUploadLmsFile,
  onUploadScheduleFile,
  onOpenCompactDock,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [groupName, setGroupName] = useState(profile?.groupName ?? '');
  const [autoSyncMinutes, setAutoSyncMinutes] = useState(profile?.autoSyncMinutes ?? 15);
  const [lmsUrl, setLmsUrl] = useState(profile?.lmsCalendarUrl ?? '');
  const [scheduleUrl, setScheduleUrl] = useState(profile?.scheduleCalendarUrl ?? '');
  const [canvasBaseUrl, setCanvasBaseUrl] = useState(
    savedCanvasCreds?.baseUrl || profile?.lmsBaseUrl || DEFAULT_LMS_BASE_URL,
  );
  const [canvasToken, setCanvasToken] = useState(savedCanvasCreds?.token ?? '');
  const [rememberCanvasToken, setRememberCanvasToken] = useState(Boolean(savedCanvasCreds?.token));
  const [savingProfile, setSavingProfile] = useState(false);

  // Course filter & preferences
  const [courseFilterEnabled, setCourseFilterEnabled] = useState(profile?.courseFilterEnabled ?? true);
  const [courseFilterText, setCourseFilterText] = useState(profile?.courseFilterText ?? DEFAULT_COURSE_FILTER);
  const [autoArchiveEnabled, setAutoArchiveEnabled] = useState(profile?.autoArchiveEnabled ?? true);
  const [autoArchiveDays, setAutoArchiveDays] = useState(profile?.autoArchiveDays ?? 5);
  const [defaultFolderLabel, setDefaultFolderLabel] = useState(profile?.defaultMaterialsFolderLabel ?? '');
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Saved custom CSS themes folder state
  const [savedThemes, setSavedThemes] = useState<SavedCustomTheme[]>(() => loadSavedCustomThemes());
  const [activeCustomId, setActiveCustomId] = useState<string | null>(() => getActiveCustomThemeId());
  const [themesFolderOpen, setThemesFolderOpen] = useState<boolean>(
    () => loadSavedCustomThemes().length > 0 || theme === 'custom',
  );
  const [themeEditorOpen, setThemeEditorOpen] = useState<boolean>(false);
  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [draftThemeName, setDraftThemeName] = useState('');
  const [draftThemeCss, setDraftThemeCss] = useState('');
  const [confirmDeleteThemeId, setConfirmDeleteThemeId] = useState<string | null>(null);
  const cssFileRef = useRef<HTMLInputElement>(null);
  const draftPalette = useMemo(() => extractThemePalette(draftThemeCss), [draftThemeCss]);

  // Official TverSU timetable groups loaded from /api/tversu/groups
  const [tversuGroups, setTversuGroups] = useState<TversuGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState('');
  const [selectedFaculty, setSelectedFaculty] = useState('');
  const [selectedGroup, setSelectedGroup] = useState(profile?.groupName ?? '');
  const [includeExams, setIncludeExams] = useState(true);
  const [showFallbackIcs, setShowFallbackIcs] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setGroupName(profile.groupName);
    setAutoSyncMinutes(profile.autoSyncMinutes);
    setLmsUrl(profile.lmsCalendarUrl);
    setScheduleUrl(profile.scheduleCalendarUrl);
    setCanvasBaseUrl(profile.lmsBaseUrl || DEFAULT_LMS_BASE_URL);
    setCourseFilterEnabled(profile.courseFilterEnabled ?? true);
    setCourseFilterText(profile.courseFilterText ?? DEFAULT_COURSE_FILTER);
    setAutoArchiveEnabled(profile.autoArchiveEnabled ?? true);
    setAutoArchiveDays(profile.autoArchiveDays ?? 5);
    setDefaultFolderLabel(profile.defaultMaterialsFolderLabel ?? '');
    if (profile.groupName && !selectedGroup) {
      setSelectedGroup(profile.groupName);
    }
  }, [profile, selectedGroup]);

  useEffect(() => {
    let active = true;
    const loadGroups = async () => {
      setGroupsLoading(true);
      setGroupsError('');
      try {
        const res = await fetch('/api/tversu/groups');
        const data = (await res.json()) as { groups?: TversuGroup[]; error?: string };
        if (!res.ok) throw new Error(data.error || 'Не удалось загрузить список факультетов.');
        if (!active) return;
        const list = Array.isArray(data.groups) ? data.groups : [];
        setTversuGroups(list);

        if (list.length > 0) {
          const profileGroup = profile?.groupName?.trim();
          const matched = profileGroup
            ? list.find((g) => g.groupName.toLowerCase() === profileGroup.toLowerCase())
            : undefined;
          if (matched) {
            setSelectedFaculty(matched.facultyName);
            setSelectedGroup(matched.groupName);
          } else {
            const firstFaculty = list[0].facultyName;
            setSelectedFaculty((prev) => prev || firstFaculty);
          }
        }
      } catch (err) {
        if (!active) return;
        setGroupsError(err instanceof Error ? err.message : 'Ошибка загрузки групп ТвГУ.');
      } finally {
        if (active) setGroupsLoading(false);
      }
    };
    void loadGroups();
    return () => {
      active = false;
    };
  }, [profile?.groupName]);

  const facultyOptions: CustomSelectOption[] = useMemo(() => {
    return Array.from(new Set(tversuGroups.map((g) => g.facultyName)))
      .sort((a, b) => a.localeCompare(b, 'ru'))
      .map((fac) => ({ value: fac, label: fac }));
  }, [tversuGroups]);

  const groupOptions: CustomSelectOption[] = useMemo(() => {
    const list = selectedFaculty
      ? tversuGroups.filter((g) => g.facultyName === selectedFaculty)
      : tversuGroups;
    return list.map((g) => ({ value: g.groupName, label: g.groupName }));
  }, [tversuGroups, selectedFaculty]);

  const handleFacultyChange = (nextFaculty: string) => {
    setSelectedFaculty(nextFaculty);
    const first = tversuGroups.find((g) => g.facultyName === nextFaculty);
    setSelectedGroup(first?.groupName ?? '');
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim() || 'Студент ТвГУ',
        groupName: (groupName || selectedGroup).trim(),
        autoSyncMinutes,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCanvasSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanToken = canvasToken.trim();
    const cleanBase = canvasBaseUrl.trim() || DEFAULT_LMS_BASE_URL;
    if (!cleanToken) return;
    if (rememberCanvasToken) {
      onSaveCanvasToken(cleanBase, cleanToken);
    } else {
      onClearCanvasToken();
    }
    await onSyncCanvasToken(cleanBase, cleanToken);
    if (!rememberCanvasToken) {
      setCanvasToken('');
    }
  };

  const handleToggleRememberCanvas = (checked: boolean) => {
    setRememberCanvasToken(checked);
    const cleanToken = canvasToken.trim();
    const cleanBase = canvasBaseUrl.trim() || DEFAULT_LMS_BASE_URL;
    if (checked && cleanToken) {
      onSaveCanvasToken(cleanBase, cleanToken);
    } else if (!checked) {
      onClearCanvasToken();
    }
  };

  const handleForgetCanvas = () => {
    setRememberCanvasToken(false);
    setCanvasToken('');
    onClearCanvasToken();
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const safeDays = Math.min(
        FIELD_LIMITS.autoArchiveMaxDays,
        Math.max(FIELD_LIMITS.autoArchiveMinDays, Math.round(autoArchiveDays || 5)),
      );
      setAutoArchiveDays(safeDays);
      await onUpdateSettings({
        courseFilterEnabled,
        courseFilterText: courseFilterText.trim() || DEFAULT_COURSE_FILTER,
        autoArchiveEnabled,
        autoArchiveDays: safeDays,
        lmsBaseUrl: sanitizeHttpUrl(canvasBaseUrl.trim()) || DEFAULT_LMS_BASE_URL,
        defaultMaterialsFolderLabel: defaultFolderLabel.trim().slice(0, FIELD_LIMITS.folderHintMax),
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleActivateSavedTheme = async (item: SavedCustomTheme) => {
    setActiveCustomThemeId(item.id);
    setActiveCustomId(item.id);
    applyThemeToDocument('custom', baseScheme);
    if (theme !== 'custom') {
      await onChangeTheme('custom');
    }
    onCustomCssChanged(`Тема «${item.name}» включена.`);
  };

  const handleOpenNewThemeEditor = () => {
    setThemesFolderOpen(true);
    setEditingThemeId(null);
    setDraftThemeName('');
    setDraftThemeCss('');
    setThemeEditorOpen(true);
  };

  const handleOpenEditThemeEditor = (item: SavedCustomTheme) => {
    setThemesFolderOpen(true);
    setEditingThemeId(item.id);
    setDraftThemeName(item.name);
    setDraftThemeCss(item.css);
    setThemeEditorOpen(true);
  };

  const handleCssFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 128 * 1024) {
      onCustomCssChanged('Файл темы слишком большой (максимум 128 КБ).');
      return;
    }
    const text = await file.text();
    const cleanName = file.name.replace(/\.css$/i, '').trim() || 'Новая тема';
    const { theme: created, list } = saveNewCustomTheme(cleanName, text);
    setSavedThemes(list);
    setActiveCustomId(created.id);
    setThemesFolderOpen(true);
    setThemeEditorOpen(false);
    setEditingThemeId(null);
    applyThemeToDocument('custom', baseScheme);
    if (theme !== 'custom') {
      await onChangeTheme('custom');
    }
    onCustomCssChanged(`Тема «${created.name}» сохранена в папку и применена.`);
  };

  const handleSaveThemeAsNew = async () => {
    if (!draftThemeCss.trim()) return;
    const name = draftThemeName.trim() || `Моя тема ${savedThemes.length + 1}`;
    const { theme: created, list } = saveNewCustomTheme(name, draftThemeCss);
    setSavedThemes(list);
    setActiveCustomId(created.id);
    setThemesFolderOpen(true);
    setThemeEditorOpen(false);
    setEditingThemeId(null);
    setDraftThemeName('');
    setDraftThemeCss('');
    applyThemeToDocument('custom', baseScheme);
    if (theme !== 'custom') {
      await onChangeTheme('custom');
    }
    onCustomCssChanged(`Тема «${created.name}» добавлена в папку и применена.`);
  };

  const handleUpdateExistingTheme = async () => {
    if (!editingThemeId || !draftThemeCss.trim()) return;
    const name = draftThemeName.trim() || 'Моя тема';
    const { theme: updated, list } = updateSavedCustomTheme(editingThemeId, name, draftThemeCss);
    setSavedThemes(list);
    if (updated) {
      setActiveCustomThemeId(updated.id);
      setActiveCustomId(updated.id);
      applyThemeToDocument('custom', baseScheme);
      if (theme !== 'custom') {
        await onChangeTheme('custom');
      }
      onCustomCssChanged(`Тема «${updated.name}» обновлена.`);
    }
    setThemeEditorOpen(false);
    setEditingThemeId(null);
    setDraftThemeName('');
    setDraftThemeCss('');
  };

  const handleDeleteSavedTheme = async (id: string) => {
    const wasActive = theme === 'custom' && activeCustomId === id;
    const nextList = deleteSavedCustomTheme(id);
    setSavedThemes(nextList);
    setConfirmDeleteThemeId(null);
    if (editingThemeId === id) {
      setThemeEditorOpen(false);
      setEditingThemeId(null);
    }
    const nextActiveId = getActiveCustomThemeId();
    setActiveCustomId(nextActiveId);
    if (wasActive) {
      if (nextList.length > 0 && nextActiveId) {
        applyThemeToDocument('custom', baseScheme);
      } else {
        await onChangeTheme(baseScheme);
      }
    }
    onCustomCssChanged('Тема удалена из папки.');
  };

  const safeLmsLink = sanitizeHttpUrl(profile?.lmsBaseUrl || canvasBaseUrl) || DEFAULT_LMS_BASE_URL;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* 1. Quick Actions (Sync All moved from top bar + LMS shortcut) */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Синхронизация данных</h2>
            <p className="mt-1 text-xs app-text-muted">
              Последнее обновление: {formatRelativeSyncTime(profile?.lastSyncedAt)}
              {savedCanvasCreds?.token ? ' · включает задания из Canvas' : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={safeLmsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border app-border px-3.5 py-2.5 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              <span>lms.tversu.ru</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </a>
            <button
              type="button"
              disabled={syncingAny}
              onClick={() => void onSyncAll()}
              className="inline-flex items-center justify-center gap-2 rounded-xl app-btn-primary disabled:opacity-60 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${syncingAny ? 'animate-spin' : ''}`} />
              <span>{syncingAny ? 'Обновление…' : 'Обновить всё сейчас'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Themes System */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Palette className="w-5 h-5 app-accent-text shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Темы оформления</h2>
            <p className="mt-1 text-xs app-text-muted leading-relaxed">
              Выберите готовую тему или подключите свой CSS-файл. Готовые файлы тем в проекте лежат в папке <span className="font-mono">/public/themes/</span> — туда можно добавлять новые CSS-темы.
            </p>
          </div>
        </div>

        {/* 1. Brightness (independent of festive/custom skin) */}
        <div className="mt-4">
          <p className="text-xs font-medium app-text-muted mb-2">Режим яркости</p>
          <div className="grid grid-cols-3 gap-2">
            {SCHEME_OPTIONS.map((opt) => {
              const active = baseScheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onChangeBaseScheme(opt.id)}
                  className={`rounded-xl border px-3 py-2 text-xs sm:text-sm font-medium transition-all ${
                    active
                      ? 'border-[var(--app-accent)] app-accent-soft app-accent-text'
                      : 'app-border hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Theme skin (combines cleanly with Light / Dark / System!) */}
        <div className="mt-4">
          <p className="text-xs font-medium app-text-muted mb-2">Стиль оформления</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {SKIN_OPTIONS.map((skin) => {
              const active =
                skin.id === 'classic'
                  ? theme === 'system' || theme === 'light' || theme === 'dark'
                  : theme === skin.id;
              const targetTheme: ThemeMode = skin.id === 'classic' ? baseScheme : skin.id;
              return (
                <button
                  key={skin.id}
                  type="button"
                  onClick={() => void onChangeTheme(targetTheme)}
                  className={`text-left rounded-xl border p-3.5 transition-all ${
                    active
                      ? 'border-[var(--app-accent)] app-accent-soft ring-1 ring-[var(--app-accent)]'
                      : 'app-border hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-semibold ${active ? 'app-accent-text' : ''}`}>
                      {skin.label}
                    </span>
                    {active && <Check className="w-4 h-4 app-accent-text shrink-0" />}
                  </div>
                  <p className="mt-1 text-xs app-text-muted leading-snug">{skin.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom CSS Themes Folder */}
        <div className="mt-4 pt-4 border-t app-border space-y-3">
          <input
            ref={cssFileRef}
            type="file"
            accept=".css,text/css"
            className="hidden"
            onChange={(e) => {
              void handleCssFileUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setThemesFolderOpen((v) => !v)}
              className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-85 transition-opacity"
            >
              {themesFolderOpen ? (
                <FolderOpen className="w-4 h-4 app-accent-text shrink-0" />
              ) : (
                <Folder className="w-4 h-4 app-accent-text shrink-0" />
              )}
              <span>Мои темы</span>
              <span className="text-xs font-mono tabular-nums app-text-muted">
                ({savedThemes.length})
              </span>
              <ChevronDown
                className={`w-4 h-4 app-text-muted transition-transform duration-200 ${
                  themesFolderOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => cssFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border app-border px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Загрузить .css</span>
              </button>
              <button
                type="button"
                onClick={handleOpenNewThemeEditor}
                className="inline-flex items-center gap-1.5 rounded-lg app-btn-primary px-2.5 py-1.5 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Новая тема</span>
              </button>
            </div>
          </div>

          {themesFolderOpen && (
            <div className="space-y-3 anim-fade-slide">
              {savedThemes.length === 0 ? (
                <div className="rounded-xl border border-dashed app-border p-4 text-center text-xs app-text-muted">
                  В папке пока нет сохранённых тем. Нажмите «Новая тема» или загрузите .css файл — иконка создастся автоматически из цветов темы.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {savedThemes.map((item) => {
                    const isActive = theme === 'custom' && activeCustomId === item.id;
                    const confirming = confirmDeleteThemeId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3 transition-all flex items-center gap-3 ${
                          isActive
                            ? 'border-[var(--app-accent)] app-accent-soft ring-1 ring-[var(--app-accent)]'
                            : 'app-border hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleActivateSavedTheme(item)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <ThemeAutoIcon palette={item.palette} name={item.name} size="md" />
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-semibold truncate ${isActive ? 'app-accent-text' : ''}`}>
                              {item.name}
                            </p>
                            <p className="text-[11px] app-text-muted truncate flex items-center gap-1.5 mt-0.5">
                              <span
                                className="inline-block w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: item.palette.accent }}
                              />
                              <span>{isActive ? 'Активна' : 'Нажмите, чтобы включить'}</span>
                            </p>
                          </div>
                        </button>

                        {confirming ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleDeleteSavedTheme(item.id)}
                              className="rounded-lg bg-rose-600 text-white px-2 py-1 text-[11px] font-medium"
                            >
                              Да
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteThemeId(null)}
                              className="rounded-lg border app-border px-2 py-1 text-[11px] font-medium"
                            >
                              Нет
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenEditThemeEditor(item)}
                              aria-label={`Изменить тему ${item.name}`}
                              className="p-1.5 rounded-lg app-text-muted hover:text-[var(--app-text)] hover:bg-black/5 dark:hover:bg-white/10"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteThemeId(item.id)}
                              aria-label={`Удалить тему ${item.name}`}
                              className="p-1.5 rounded-lg app-text-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Create / Edit Custom Theme Panel */}
              {themeEditorOpen && (
                <div className="rounded-xl border app-border app-surface-muted p-4 space-y-3 anim-fade-slide">
                  <div className="flex items-center gap-3">
                    <ThemeAutoIcon
                      palette={draftPalette}
                      name={draftThemeName || 'Новая'}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold">
                        {editingThemeId ? 'Редактирование темы' : 'Новая тема в папку'}
                      </p>
                      <input
                        type="text"
                        maxLength={48}
                        value={draftThemeName}
                        onChange={(e) => setDraftThemeName(e.target.value)}
                        placeholder="Название темы (например: Ночной океан)"
                        className="w-full rounded-lg border app-border app-surface px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] app-text-muted">
                      Иконка создаётся автоматически из цветов <span className="font-mono">--app-bg</span> и <span className="font-mono">--app-accent</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftThemeCss(CUSTOM_CSS_TEMPLATE);
                        if (!draftThemeName.trim()) setDraftThemeName('Моя палитра');
                      }}
                      className="rounded-lg border app-border app-surface px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      Вставить шаблон
                    </button>
                  </div>

                  <textarea
                    value={draftThemeCss}
                    onChange={(e) => setDraftThemeCss(e.target.value)}
                    rows={5}
                    spellCheck={false}
                    placeholder={':root {\n  --app-accent: #2b3e98;\n  --app-bg: #f4f6fb;\n}'}
                    className="w-full rounded-xl border app-border app-surface px-3.5 py-2.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] app-text-muted">
                      Внешние @import и url(...) автоматически отключаются.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setThemeEditorOpen(false);
                          setEditingThemeId(null);
                        }}
                        className="rounded-xl border app-border app-surface px-3 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        Отмена
                      </button>
                      {editingThemeId ? (
                        <>
                          <button
                            type="button"
                            disabled={!draftThemeCss.trim()}
                            onClick={() => void handleSaveThemeAsNew()}
                            className="rounded-xl border app-border app-surface disabled:opacity-50 px-3 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            Сохранить как новую
                          </button>
                          <button
                            type="button"
                            disabled={!draftThemeCss.trim()}
                            onClick={() => void handleUpdateExistingTheme()}
                            className="rounded-xl app-btn-primary disabled:opacity-50 px-3.5 py-1.5 text-xs font-medium"
                          >
                            Сохранить изменения
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={!draftThemeCss.trim()}
                          onClick={() => void handleSaveThemeAsNew()}
                          className="rounded-xl app-btn-primary disabled:opacity-50 px-4 py-1.5 text-xs font-medium"
                        >
                          Сохранить в папку
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2b. Pins & Color Labels */}
      <PinsManagerSection
        pins={pins}
        subjects={subjects}
        ignoredTasksCount={ignoredTasksCount}
        onChangePins={onChangePins}
        onResetPins={onResetPins}
        onRestoreIgnoredTasks={onRestoreIgnoredTasks}
      />

      {/* 3. Direct Schedule Sync from tversu.ru/pages/2824 */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Расписание занятий с сайта ТвГУ</h2>
            <p className="mt-1 text-sm app-text-muted">
              Прямая загрузка пар, преподавателей, аудиторий, онлайн-ссылок и экзаменов с официального расписания.
            </p>
          </div>
          <a
            href="https://tversu.ru/pages/2824"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium app-accent-text hover:underline whitespace-nowrap shrink-0"
          >
            <span>tversu.ru/pages/2824</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <CustomSelect
              label="Факультет"
              value={selectedFaculty}
              options={facultyOptions}
              disabled={groupsLoading || facultyOptions.length === 0}
              placeholder={groupsLoading ? 'Загрузка факультетов…' : 'Выберите факультет'}
              searchable
              onChange={handleFacultyChange}
            />
          </div>

          <div className="sm:col-span-6">
            <CustomSelect
              label="Группа"
              value={selectedGroup}
              options={groupOptions}
              disabled={groupsLoading || groupOptions.length === 0}
              placeholder="Выберите группу…"
              searchable
              onChange={setSelectedGroup}
            />
          </div>
        </div>

        {groupsError && <p className="mt-2.5 text-xs text-red-500">{groupsError}</p>}

        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeExams}
              onChange={(e) => setIncludeExams(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 accent-[var(--app-accent)] w-4 h-4"
            />
            <span>Включая консультации и экзамены сессии</span>
          </label>

          <button
            type="button"
            disabled={syncingTversuSchedule || !selectedGroup}
            onClick={() => void onSyncTversuSchedule(selectedGroup, includeExams)}
            className="inline-flex items-center justify-center gap-2 rounded-xl app-btn-primary disabled:opacity-60 px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${syncingTversuSchedule ? 'animate-spin' : ''}`} />
            {syncingTversuSchedule ? 'Загрузка…' : 'Загрузить расписание'}
          </button>
        </div>

        <div className="mt-4 pt-3 border-t app-border flex flex-wrap items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => setShowFallbackIcs((v) => !v)}
            className="app-text-muted hover:underline"
          >
            {showFallbackIcs ? 'Скрыть импорт стороннего .ics' : 'Или подключить свой календарь .ics'}
          </button>
          <button
            type="button"
            onClick={onUploadScheduleFile}
            className="inline-flex items-center gap-1.5 app-accent-text hover:underline"
          >
            <Upload className="w-3.5 h-3.5" />
            Загрузить файл .ics
          </button>
        </div>

        {showFallbackIcs && (
          <div className="mt-3 flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={scheduleUrl}
              maxLength={FIELD_LIMITS.urlMax}
              onChange={(e) => setScheduleUrl(e.target.value)}
              placeholder="https://.../schedule.ics"
              className="flex-1 rounded-xl border app-border app-surface-muted px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
            <button
              type="button"
              disabled={syncingScheduleIcs}
              onClick={() => void onSaveAndSyncScheduleIcs(scheduleUrl.trim())}
              className="inline-flex items-center justify-center gap-2 rounded-xl border app-border hover:bg-black/5 dark:hover:bg-white/10 px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              {syncingScheduleIcs ? 'Загрузка…' : 'Синхронизировать .ics'}
            </button>
          </div>
        )}
      </section>

      {/* 4. Canvas LMS TverSU */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Задания и программа курсов из ЛМС ТвГУ</h2>
            <p className="mt-1 text-sm app-text-muted">
              Загружает актуальные дисциплины, их программу обучения и полный список заданий из Canvas LMS.
            </p>
          </div>
          <span className="text-xs app-text-muted whitespace-nowrap shrink-0">
            {formatRelativeSyncTime(profile?.lastSyncedAt)}
          </span>
        </div>

        {/* Method 1: Canvas Access Token */}
        <div className="mt-5 pb-5 border-b app-border">
          <h3 className="text-sm font-semibold">
            Способ 1 — Прямая загрузка всех курсов и заданий по маркеру доступа
          </h3>
          <ol className="mt-2 text-xs app-text-muted space-y-1 list-decimal list-inside leading-relaxed">
            <li>Откройте <span className="font-mono">lms.tversu.ru</span> → «Аккаунт» → «Настройки».</li>
            <li>В блоке «Одобренные интеграции» нажмите «+ Новый маркер доступа».</li>
            <li>Вставьте маркер ниже — он не сохраняется на сервере и в облаке.</li>
          </ol>

          <form onSubmit={handleCanvasSubmit} className="mt-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="url"
                value={canvasBaseUrl}
                onChange={(e) => {
                  const next = e.target.value;
                  setCanvasBaseUrl(next);
                  if (rememberCanvasToken && canvasToken.trim()) {
                    onSaveCanvasToken(next, canvasToken.trim());
                  }
                }}
                placeholder="https://lms.tversu.ru"
                className="sm:col-span-4 rounded-xl border app-border app-surface-muted px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
              <input
                type="password"
                value={canvasToken}
                onChange={(e) => {
                  const next = e.target.value;
                  setCanvasToken(next);
                  if (rememberCanvasToken) {
                    if (next.trim()) {
                      onSaveCanvasToken(canvasBaseUrl.trim() || DEFAULT_LMS_BASE_URL, next.trim());
                    } else {
                      onClearCanvasToken();
                    }
                  }
                }}
                placeholder="Маркер доступа Canvas LMS"
                autoComplete="off"
                className="sm:col-span-5 rounded-xl border app-border app-surface-muted px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
              <button
                type="submit"
                disabled={syncingCanvas || !canvasToken.trim()}
                className="sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-xl app-btn-primary disabled:opacity-50 px-4 py-2.5 text-sm font-medium whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${syncingCanvas ? 'animate-spin' : ''}`} />
                {syncingCanvas ? 'Загрузка…' : 'Загрузить'}
              </button>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-2">
              <label className="flex items-start gap-2.5 text-xs app-text-muted cursor-pointer select-none max-w-xl leading-relaxed">
                <input
                  type="checkbox"
                  checked={rememberCanvasToken}
                  onChange={(e) => handleToggleRememberCanvas(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-600 accent-[var(--app-accent)] w-4 h-4 shrink-0"
                />
                <span>
                  <strong className="font-medium text-[var(--app-text)]">Запомнить маркер на этом устройстве.</strong>{' '}
                  Хранится только локально в этом браузере/приложении (не в облаке). Когда включено, кнопка «Обновить всё сейчас» сверху также обновляет задания, тесты и статусы сдачи из Canvas.
                </span>
              </label>

              {savedCanvasCreds?.token && (
                <button
                  type="button"
                  onClick={handleForgetCanvas}
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Забыть маркер
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Method 2: Calendar Feed (.ics) */}
        <div className="mt-5">
          <h3 className="text-sm font-semibold">
            Способ 2 — Автосинхронизация через веб-канал календаря (.ics)
          </h3>
          <p className="mt-1.5 text-xs app-text-muted leading-relaxed">
            В разделе «Календарь» на <span className="font-mono">lms.tversu.ru</span> скопируйте ссылку «Веб-канал календаря» — задания будут обновляться автоматически без маркера.
          </p>

          <div className="mt-3 flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={lmsUrl}
              maxLength={FIELD_LIMITS.urlMax}
              onChange={(e) => setLmsUrl(e.target.value)}
              placeholder="https://lms.tversu.ru/feeds/calendars/user_....ics"
              className="flex-1 rounded-xl border app-border app-surface-muted px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
            <button
              type="button"
              disabled={syncingLms}
              onClick={() => void onSaveAndSyncLms(lmsUrl.trim())}
              className="inline-flex items-center justify-center gap-2 rounded-xl border app-border hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-60 px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${syncingLms ? 'animate-spin' : ''}`} />
              {syncingLms ? 'Загрузка…' : 'Синхронизировать'}
            </button>
          </div>

          <div className="mt-3">
            <button
              type="button"
              onClick={onUploadLmsFile}
              className="inline-flex items-center gap-1.5 text-xs font-medium app-accent-text hover:underline"
            >
              <Upload className="w-3.5 h-3.5" />
              Или загрузить скачанный файл .ics
            </button>
          </div>
        </div>
      </section>

      {/* 5. Course Filter, Archive & Default Materials Folder */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <FolderOpen className="w-5 h-5 app-accent-text shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold">Фильтр дисциплин, архив и материалы</h2>
            <p className="mt-1 text-xs app-text-muted">
              Настройте отбор актуальных курсов по приписке, автоархивацию сданных заданий и подпись вашей папки с конспектами.
            </p>
          </div>
        </div>

        <form onSubmit={handleSavePrefs} className="mt-5 space-y-4">
          <div className="space-y-2.5">
            <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer select-none">
              <input
                type="checkbox"
                checked={courseFilterEnabled}
                onChange={(e) => setCourseFilterEnabled(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 accent-[var(--app-accent)] w-4 h-4"
              />
              <span>Фильтровать только актуальные дисциплины по приписке</span>
            </label>
            <input
              type="text"
              value={courseFilterText}
              disabled={!courseFilterEnabled}
              maxLength={FIELD_LIMITS.courseFilterMax}
              onChange={(e) => setCourseFilterText(e.target.value)}
              placeholder="40.03.01 юриспруденция, 2025 г.н."
              className="w-full rounded-xl border app-border app-surface-muted disabled:opacity-50 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
            <p className="text-[11px] app-text-muted leading-relaxed">
              Поиск идёт по названию курса, коду и учебному году/потоку (например, <span className="font-mono">2025 г.н.</span>). Можно перечислить несколько условий через запятую — подойдёт любое совпадение.
            </p>
          </div>

          <div className="pt-3 border-t app-border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-8">
              <label className="inline-flex items-center gap-2.5 text-sm cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoArchiveEnabled}
                  onChange={(e) => setAutoArchiveEnabled(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 accent-[var(--app-accent)] w-4 h-4"
                />
                <span>Отправлять сданные задания в архив вместо удаления</span>
              </label>
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="archive-days" className="block text-xs font-medium app-text-muted mb-1">
                Через сколько дней
              </label>
              <input
                id="archive-days"
                type="number"
                min={FIELD_LIMITS.autoArchiveMinDays}
                max={FIELD_LIMITS.autoArchiveMaxDays}
                disabled={!autoArchiveEnabled}
                value={autoArchiveDays}
                onChange={(e) => setAutoArchiveDays(Number(e.target.value))}
                className="w-full rounded-xl border app-border app-surface-muted disabled:opacity-50 px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
              />
            </div>
          </div>

          <div className="pt-3 border-t app-border">
            <label htmlFor="materials-folder-label" className="block text-xs font-medium app-text-muted mb-1.5">
              Папка материалов по умолчанию (подсказка для карточек пар)
            </label>
            <input
              id="materials-folder-label"
              type="text"
              maxLength={FIELD_LIMITS.folderHintMax}
              value={defaultFolderLabel}
              onChange={(e) => setDefaultFolderLabel(e.target.value)}
              placeholder="Например: Внутреннее хранилище — Материалы ТвГУ"
              className="w-full rounded-xl border app-border app-surface-muted px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
            <p className="mt-1.5 text-[11px] app-text-muted">
              На телефоне браузер не может открыть системную папку напрямую, поэтому файлы можно прикреплять прямо в карточку пары (они сохраняются офлайн) или указывать ссылку на облако.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPrefs}
              className="rounded-xl app-btn-primary disabled:opacity-60 px-4 py-2 text-sm font-medium"
            >
              {savingPrefs ? 'Сохранение…' : 'Сохранить параметры'}
            </button>
          </div>
        </form>
      </section>

      {/* 6. Widget & Phone Install */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Smartphone className="w-5 h-5 app-accent-text shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold">Виджет и установка на телефон</h2>
            <p className="mt-1 text-xs app-text-muted leading-relaxed">
              После установки на рабочий стол телефона удерживайте иконку «ТвГУ Пульс», чтобы быстро открыть Расписание, Задания или Уведомления. Нативные системные виджеты браузерные PWA создавать пока не умеют, но внутри приложения доступно компактное мини-окно с таймером пары и ближайшими дедлайнами.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenCompactDock}
                className="inline-flex items-center gap-2 rounded-xl border app-border hover:bg-black/5 dark:hover:bg-white/10 px-3.5 py-2 text-sm font-medium"
              >
                <PictureInPicture2 className="w-4 h-4 app-accent-text" />
                <span>Открыть мини-виджет</span>
              </button>
              <PWAInstallButton compact />
            </div>
          </div>
        </div>
      </section>

      {/* 7. Account */}
      <section className="app-surface border rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-semibold">Аккаунт</h2>
        <p className="mt-1 text-xs app-text-muted">Вход выполнен как {userEmail}</p>

        <form onSubmit={handleProfileSubmit} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium app-text-muted mb-1.5">
              Имя
            </label>
            <input
              id="prof-name"
              type="text"
              maxLength={FIELD_LIMITS.displayNameMax}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border app-border app-surface-muted px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
          </div>
          <div>
            <label htmlFor="prof-group" className="block text-xs font-medium app-text-muted mb-1.5">
              Учебная группа
            </label>
            <input
              id="prof-group"
              type="text"
              maxLength={FIELD_LIMITS.groupNameMax}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Например: ЮР-23"
              className="w-full rounded-xl border app-border app-surface-muted px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]"
            />
          </div>
          <div>
            <CustomSelect
              label="Автосинхронизация"
              value={String(autoSyncMinutes)}
              options={SYNC_INTERVAL_OPTIONS}
              onChange={(v) => setAutoSyncMinutes(Number(v))}
            />
          </div>
          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-2 border-t app-border">
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl app-btn-primary disabled:opacity-60 px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              {savingProfile ? 'Сохранение…' : 'Сохранить профиль'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 rounded-xl border app-border hover:bg-black/5 dark:hover:bg-white/10 px-3.5 py-2 text-sm font-medium whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Выйти
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
