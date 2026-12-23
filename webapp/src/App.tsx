import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Timestamp, collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Bell,
  CalendarDays,
  CheckSquare,
  ExternalLink,
  PictureInPicture2,
  Settings,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { CompactDock } from './components/CompactDock';
import { EventModal } from './components/EventModal';
import { ExitConfirmModal } from './components/ExitConfirmModal';
import { BottomSnowCap, HeaderGarland, LogoPineSprig } from './components/FestiveDecor';
import { NotificationsView } from './components/NotificationsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ScheduleView } from './components/ScheduleView';
import { SnowOverlay } from './components/SnowOverlay';
import { SplashScreen, markSplashShownForSlot, shouldShowSplashForSlot } from './components/SplashScreen';
import { SyncSettingsView } from './components/SyncSettingsView';
import { TaskModal } from './components/TaskModal';
import { TasksView } from './components/TasksView';
import { TverSULogo } from './components/TverSULogo';
import { useDeadlineNotifier, type InAppBanner } from './hooks/useDeadlineNotifier';
import { listAttachmentCountsByEvent } from './lib/attachmentsDb';
import { formatRelativeSyncTime, getDeadlineUrgency } from './lib/dateUtils';
import {
  clearSavedCanvasToken,
  loadSavedCanvasToken,
  saveCanvasTokenLocal,
  type SavedCanvasCreds,
} from './lib/canvasTokenStore';
import {
  addIgnoredTaskUid,
  clearIgnoredTaskUids,
  loadIgnoredTaskUids,
} from './lib/ignoredTasksStore';
import {
  DEFAULT_PINS,
  loadPins,
  resetPins as resetStoredPins,
  savePins,
  type PinConfig,
} from './lib/pinsStore';
import { OperationType, auth, db, handleFirestoreError, signOutAccount } from './lib/firebase';
import {
  archiveTasksBatch,
  ensureUserProfile,
  markUserSyncedNow,
  removeCalendarEvent,
  removeTask,
  saveCalendarEvent,
  saveTask,
  setTaskArchived,
  toggleTaskStatus,
  updateEventMaterials,
  updateUserSettings,
  upsertSyncedCourses,
  upsertSyncedEvents,
  upsertSyncedTasks,
  type UserSettingsPatch,
} from './lib/firestoreSync';
import { parseIcsAsEvents, parseIcsAsTasks, sanitizeHttpUrl } from './lib/icsParser';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './lib/offlineCache';
import {
  applyThemeToDocument,
  getStoredBaseScheme,
  getStoredThemeMode,
  saveBaseScheme,
  type BaseScheme,
} from './lib/themeEngine';
import {
  DEFAULT_COURSE_FILTER,
  DEFAULT_LMS_BASE_URL,
  type CalendarEvent,
  type CourseItem,
  type ParsedCourseInput,
  type ParsedEventInput,
  type ParsedTaskInput,
  type TaskItem,
  type TaskStatus,
  type ThemeMode,
  type UserProfile,
} from './lib/types';

type TabId = 'schedule' | 'tasks' | 'notifications' | 'sync';

const TAB_ORDER: TabId[] = ['schedule', 'tasks', 'notifications', 'sync'];

function getInitialTabFromUrl(): TabId {
  if (typeof window === 'undefined') return 'schedule';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'schedule' || param === 'tasks' || param === 'notifications' || param === 'sync') {
    return param;
  }
  return 'schedule';
}

function isInteractiveSwipeIgnoreTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('input, textarea, select, [role="slider"], [data-no-swipe="true"]')) {
    return true;
  }
  let el: HTMLElement | null = target;
  while (el && el.tagName !== 'MAIN') {
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 6
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [attachmentCounts, setAttachmentCounts] = useState<Record<string, number>>({});
  const [dataLoading, setDataLoading] = useState(true);

  const [tab, setTab] = useState<TabId>(getInitialTabFromUrl);
  const [tabDir, setTabDir] = useState<'next' | 'prev' | 'none'>('none');
  const [theme, setTheme] = useState<ThemeMode>(getStoredThemeMode);
  const [baseScheme, setBaseScheme] = useState<BaseScheme>(getStoredBaseScheme);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [inAppBanner, setInAppBanner] = useState<InAppBanner | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const [compactOpen, setCompactOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(false);
  const splashShownForUidRef = useRef<string | null>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventDefaultDate, setEventDefaultDate] = useState<Date | undefined>(undefined);

  const [syncingLms, setSyncingLms] = useState(false);
  const [syncingSchedule, setSyncingSchedule] = useState(false);
  const [syncingCanvas, setSyncingCanvas] = useState(false);
  const [syncingTversu, setSyncingTversu] = useState(false);
  const [savedCanvasCreds, setSavedCanvasCreds] = useState<SavedCanvasCreds | null>(null);
  const [pins, setPins] = useState<PinConfig[]>(DEFAULT_PINS);
  const [ignoredTaskUids, setIgnoredTaskUids] = useState<string[]>([]);

  const lmsFileRef = useRef<HTMLInputElement>(null);
  const scheduleFileRef = useRef<HTMLInputElement>(null);
  const tasksRef = useRef<TaskItem[]>([]);
  const eventsRef = useRef<CalendarEvent[]>([]);
  const coursesRef = useRef<CourseItem[]>([]);
  tasksRef.current = tasks;
  eventsRef.current = events;
  coursesRef.current = courses;

  // Refs for History API back interception
  const tabRef = useRef<TabId>(tab);
  const overlayRef = useRef({ taskModalOpen, eventModalOpen, compactOpen, exitConfirmOpen });
  const bypassPopRef = useRef(false);
  tabRef.current = tab;
  overlayRef.current = { taskModalOpen, eventModalOpen, compactOpen, exitConfirmOpen };

  // Swipe gesture state
  const swipeStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const switchTab = useCallback((next: TabId) => {
    setTab((prev) => {
      if (prev === next) return prev;
      const prevIdx = TAB_ORDER.indexOf(prev);
      const nextIdx = TAB_ORDER.indexOf(next);
      setTabDir(nextIdx >= prevIdx ? 'next' : 'prev');
      return next;
    });
  }, []);

  // Apply theme CSS variables, optional theme stylesheet & system listener
  useEffect(() => {
    applyThemeToDocument(theme, baseScheme);
    const needsSystemListener =
      theme === 'system' || ((theme === 'new_year' || theme === 'custom') && baseScheme === 'system');
    if (!needsSystemListener) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeToDocument(theme, baseScheme);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme, baseScheme]);

  // Update clock every 30s so live class timer progress bar stays smooth
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Load IndexedDB attachment counts for badges
  const refreshAttachmentCounts = useCallback(async () => {
    const counts = await listAttachmentCountsByEvent();
    setAttachmentCounts(counts);
  }, []);

  useEffect(() => {
    void refreshAttachmentCounts();
  }, [refreshAttachmentCounts]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setTasks([]);
        setEvents([]);
        setCourses([]);
        setDataLoading(false);
        setShowSplash(false);
        splashShownForUidRef.current = null;
      } else if (splashShownForUidRef.current !== nextUser.uid) {
        splashShownForUidRef.current = nextUser.uid;
        if (shouldShowSplashForSlot(nextUser.uid)) {
          markSplashShownForSlot(nextUser.uid);
          setShowSplash(true);
        }
      }
    });
    return unsubscribe;
  }, []);

  // Bootstrap offline cache + Firestore streams
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid || !user) {
      setSavedCanvasCreds(null);
      setPins(DEFAULT_PINS);
      setIgnoredTaskUids([]);
      return;
    }
    setSavedCanvasCreds(loadSavedCanvasToken(uid));
    setPins(loadPins(uid));
    setIgnoredTaskUids(loadIgnoredTaskUids(uid));
    let active = true;

    const cached = loadOfflineSnapshot(uid);
    if (cached) {
      const zeroTs = Timestamp.fromMillis(cached.savedAt);
      setTasks(cached.tasks.map((t) => ({ ...t, createdAt: zeroTs, updatedAt: zeroTs })));
      setEvents(cached.events.map((e) => ({ ...e, createdAt: zeroTs, updatedAt: zeroTs })));
      setCourses(cached.courses.map((c) => ({ ...c, createdAt: zeroTs, updatedAt: zeroTs })));
      setDataLoading(false);
    } else {
      setDataLoading(true);
    }

    void ensureUserProfile(user, getStoredThemeMode())
      .then((initialProfile) => {
        if (!active) return;
        setProfile(initialProfile);
        if (initialProfile.theme) {
          setTheme(initialProfile.theme);
        }
      })
      .catch(() => {
        // Handled by handleFirestoreError
      });

    const profileUnsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const next = snap.data() as UserProfile;
          setProfile(next);
          if (next.theme) {
            setTheme(next.theme);
          }
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`),
    );

    const tasksQuery = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid),
      limit(180),
    );
    const tasksUnsub = onSnapshot(
      tasksQuery,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as TaskItem);
        setTasks(items);
        setDataLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/tasks`),
    );

    const eventsQuery = query(
      collection(db, 'users', uid, 'events'),
      where('ownerId', '==', uid),
      limit(240),
    );
    const eventsUnsub = onSnapshot(
      eventsQuery,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as CalendarEvent);
        setEvents(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/events`),
    );

    const coursesQuery = query(
      collection(db, 'users', uid, 'courses'),
      where('ownerId', '==', uid),
      limit(80),
    );
    const coursesUnsub = onSnapshot(
      coursesQuery,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as CourseItem);
        setCourses(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/courses`),
    );

    return () => {
      active = false;
      profileUnsub();
      tasksUnsub();
      eventsUnsub();
      coursesUnsub();
    };
  }, [authReady, uid, user]);

  // Persist lightweight offline snapshot in localStorage whenever data updates
  useEffect(() => {
    if (!uid || (tasks.length === 0 && events.length === 0 && courses.length === 0)) return;
    const t = window.setTimeout(() => {
      saveOfflineSnapshot(uid, tasks, events, courses);
    }, 600);
    return () => window.clearTimeout(t);
  }, [uid, tasks, events, courses]);

  // Auto-archive completed tasks after N days (default 5)
  const autoArchiveRanRef = useRef<string>('');
  useEffect(() => {
    if (!uid || !profile) return;
    if (profile.autoArchiveEnabled === false) return;
    const days = Math.max(1, profile.autoArchiveDays ?? 5);
    const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
    const toArchive = tasks.filter((t) => {
      if (t.status !== 'done' || t.archived) return false;
      const doneMs = t.completedAt ? new Date(t.completedAt).getTime() : NaN;
      return Number.isFinite(doneMs) && doneMs <= cutoffMs;
    });
    if (toArchive.length === 0) return;
    const signature = toArchive.map((t) => t.id).sort().join(',');
    if (autoArchiveRanRef.current === signature) return;
    autoArchiveRanRef.current = signature;
    void archiveTasksBatch(uid, toArchive.map((t) => t.id)).then(() => {
      showToast(`В архив перенесено сданных заданий: ${toArchive.length}.`);
    });
  }, [uid, profile, tasks, nowMs, showToast]);

  // History API Back button interception: close overlay -> return home (schedule) -> confirm exit
  useEffect(() => {
    if (!user) return;
    window.history.pushState({ tversuPulseGuard: true }, '');
    const onPopState = () => {
      if (bypassPopRef.current) return;
      const ov = overlayRef.current;
      if (ov.exitConfirmOpen) {
        setExitConfirmOpen(false);
        window.history.pushState({ tversuPulseGuard: true }, '');
        return;
      }
      if (ov.taskModalOpen) {
        setTaskModalOpen(false);
        window.history.pushState({ tversuPulseGuard: true }, '');
        return;
      }
      if (ov.eventModalOpen) {
        setEventModalOpen(false);
        window.history.pushState({ tversuPulseGuard: true }, '');
        return;
      }
      if (ov.compactOpen) {
        setCompactOpen(false);
        window.history.pushState({ tversuPulseGuard: true }, '');
        return;
      }
      if (tabRef.current !== 'schedule') {
        switchTab('schedule');
        window.history.pushState({ tversuPulseGuard: true }, '');
        return;
      }
      setExitConfirmOpen(true);
      window.history.pushState({ tversuPulseGuard: true }, '');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user, switchTab]);

  const handleConfirmExit = () => {
    setExitConfirmOpen(false);
    bypassPopRef.current = true;
    window.history.back();
    window.setTimeout(() => {
      window.close();
      bypassPopRef.current = false;
    }, 150);
  };

  const showInAppBanner = useCallback((banner: InAppBanner) => {
    setInAppBanner(banner);
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setInAppBanner(null);
      bannerTimerRef.current = null;
    }, 6500);
  }, []);

  const dismissInAppBanner = useCallback(() => {
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setInAppBanner(null);
  }, []);

  const {
    permission,
    pushState,
    periodicSyncStatus,
    scheduledCount,
    requestPermission,
    sendTestNotification,
  } = useDeadlineNotifier(
    uid,
    profile,
    tasks,
    events,
    nowMs,
    showToast,
    showInAppBanner,
  );

  // Sync handlers
  const syncLmsByUrl = useCallback(
    async (rawUrl: string, silent = false) => {
      if (!uid) return;
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        if (!silent) showToast('Укажите ссылку на календарь экспорта ЛМС ТвГУ.');
        return;
      }
      setSyncingLms(true);
      try {
        if (!silent) {
          await updateUserSettings(uid, { lmsCalendarUrl: trimmed });
        }
        const res = await fetch('/api/sync-ics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed, kind: 'lms' }),
        });
        const data = (await res.json()) as { tasks?: ParsedTaskInput[]; error?: string };
        if (!res.ok) {
          if (!silent) showToast(data.error || 'Не удалось загрузить календарь ЛМС ТвГУ.');
          return;
        }
        const ignoredSet = new Set(loadIgnoredTaskUids(uid));
        const visibleTasks = (data.tasks ?? []).filter(
          (t) => !t.externalUid || !ignoredSet.has(t.externalUid),
        );
        const { added, updated } = await upsertSyncedTasks(uid, visibleTasks, tasksRef.current);
        await markUserSyncedNow(uid);
        if (!silent || added > 0 || updated > 0) {
          showToast(`ЛМС ТвГУ обновлена: +${added} новых, ${updated} изменено.`);
        }
      } catch {
        if (!silent) showToast('Ошибка сети при синхронизации с ЛМС ТвГУ.');
      } finally {
        setSyncingLms(false);
      }
    },
    [uid, showToast],
  );

  const syncScheduleByUrl = useCallback(
    async (rawUrl: string, silent = false) => {
      if (!uid) return;
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        if (!silent) showToast('Укажите ссылку на календарь расписания университета.');
        return;
      }
      setSyncingSchedule(true);
      try {
        if (!silent) {
          await updateUserSettings(uid, { scheduleCalendarUrl: trimmed });
        }
        const res = await fetch('/api/sync-ics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed, kind: 'schedule' }),
        });
        const data = (await res.json()) as { events?: ParsedEventInput[]; error?: string };
        if (!res.ok) {
          if (!silent) showToast(data.error || 'Не удалось загрузить расписание.');
          return;
        }
        const { added, updated } = await upsertSyncedEvents(uid, data.events ?? [], eventsRef.current);
        await markUserSyncedNow(uid);
        if (!silent || added > 0 || updated > 0) {
          showToast(`Расписание обновлено: +${added} новых, ${updated} изменено.`);
        }
      } catch {
        if (!silent) showToast('Ошибка сети при загрузке расписания.');
      } finally {
        setSyncingSchedule(false);
      }
    },
    [uid, showToast],
  );

  const syncTversuSchedule = useCallback(
    async (groupName: string, includeExams = true, silent = false) => {
      if (!uid) return;
      const trimmed = groupName.trim();
      if (!trimmed) {
        if (!silent) showToast('Выберите учебную группу ТвГУ.');
        return;
      }
      setSyncingTversu(true);
      try {
        if (!silent) {
          await updateUserSettings(uid, { groupName: trimmed });
        }
        const res = await fetch('/api/tversu/timetable', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ groupName: trimmed, includeExams }),
        });
        const data = (await res.json()) as { events?: ParsedEventInput[]; message?: string; error?: string };
        if (!res.ok) {
          if (!silent) showToast(data.error || 'Не удалось загрузить расписание с сайта ТвГУ.');
          return;
        }
        const parsedEvents = data.events ?? [];
        const { added, updated } = await upsertSyncedEvents(uid, parsedEvents, eventsRef.current);
        await markUserSyncedNow(uid);
        if (!silent || added > 0 || updated > 0) {
          if (parsedEvents.length === 0 && data.message) {
            showToast(data.message);
          } else {
            showToast(`Расписание ${trimmed}: +${added} новых, ${updated} обновлено.`);
          }
        }
      } catch {
        if (!silent) showToast('Ошибка сети при загрузке расписания ТвГУ.');
      } finally {
        setSyncingTversu(false);
      }
    },
    [uid, showToast],
  );

  const handleSyncCanvasToken = useCallback(
    async (baseUrl: string, token: string) => {
      if (!uid) return;
      setSyncingCanvas(true);
      try {
        const courseFilterEnabled = profile?.courseFilterEnabled ?? true;
        const courseFilterText = profile?.courseFilterText ?? DEFAULT_COURSE_FILTER;
        const res = await fetch('/api/canvas-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ baseUrl, token, courseFilterEnabled, courseFilterText }),
        });
        const data = (await res.json()) as {
          tasks?: ParsedTaskInput[];
          courses?: ParsedCourseInput[];
          coursesCount?: number;
          totalCoursesCount?: number;
          error?: string;
        };
        if (!res.ok) {
          showToast(data.error || 'Не удалось получить данные из ЛМС ТвГУ (Canvas).');
          return;
        }
        const ignoredSet = new Set(loadIgnoredTaskUids(uid));
        const visibleTasks = (data.tasks ?? []).filter(
          (t) => !t.externalUid || !ignoredSet.has(t.externalUid),
        );
        const { added, updated } = await upsertSyncedTasks(uid, visibleTasks, tasksRef.current);
        if (Array.isArray(data.courses) && data.courses.length > 0) {
          await upsertSyncedCourses(uid, data.courses, coursesRef.current);
        }
        await markUserSyncedNow(uid);
        const coursesNote = data.coursesCount
          ? ` (${data.coursesCount}${data.totalCoursesCount && data.totalCoursesCount > data.coursesCount ? ` из ${data.totalCoursesCount}` : ''} курсов)`
          : '';
        showToast(`ЛМС ТвГУ: +${added} новых заданий, ${updated} обновлено${coursesNote}.`);
      } catch {
        showToast('Ошибка при подключении к lms.tversu.ru.');
      } finally {
        setSyncingCanvas(false);
      }
    },
    [uid, profile?.courseFilterEnabled, profile?.courseFilterText, showToast],
  );

  const handleSaveCanvasToken = useCallback(
    (baseUrl: string, token: string) => {
      if (!uid || !token.trim()) return;
      const cleanBase = baseUrl.trim() || DEFAULT_LMS_BASE_URL;
      const cleanToken = token.trim();
      saveCanvasTokenLocal(uid, cleanBase, cleanToken);
      setSavedCanvasCreds({ baseUrl: cleanBase, token: cleanToken });
    },
    [uid],
  );

  const handleClearCanvasToken = useCallback(() => {
    if (!uid) return;
    clearSavedCanvasToken(uid);
    setSavedCanvasCreds(null);
  }, [uid]);

  const handleSignOut = useCallback(async () => {
    if (uid) {
      clearSavedCanvasToken(uid);
      setSavedCanvasCreds(null);
    }
    await signOutAccount();
  }, [uid]);

  const handleSyncAll = useCallback(async () => {
    const hasCanvas = Boolean(savedCanvasCreds?.token);
    if (!profile?.lmsCalendarUrl && !profile?.scheduleCalendarUrl && !profile?.groupName && !hasCanvas) {
      switchTab('sync');
      showToast('Выберите группу ТвГУ или подключите ЛМС ТвГУ в Настройках.');
      return;
    }
    const jobs: Promise<void>[] = [];
    if (profile?.groupName) jobs.push(syncTversuSchedule(profile.groupName, true));
    if (savedCanvasCreds?.token) {
      jobs.push(handleSyncCanvasToken(savedCanvasCreds.baseUrl, savedCanvasCreds.token));
    }
    if (profile?.lmsCalendarUrl) jobs.push(syncLmsByUrl(profile.lmsCalendarUrl));
    if (profile?.scheduleCalendarUrl) jobs.push(syncScheduleByUrl(profile.scheduleCalendarUrl));
    await Promise.all(jobs);
  }, [
    profile?.groupName,
    profile?.lmsCalendarUrl,
    profile?.scheduleCalendarUrl,
    savedCanvasCreds,
    handleSyncCanvasToken,
    syncTversuSchedule,
    syncLmsByUrl,
    syncScheduleByUrl,
    switchTab,
    showToast,
  ]);

  // Periodic background sync when visible & online
  useEffect(() => {
    if (!uid || !profile) return;
    if (!profile.lmsCalendarUrl && !profile.scheduleCalendarUrl && !profile.groupName) return;
    const intervalMs = Math.max(5, profile.autoSyncMinutes || 15) * 60_000;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (profile.groupName) void syncTversuSchedule(profile.groupName, true, true);
      if (profile.lmsCalendarUrl) void syncLmsByUrl(profile.lmsCalendarUrl, true);
      if (profile.scheduleCalendarUrl) void syncScheduleByUrl(profile.scheduleCalendarUrl, true);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [
    uid,
    profile?.groupName,
    profile?.lmsCalendarUrl,
    profile?.scheduleCalendarUrl,
    profile?.autoSyncMinutes,
    syncTversuSchedule,
    syncLmsByUrl,
    syncScheduleByUrl,
  ]);

  const handleLocalFileImport = async (file: File | undefined, kind: 'lms' | 'schedule') => {
    if (!file || !uid) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Файл слишком большой (максимум 2 МБ).');
      return;
    }
    try {
      const text = await file.text();
      if (!text.includes('BEGIN:VEVENT')) {
        showToast('В файле не найдены события календаря (.ics).');
        return;
      }
      if (kind === 'lms') {
        const parsed = parseIcsAsTasks(text, profile?.lmsBaseUrl || DEFAULT_LMS_BASE_URL);
        const ignoredSet = new Set(loadIgnoredTaskUids(uid));
        const visibleTasks = parsed.filter(
          (t) => !t.externalUid || !ignoredSet.has(t.externalUid),
        );
        const { added, updated } = await upsertSyncedTasks(uid, visibleTasks, tasksRef.current);
        await markUserSyncedNow(uid);
        showToast(`Импорт .ics (ЛМС): +${added} новых, ${updated} обновлено.`);
      } else {
        const parsed = parseIcsAsEvents(text, 'schedule_ics');
        const { added, updated } = await upsertSyncedEvents(uid, parsed, eventsRef.current);
        await markUserSyncedNow(uid);
        showToast(`Импорт .ics (расписание): +${added} новых, ${updated} изменено.`);
      }
    } catch {
      showToast('Не удалось прочитать файл .ics.');
    }
  };

  const handleChangeTheme = useCallback(
    async (next: ThemeMode) => {
      setTheme(next);
      if (next === 'light' || next === 'dark' || next === 'system') {
        setBaseScheme(next);
        saveBaseScheme(next);
      }
      if (uid) {
        try {
          await updateUserSettings(uid, { theme: next });
        } catch {
          // Keep local preference if offline
        }
      }
    },
    [uid],
  );

  const handleChangeBaseScheme = useCallback(
    async (nextScheme: BaseScheme) => {
      setBaseScheme(nextScheme);
      saveBaseScheme(nextScheme);
      // If using classic skin, also keep Firestore theme synced
      if (theme === 'system' || theme === 'light' || theme === 'dark') {
        setTheme(nextScheme);
        if (uid) {
          try {
            await updateUserSettings(uid, { theme: nextScheme });
          } catch {
            // Keep local preference if offline
          }
        }
      }
    },
    [theme, uid],
  );

  const handleChangePins = useCallback(
    (next: PinConfig[]) => {
      setPins(next);
      if (uid) savePins(uid, next);
    },
    [uid],
  );

  const handleResetPins = useCallback(() => {
    const next = uid ? resetStoredPins(uid) : DEFAULT_PINS;
    setPins(next);
    showToast('Стандартные пины восстановлены.');
  }, [uid, showToast]);

  const handleRestoreIgnoredTasks = useCallback(() => {
    if (!uid) return;
    clearIgnoredTaskUids(uid);
    setIgnoredTaskUids([]);
    showToast('Скрытые задания снова появятся при следующей синхронизации.');
  }, [uid, showToast]);

  const handleDeleteTask = useCallback(
    async (task: TaskItem) => {
      if (!uid) return;
      if (task.externalUid) {
        const nextIgnored = addIgnoredTaskUid(uid, task.externalUid);
        setIgnoredTaskUids(nextIgnored);
      }
      await removeTask(uid, task.id);
      showToast(task.externalUid ? 'Задание удалено и скрыто из будущих загрузок.' : 'Задание удалено.');
    },
    [uid, showToast],
  );

  const allSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.subject?.trim()) set.add(ev.subject.trim());
    }
    for (const t of tasks) {
      if (t.subject?.trim()) set.add(t.subject.trim());
    }
    for (const c of courses) {
      if (c.cleanName?.trim()) set.add(c.cleanName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
  }, [events, tasks, courses]);

  const handleUpdateSettings = useCallback(
    async (updates: UserSettingsPatch) => {
      if (!uid) return;
      await updateUserSettings(uid, updates);
      showToast('Параметры сохранены.');
    },
    [uid, showToast],
  );

  const handleToggleTaskStatus = useCallback(
    async (task: TaskItem, next: TaskStatus) => {
      if (!uid) return;
      await toggleTaskStatus(uid, task.id, next);
    },
    [uid],
  );

  const handleToggleTaskArchive = useCallback(
    async (task: TaskItem, archived: boolean) => {
      if (!uid) return;
      await setTaskArchived(uid, task.id, archived);
      showToast(archived ? 'Задание перенесено в архив.' : 'Задание возвращено из архива.');
    },
    [uid, showToast],
  );

  const urgentCount = useMemo(() => {
    return tasks.filter((t) => {
      if (t.status === 'done' || t.archived || !t.dueAt) return false;
      const u = getDeadlineUrgency(t.dueAt, t.status, nowMs);
      return u.kind === 'overdue' || u.kind === 'soon';
    }).length;
  }, [tasks, nowMs]);

  const lmsBaseUrl = sanitizeHttpUrl(profile?.lmsBaseUrl || '') || DEFAULT_LMS_BASE_URL;

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      ignored: isInteractiveSwipeIgnoreTarget(e.target),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignored || e.changedTouches.length !== 1) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dy) > Math.abs(dx) * 0.65) return;

    const currentIdx = TAB_ORDER.indexOf(tab);
    if (dx < 0 && currentIdx < TAB_ORDER.length - 1) {
      switchTab(TAB_ORDER[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      switchTab(TAB_ORDER[currentIdx - 1]);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--app-bg)]">
        <div className="w-6 h-6 rounded-full border-2 border-[var(--app-accent)] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthGate />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: Array<{
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'schedule', label: 'Расписание', icon: CalendarDays },
    { id: 'tasks', label: 'Задания', icon: CheckSquare },
    { id: 'notifications', label: 'Уведомления', icon: Bell, badge: urgentCount > 0 ? urgentCount : undefined },
    { id: 'sync', label: 'Настройки', icon: Settings },
  ];

  const pageTitle =
    tab === 'schedule'
      ? 'Расписание'
      : tab === 'tasks'
        ? 'Задания'
        : tab === 'notifications'
          ? 'Уведомления'
          : 'Настройки';

  const isSyncingAny = syncingLms || syncingSchedule || syncingCanvas || syncingTversu;
  const tabAnimClass =
    tabDir === 'next' ? 'anim-tab-next' : tabDir === 'prev' ? 'anim-tab-prev' : 'anim-fade-slide';

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--app-bg)] text-[var(--app-text)] flex transition-colors duration-200">
      <SnowOverlay active={theme === 'new_year'} />

      <SplashScreen
        name={profile?.displayName || user.displayName}
        visible={showSplash}
        onFinish={() => setShowSplash(false)}
      />

      {/* Hidden local .ics file inputs */}
      <input
        ref={lmsFileRef}
        type="file"
        accept=".ics,text/calendar"
        className="hidden"
        onChange={(e) => {
          void handleLocalFileImport(e.target.files?.[0], 'lms');
          e.target.value = '';
        }}
      />
      <input
        ref={scheduleFileRef}
        type="file"
        accept=".ics,text/calendar"
        className="hidden"
        onChange={(e) => {
          void handleLocalFileImport(e.target.files?.[0], 'schedule');
          e.target.value = '';
        }}
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r app-border app-surface z-30">
        <div className="relative h-[68px] px-5 border-b app-border flex items-center">
          <div className="relative inline-flex items-center">
            <TverSULogo variant="full" />
            <LogoPineSprig active={theme === 'new_year'} />
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Основная навигация">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'app-accent-soft app-accent-text'
                    : 'app-text-muted hover:bg-black/5 dark:hover:bg-white/5 hover:text-[var(--app-text)]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-red-500">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t app-border space-y-2.5">
          <a
            href={lmsBaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border app-border hover:bg-black/5 dark:hover:bg-white/5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <span>Открыть ЛМС ТвГУ</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" />
          </a>

          <button
            type="button"
            onClick={() => setCompactOpen((v) => !v)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border app-border hover:bg-black/5 dark:hover:bg-white/5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <PictureInPicture2 className="w-4 h-4 app-accent-text shrink-0" />
            <span>{compactOpen ? 'Скрыть мини-окно' : 'Мини-виджет'}</span>
          </button>

          <PWAInstallButton />

          <div className="pt-2 border-t app-border min-w-0">
            <p className="text-xs font-medium truncate">
              {profile?.displayName || user.displayName || 'Студент ТвГУ'}
            </p>
            <p className="text-[11px] app-text-muted truncate">
              {profile?.groupName || user.email}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Minimal Top Bar */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 app-surface/95 backdrop-blur-xs border-b app-border px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 overflow-hidden">
          <HeaderGarland active={theme === 'new_year'} />
          <div className="relative z-20 flex items-center gap-3 min-w-0">
            <div className="relative inline-flex items-center lg:hidden shrink-0">
              <TverSULogo variant="mark" />
              <LogoPineSprig active={theme === 'new_year'} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-semibold tracking-tight whitespace-nowrap truncate">
                {pageTitle}
              </h1>
              <p className="hidden lg:block text-xs app-text-muted truncate">
                Обновлено: {formatRelativeSyncTime(profile?.lastSyncedAt)}
              </p>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace with horizontal swipe navigation */}
        <main
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 lg:pb-10 overflow-x-clip touch-pan-y"
        >
          <div key={tab} className={tabAnimClass}>
            {tab === 'schedule' && (
              <ScheduleView
                events={events}
                tasks={tasks}
                pins={pins}
                nowMs={nowMs}
                attachmentCounts={attachmentCounts}
                lmsBaseUrl={lmsBaseUrl}
                onAddEvent={(defaultDate) => {
                  setEditingEvent(null);
                  setEventDefaultDate(defaultDate);
                  setEventModalOpen(true);
                }}
                onOpenEvent={(ev) => {
                  setEditingEvent(ev);
                  setEventModalOpen(true);
                }}
                onOpenTask={(t) => {
                  setEditingTask(t);
                  setTaskModalOpen(true);
                }}
                onGoToTasks={() => switchTab('tasks')}
                onOpenSync={() => switchTab('sync')}
                onUploadScheduleFile={() => scheduleFileRef.current?.click()}
              />
            )}

            {tab === 'tasks' && (
              <TasksView
                tasks={tasks}
                courses={courses}
                pins={pins}
                nowMs={nowMs}
                loading={dataLoading}
                lmsBaseUrl={lmsBaseUrl}
                courseFilterEnabled={profile?.courseFilterEnabled ?? true}
                courseFilterText={profile?.courseFilterText ?? DEFAULT_COURSE_FILTER}
                autoArchiveEnabled={profile?.autoArchiveEnabled ?? true}
                autoArchiveDays={profile?.autoArchiveDays ?? 5}
                onToggleStatus={handleToggleTaskStatus}
                onToggleArchive={handleToggleTaskArchive}
                onDeleteTask={handleDeleteTask}
                onOpenTask={(t) => {
                  setEditingTask(t);
                  setTaskModalOpen(true);
                }}
                onAddTask={() => {
                  setEditingTask(null);
                  setTaskModalOpen(true);
                }}
                onOpenSync={() => switchTab('sync')}
                onUploadLmsFile={() => lmsFileRef.current?.click()}
              />
            )}

            {tab === 'notifications' && (
              <NotificationsView
                profile={profile}
                tasks={tasks}
                nowMs={nowMs}
                permission={permission}
                pushState={pushState}
                periodicSyncStatus={periodicSyncStatus}
                scheduledCount={scheduledCount}
                onRequestPermission={requestPermission}
                onSendTestNotification={sendTestNotification}
                onUpdateNotifySettings={async (updates) => {
                  if (!uid) return;
                  await updateUserSettings(uid, updates);
                }}
                onMarkDone={(t) => handleToggleTaskStatus(t, 'done')}
              />
            )}

            {tab === 'sync' && (
              <SyncSettingsView
                profile={profile}
                userEmail={user.email || ''}
                theme={theme}
                baseScheme={baseScheme}
                syncingAny={isSyncingAny}
                syncingLms={syncingLms}
                syncingCanvas={syncingCanvas}
                syncingTversuSchedule={syncingTversu}
                syncingScheduleIcs={syncingSchedule}
                onSyncAll={handleSyncAll}
                onChangeTheme={handleChangeTheme}
                onChangeBaseScheme={handleChangeBaseScheme}
                onCustomCssChanged={showToast}
                onSaveProfile={async (updates) => {
                  if (!uid) return;
                  await updateUserSettings(uid, updates);
                  showToast('Настройки профиля сохранены.');
                }}
                onUpdateSettings={handleUpdateSettings}
                onSaveAndSyncLms={(url) => syncLmsByUrl(url)}
                savedCanvasCreds={savedCanvasCreds}
                onSaveCanvasToken={handleSaveCanvasToken}
                onClearCanvasToken={handleClearCanvasToken}
                pins={pins}
                subjects={allSubjects}
                ignoredTasksCount={ignoredTaskUids.length}
                onChangePins={handleChangePins}
                onResetPins={handleResetPins}
                onRestoreIgnoredTasks={handleRestoreIgnoredTasks}
                onSyncCanvasToken={handleSyncCanvasToken}
                onSyncTversuSchedule={(grp, exams) => syncTversuSchedule(grp, exams)}
                onSaveAndSyncScheduleIcs={(url) => syncScheduleByUrl(url)}
                onUploadLmsFile={() => lmsFileRef.current?.click()}
                onUploadScheduleFile={() => scheduleFileRef.current?.click()}
                onOpenCompactDock={() => setCompactOpen((v) => !v)}
                onSignOut={handleSignOut}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Мобильная навигация"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 app-surface/95 backdrop-blur-xs border-t app-border pb-safe"
      >
        <BottomSnowCap active={theme === 'new_year'} />
        <div className="grid grid-cols-4 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  active ? 'app-accent-text' : 'app-text-muted'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="absolute top-1.5 right-[22%] text-[10px] font-mono font-bold text-red-500">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Floating Helpers */}
      <TaskModal
        open={taskModalOpen}
        initialTask={editingTask}
        onClose={() => setTaskModalOpen(false)}
        onToggleStatus={handleToggleTaskStatus}
        onToggleArchive={handleToggleTaskArchive}
        onSave={async (data, isExisting) => {
          if (!uid) return;
          await saveTask(uid, data, isExisting);
          showToast(isExisting ? 'Задание обновлено.' : 'Задание добавлено.');
        }}
        onDelete={async (taskId) => {
          if (!uid) return;
          await removeTask(uid, taskId);
          showToast('Задание удалено.');
        }}
      />

      <EventModal
        open={eventModalOpen}
        initialEvent={editingEvent}
        defaultDate={eventDefaultDate}
        defaultFolderHint={profile?.defaultMaterialsFolderLabel}
        onClose={() => setEventModalOpen(false)}
        onAttachmentsChanged={() => void refreshAttachmentCounts()}
        onSave={async (data, isExisting) => {
          if (!uid) return;
          await saveCalendarEvent(uid, data, isExisting);
          showToast(isExisting ? 'Занятие обновлено.' : 'Занятие добавлено.');
        }}
        onSaveMaterials={async (eventId, folderHint, externalLinks) => {
          if (!uid) return;
          await updateEventMaterials(uid, eventId, folderHint, externalLinks);
          showToast('Материалы занятия сохранены.');
        }}
        onDelete={async (eventId) => {
          if (!uid) return;
          await removeCalendarEvent(uid, eventId);
          showToast('Занятие удалено.');
        }}
      />

      <CompactDock
        open={compactOpen}
        tasks={tasks}
        events={events}
        nowMs={nowMs}
        onClose={() => setCompactOpen(false)}
        onToggleStatus={handleToggleTaskStatus}
      />

      <ExitConfirmModal
        open={exitConfirmOpen}
        onCancel={() => setExitConfirmOpen(false)}
        onConfirmExit={handleConfirmExit}
      />

      {inAppBanner && (
        <div
          role="alert"
          aria-live="assertive"
          onClick={() => {
            if (inAppBanner.tab) {
              switchTab(inAppBanner.tab);
            }
            dismissInAppBanner();
          }}
          className="fixed top-3 sm:top-4 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[60] rounded-2xl border app-border app-surface shadow-2xl px-3.5 py-3 flex items-start gap-3 cursor-pointer anim-dropdown-in"
          style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="w-9 h-9 rounded-xl app-accent-soft flex items-center justify-center shrink-0 mt-0.5">
            <Bell className="w-4 h-4 app-accent-text" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium app-text-muted">ТвГУ Пульс · сейчас</p>
            </div>
            <p className="mt-0.5 text-sm font-semibold leading-snug">{inAppBanner.title}</p>
            {inAppBanner.body && (
              <p className="mt-0.5 text-xs app-text-muted leading-snug line-clamp-2">
                {inAppBanner.body}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissInAppBanner();
            }}
            aria-label="Скрыть уведомление"
            className="p-1 -m-0.5 rounded-lg app-text-muted hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed top-16 lg:top-20 right-4 left-4 sm:left-auto z-50 sm:max-w-sm rounded-xl border app-border bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-xs sm:text-sm font-medium shadow-xl anim-dropdown-in"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
