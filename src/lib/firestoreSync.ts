import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import { sanitizeHttpUrl } from './icsParser';
import {
  DEFAULT_COURSE_FILTER,
  DEFAULT_LMS_BASE_URL,
  FIELD_LIMITS,
  type CalendarEvent,
  type CourseItem,
  type EventType,
  type ExternalLink,
  type NotifyStage,
  type ParsedCourseInput,
  type ParsedEventInput,
  type ParsedTaskInput,
  type TaskItem,
  type TaskSource,
  type TaskStatus,
  type ThemeMode,
  type UserProfile,
} from './types';

function hashToSafeId(prefix: string, rawKey: string): string {
  let h1 = 0xdeadbeef ^ rawKey.length;
  let h2 = 0x41c6ce57 ^ rawKey.length;
  for (let i = 0; i < rawKey.length; i++) {
    const ch = rawKey.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  const safe = `${prefix}_${combined}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, FIELD_LIMITS.idMax);
  return FIELD_LIMITS.idPattern.test(safe) ? safe : `${prefix}_${Date.now().toString(36)}`;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.slice(0, FIELD_LIMITS.idMax);
}

function sanitizeExternalLinks(links?: ExternalLink[]): ExternalLink[] {
  if (!Array.isArray(links)) return [];
  const out: ExternalLink[] = [];
  for (const item of links) {
    if (!item || typeof item.url !== 'string') continue;
    const url = sanitizeHttpUrl(item.url).slice(0, FIELD_LIMITS.urlMax);
    if (!url) continue;
    const label = (typeof item.label === 'string' ? item.label : '').trim().slice(0, FIELD_LIMITS.linkLabelMax) || 'Материал';
    out.push({ label, url });
    if (out.length >= FIELD_LIMITS.maxExternalLinks) break;
  }
  return out;
}

export async function ensureUserProfile(user: User, preferredTheme: ThemeMode): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const payload = {
      uid: user.uid,
      email: (user.email || '').slice(0, FIELD_LIMITS.emailMax),
      displayName: (user.displayName || 'Студент ТвГУ').slice(0, FIELD_LIMITS.displayNameMax),
      groupName: '',
      lmsCalendarUrl: '',
      scheduleCalendarUrl: '',
      notifyMinutesBefore: 1440,
      notificationsEnabled: true,
      autoSyncMinutes: 15,
      theme: preferredTheme,
      courseFilterEnabled: true,
      courseFilterText: DEFAULT_COURSE_FILTER,
      autoArchiveEnabled: true,
      autoArchiveDays: 5,
      morningSummaryEnabled: true,
      morningSummaryMinutes: 30,
      deadline24hEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '23:00',
      quietHoursEnd: '07:30',
      lmsBaseUrl: DEFAULT_LMS_BASE_URL,
      defaultMaterialsFolderLabel: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const created = await getDoc(ref);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export type UserSettingsPatch = Partial<{
  displayName: string;
  groupName: string;
  lmsCalendarUrl: string;
  scheduleCalendarUrl: string;
  notifyMinutesBefore: number;
  notificationsEnabled: boolean;
  autoSyncMinutes: number;
  theme: ThemeMode;
  courseFilterEnabled: boolean;
  courseFilterText: string;
  autoArchiveEnabled: boolean;
  autoArchiveDays: number;
  morningSummaryEnabled: boolean;
  morningSummaryMinutes: number;
  deadline24hEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  lmsBaseUrl: string;
  defaultMaterialsFolderLabel: string;
  lastMorningSummaryDate: string;
}>;

export async function updateUserSettings(
  uid: string,
  updates: UserSettingsPatch,
): Promise<void> {
  const path = `users/${uid}`;
  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) {
    sanitized.displayName = updates.displayName.trim().slice(0, FIELD_LIMITS.displayNameMax);
  }
  if (updates.groupName !== undefined) {
    sanitized.groupName = updates.groupName.trim().slice(0, FIELD_LIMITS.groupNameMax);
  }
  if (updates.lmsCalendarUrl !== undefined) {
    sanitized.lmsCalendarUrl = sanitizeHttpUrl(updates.lmsCalendarUrl).slice(0, FIELD_LIMITS.urlMax);
  }
  if (updates.scheduleCalendarUrl !== undefined) {
    sanitized.scheduleCalendarUrl = sanitizeHttpUrl(updates.scheduleCalendarUrl).slice(0, FIELD_LIMITS.urlMax);
  }
  if (updates.notifyMinutesBefore !== undefined) {
    sanitized.notifyMinutesBefore = Math.min(
      FIELD_LIMITS.notifyMax,
      Math.max(FIELD_LIMITS.notifyMin, Math.round(updates.notifyMinutesBefore)),
    );
  }
  if (updates.notificationsEnabled !== undefined) {
    sanitized.notificationsEnabled = Boolean(updates.notificationsEnabled);
  }
  if (updates.autoSyncMinutes !== undefined) {
    sanitized.autoSyncMinutes = Math.min(
      FIELD_LIMITS.autoSyncMax,
      Math.max(FIELD_LIMITS.autoSyncMin, Math.round(updates.autoSyncMinutes)),
    );
  }
  if (updates.theme !== undefined) {
    sanitized.theme = updates.theme;
  }
  if (updates.courseFilterEnabled !== undefined) {
    sanitized.courseFilterEnabled = Boolean(updates.courseFilterEnabled);
  }
  if (updates.courseFilterText !== undefined) {
    sanitized.courseFilterText = updates.courseFilterText.trim().slice(0, FIELD_LIMITS.courseFilterMax);
  }
  if (updates.autoArchiveEnabled !== undefined) {
    sanitized.autoArchiveEnabled = Boolean(updates.autoArchiveEnabled);
  }
  if (updates.autoArchiveDays !== undefined) {
    sanitized.autoArchiveDays = Math.min(
      FIELD_LIMITS.autoArchiveMaxDays,
      Math.max(FIELD_LIMITS.autoArchiveMinDays, Math.round(updates.autoArchiveDays)),
    );
  }
  if (updates.morningSummaryEnabled !== undefined) {
    sanitized.morningSummaryEnabled = Boolean(updates.morningSummaryEnabled);
  }
  if (updates.morningSummaryMinutes !== undefined) {
    sanitized.morningSummaryMinutes = Math.min(
      FIELD_LIMITS.morningSummaryMax,
      Math.max(FIELD_LIMITS.morningSummaryMin, Math.round(updates.morningSummaryMinutes)),
    );
  }
  if (updates.deadline24hEnabled !== undefined) {
    sanitized.deadline24hEnabled = Boolean(updates.deadline24hEnabled);
  }
  if (updates.quietHoursEnabled !== undefined) {
    sanitized.quietHoursEnabled = Boolean(updates.quietHoursEnabled);
  }
  if (updates.quietHoursStart !== undefined) {
    sanitized.quietHoursStart = updates.quietHoursStart.slice(0, FIELD_LIMITS.timeHmMax);
  }
  if (updates.quietHoursEnd !== undefined) {
    sanitized.quietHoursEnd = updates.quietHoursEnd.slice(0, FIELD_LIMITS.timeHmMax);
  }
  if (updates.lmsBaseUrl !== undefined) {
    sanitized.lmsBaseUrl = (sanitizeHttpUrl(updates.lmsBaseUrl) || DEFAULT_LMS_BASE_URL).slice(0, FIELD_LIMITS.urlMax);
  }
  if (updates.defaultMaterialsFolderLabel !== undefined) {
    sanitized.defaultMaterialsFolderLabel = updates.defaultMaterialsFolderLabel.trim().slice(0, FIELD_LIMITS.folderHintMax);
  }
  if (updates.lastMorningSummaryDate !== undefined) {
    sanitized.lastMorningSummaryDate = updates.lastMorningSummaryDate.slice(0, FIELD_LIMITS.dateKeyMax);
  }

  try {
    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markUserSyncedNow(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTask(
  uid: string,
  input: {
    id?: string;
    subject: string;
    title: string;
    dueAt: string;
    url: string;
    description: string;
    status: TaskStatus;
    source: TaskSource;
    externalUid?: string;
    notifiedStages?: NotifyStage[];
    completedAt?: string;
    archived?: boolean;
    courseId?: string;
  },
  isExisting: boolean,
): Promise<void> {
  const taskId = input.id && FIELD_LIMITS.idPattern.test(input.id) ? input.id : generateSafeId('task');
  const path = `users/${uid}/tasks/${taskId}`;
  const safeSubject = input.subject.trim().slice(0, FIELD_LIMITS.subjectMax) || 'ЛМС ТвГУ';
  const safeTitle = input.title.trim().slice(0, FIELD_LIMITS.taskTitleMax) || 'Задание';
  const safeDue = new Date(input.dueAt).toISOString().slice(0, FIELD_LIMITS.isoMax);
  const safeUrl = sanitizeHttpUrl(input.url).slice(0, FIELD_LIMITS.urlMax);
  const safeDesc = input.description.trim().slice(0, FIELD_LIMITS.descriptionMax);
  const safeExtUid = (input.externalUid ?? '').trim().slice(0, FIELD_LIMITS.externalUidMax);
  const allowedStages: NotifyStage[] = ['7d', '24h', '3h', '1h', 'overdue'];
  const safeStages = (input.notifiedStages ?? [])
    .filter((s) => allowedStages.includes(s))
    .slice(0, FIELD_LIMITS.maxNotifiedStages);
  const completedAt =
    input.status === 'done'
      ? (input.completedAt || new Date().toISOString()).slice(0, FIELD_LIMITS.isoMax)
      : '';
  const archived = input.status === 'done' ? Boolean(input.archived) : false;
  const courseId = (input.courseId ?? '').trim().slice(0, FIELD_LIMITS.courseIdMax);

  try {
    if (isExisting) {
      await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
        subject: safeSubject,
        title: safeTitle,
        dueAt: safeDue,
        url: safeUrl,
        description: safeDesc,
        status: input.status,
        source: input.source,
        externalUid: safeExtUid,
        notifiedStages: safeStages,
        completedAt,
        archived,
        courseId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'tasks', taskId), {
        id: taskId,
        ownerId: uid,
        subject: safeSubject,
        title: safeTitle,
        dueAt: safeDue,
        url: safeUrl,
        description: safeDesc,
        status: input.status,
        source: input.source,
        externalUid: safeExtUid,
        notifiedStages: safeStages,
        completedAt,
        archived,
        courseId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleTaskStatus(uid: string, taskId: string, nextStatus: TaskStatus): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
      status: nextStatus,
      completedAt: nextStatus === 'done' ? new Date().toISOString() : '',
      archived: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setTaskArchived(uid: string, taskId: string, archived: boolean): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
      archived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function archiveTasksBatch(uid: string, taskIds: string[]): Promise<void> {
  if (taskIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of taskIds.slice(0, 100)) {
    batch.update(doc(db, 'users', uid, 'tasks', id), {
      archived: true,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/tasks`);
  }
}

export async function markTaskNotified(
  uid: string,
  task: TaskItem,
  stage: NotifyStage,
): Promise<void> {
  if (task.notifiedStages.includes(stage)) return;
  const nextStages = Array.from(new Set([...task.notifiedStages, stage])).slice(
    0,
    FIELD_LIMITS.maxNotifiedStages,
  );
  const path = `users/${uid}/tasks/${task.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', task.id), {
      notifiedStages: nextStages,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertSyncedTasks(
  uid: string,
  parsed: ParsedTaskInput[],
  existingTasks: TaskItem[],
): Promise<{ added: number; updated: number }> {
  const byId = new Map(existingTasks.map((t) => [t.id, t]));
  const batch = writeBatch(db);
  let added = 0;
  let updated = 0;
  let ops = 0;

  for (const item of parsed.slice(0, 180)) {
    const id = hashToSafeId('lms', item.externalUid || `${item.subject}-${item.title}-${item.dueAt}`);
    const existing = byId.get(id);
    const ref = doc(db, 'users', uid, 'tasks', id);
    const safeSubject = item.subject.trim().slice(0, FIELD_LIMITS.subjectMax) || 'ЛМС ТвГУ';
    const safeTitle = item.title.trim().slice(0, FIELD_LIMITS.taskTitleMax) || 'Задание';
    const safeDue = item.dueAt
      ? new Date(item.dueAt).toISOString().slice(0, FIELD_LIMITS.isoMax)
      : '';
    const safeUrl = sanitizeHttpUrl(item.url).slice(0, FIELD_LIMITS.urlMax);
    const safeDesc = item.description.trim().slice(0, FIELD_LIMITS.descriptionMax);
    const safeExtUid = item.externalUid.trim().slice(0, FIELD_LIMITS.externalUidMax);
    const safeCourseId = (item.courseId ?? '').trim().slice(0, FIELD_LIMITS.courseIdMax);

    if (existing) {
      const changed =
        existing.subject !== safeSubject ||
        existing.title !== safeTitle ||
        existing.dueAt !== safeDue ||
        existing.url !== safeUrl ||
        existing.description !== safeDesc ||
        (existing.courseId ?? '') !== safeCourseId;
      if (!changed) continue;
      batch.update(ref, {
        subject: safeSubject,
        title: safeTitle,
        dueAt: safeDue,
        url: safeUrl,
        description: safeDesc,
        source: item.source,
        externalUid: safeExtUid,
        courseId: safeCourseId,
        notifiedStages: existing.dueAt === safeDue ? existing.notifiedStages : [],
        updatedAt: serverTimestamp(),
      });
      updated += 1;
      ops += 1;
    } else {
      batch.set(ref, {
        id,
        ownerId: uid,
        subject: safeSubject,
        title: safeTitle,
        dueAt: safeDue,
        url: safeUrl,
        description: safeDesc,
        status: 'pending' as TaskStatus,
        source: item.source,
        externalUid: safeExtUid,
        notifiedStages: [],
        completedAt: '',
        archived: false,
        courseId: safeCourseId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      added += 1;
      ops += 1;
    }
    if (ops >= 400) break;
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/tasks`);
    }
  }
  return { added, updated };
}

export async function upsertSyncedCourses(
  uid: string,
  parsed: ParsedCourseInput[],
  existingCourses: CourseItem[],
): Promise<number> {
  const byId = new Map(existingCourses.map((c) => [c.id, c]));
  const batch = writeBatch(db);
  let ops = 0;

  for (const item of parsed.slice(0, 60)) {
    const id = hashToSafeId('crs', item.canvasId || item.name);
    const existing = byId.get(id);
    const ref = doc(db, 'users', uid, 'courses', id);
    const safeCanvasId = item.canvasId.trim().slice(0, 40);
    const safeName = item.name.trim().slice(0, FIELD_LIMITS.courseNameMax) || 'Дисциплина';
    const safeClean = item.cleanName.trim().slice(0, FIELD_LIMITS.subjectMax) || safeName.slice(0, FIELD_LIMITS.subjectMax);
    const safeCode = item.courseCode.trim().slice(0, FIELD_LIMITS.courseCodeMax);
    const safeSyllabus = item.syllabusSummary.trim().slice(0, FIELD_LIMITS.syllabusMax);
    const safeUrl = sanitizeHttpUrl(item.url).slice(0, FIELD_LIMITS.urlMax);
    const safeCount = Math.max(0, Math.min(500, Math.round(item.assignmentsCount || 0)));

    if (existing) {
      const changed =
        existing.name !== safeName ||
        existing.cleanName !== safeClean ||
        existing.courseCode !== safeCode ||
        existing.syllabusSummary !== safeSyllabus ||
        existing.url !== safeUrl ||
        existing.matchesFilter !== item.matchesFilter ||
        existing.assignmentsCount !== safeCount;
      if (!changed) continue;
      batch.update(ref, {
        canvasId: safeCanvasId,
        name: safeName,
        cleanName: safeClean,
        courseCode: safeCode,
        syllabusSummary: safeSyllabus,
        url: safeUrl,
        matchesFilter: Boolean(item.matchesFilter),
        assignmentsCount: safeCount,
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    } else {
      batch.set(ref, {
        id,
        ownerId: uid,
        canvasId: safeCanvasId,
        name: safeName,
        cleanName: safeClean,
        courseCode: safeCode,
        syllabusSummary: safeSyllabus,
        url: safeUrl,
        matchesFilter: Boolean(item.matchesFilter),
        assignmentsCount: safeCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops += 1;
    }
    if (ops >= 400) break;
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/courses`);
    }
  }
  return ops;
}

export async function saveCalendarEvent(
  uid: string,
  input: {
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
    externalLinks?: ExternalLink[];
  },
  isExisting: boolean,
): Promise<void> {
  const eventId = input.id && FIELD_LIMITS.idPattern.test(input.id) ? input.id : generateSafeId('ev');
  const path = `users/${uid}/events/${eventId}`;
  const payload = {
    subject: input.subject.trim().slice(0, FIELD_LIMITS.subjectMax) || 'Занятие',
    title: input.title.trim().slice(0, FIELD_LIMITS.eventTitleMax) || input.subject.trim().slice(0, FIELD_LIMITS.eventTitleMax) || 'Занятие',
    startAt: new Date(input.startAt).toISOString().slice(0, FIELD_LIMITS.isoMax),
    endAt: new Date(input.endAt).toISOString().slice(0, FIELD_LIMITS.isoMax),
    location: input.location.trim().slice(0, FIELD_LIMITS.locationMax),
    teacher: input.teacher.trim().slice(0, FIELD_LIMITS.teacherMax),
    eventType: input.eventType,
    url: sanitizeHttpUrl(input.url).slice(0, FIELD_LIMITS.urlMax),
    source: input.source,
    externalUid: (input.externalUid ?? '').trim().slice(0, FIELD_LIMITS.externalUidMax),
    folderHint: (input.folderHint ?? '').trim().slice(0, FIELD_LIMITS.folderHintMax),
    externalLinks: sanitizeExternalLinks(input.externalLinks),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isExisting) {
      await updateDoc(doc(db, 'users', uid, 'events', eventId), payload);
    } else {
      await setDoc(doc(db, 'users', uid, 'events', eventId), {
        id: eventId,
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateEventMaterials(
  uid: string,
  eventId: string,
  folderHint: string,
  externalLinks: ExternalLink[],
): Promise<void> {
  const path = `users/${uid}/events/${eventId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'events', eventId), {
      folderHint: folderHint.trim().slice(0, FIELD_LIMITS.folderHintMax),
      externalLinks: sanitizeExternalLinks(externalLinks),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCalendarEvent(uid: string, eventId: string): Promise<void> {
  const path = `users/${uid}/events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertSyncedEvents(
  uid: string,
  parsed: ParsedEventInput[],
  existingEvents: CalendarEvent[],
): Promise<{ added: number; updated: number }> {
  const byId = new Map(existingEvents.map((e) => [e.id, e]));
  const batch = writeBatch(db);
  let added = 0;
  let updated = 0;
  let ops = 0;

  for (const item of parsed.slice(0, 140)) {
    const id = hashToSafeId('cal', item.externalUid || `${item.subject}-${item.startAt}`);
    const existing = byId.get(id);
    const ref = doc(db, 'users', uid, 'events', id);
    const safeSubject = item.subject.trim().slice(0, FIELD_LIMITS.subjectMax) || 'Расписание ТвГУ';
    const safeTitle = item.title.trim().slice(0, FIELD_LIMITS.eventTitleMax) || safeSubject;
    const safeStart = new Date(item.startAt).toISOString().slice(0, FIELD_LIMITS.isoMax);
    const safeEnd = new Date(item.endAt).toISOString().slice(0, FIELD_LIMITS.isoMax);
    const safeLoc = item.location.trim().slice(0, FIELD_LIMITS.locationMax);
    const safeTeacher = item.teacher.trim().slice(0, FIELD_LIMITS.teacherMax);
    const safeUrl = sanitizeHttpUrl(item.url).slice(0, FIELD_LIMITS.urlMax);
    const safeExtUid = item.externalUid.trim().slice(0, FIELD_LIMITS.externalUidMax);

    if (existing) {
      const changed =
        existing.subject !== safeSubject ||
        existing.title !== safeTitle ||
        existing.startAt !== safeStart ||
        existing.endAt !== safeEnd ||
        existing.location !== safeLoc ||
        existing.teacher !== safeTeacher ||
        existing.eventType !== item.eventType ||
        existing.url !== safeUrl;
      if (!changed) continue;
      batch.update(ref, {
        subject: safeSubject,
        title: safeTitle,
        startAt: safeStart,
        endAt: safeEnd,
        location: safeLoc,
        teacher: safeTeacher,
        eventType: item.eventType,
        url: safeUrl,
        source: item.source,
        externalUid: safeExtUid,
        updatedAt: serverTimestamp(),
      });
      updated += 1;
      ops += 1;
    } else {
      batch.set(ref, {
        id,
        ownerId: uid,
        subject: safeSubject,
        title: safeTitle,
        startAt: safeStart,
        endAt: safeEnd,
        location: safeLoc,
        teacher: safeTeacher,
        eventType: item.eventType,
        url: safeUrl,
        source: item.source,
        externalUid: safeExtUid,
        folderHint: '',
        externalLinks: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      added += 1;
      ops += 1;
    }
    if (ops >= 400) break;
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/events`);
    }
  }
  return { added, updated };
}
