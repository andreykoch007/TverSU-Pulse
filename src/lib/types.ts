import type { Timestamp } from 'firebase/firestore';

export type TaskStatus = 'pending' | 'in_progress' | 'done';
export type TaskSource = 'lms_ics' | 'canvas_api' | 'moodle_api' | 'manual';
export type EventType = 'lecture' | 'practice' | 'lab' | 'exam' | 'other';
export type EventSource = 'tversu_site' | 'schedule_ics' | 'lms_ics' | 'manual';
export type NotifyStage = '7d' | '24h' | '3h' | '1h' | 'overdue';
export type ThemeMode = 'system' | 'light' | 'dark' | 'new_year' | 'custom';

export interface ExternalLink {
  label: string;
  url: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  groupName: string;
  lmsCalendarUrl: string;
  scheduleCalendarUrl: string;
  notifyMinutesBefore: number;
  notificationsEnabled: boolean;
  autoSyncMinutes: number;
  theme: ThemeMode;
  courseFilterEnabled?: boolean;
  courseFilterText?: string;
  autoArchiveEnabled?: boolean;
  autoArchiveDays?: number;
  morningSummaryEnabled?: boolean;
  morningSummaryMinutes?: number;
  deadline24hEnabled?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  lmsBaseUrl?: string;
  defaultMaterialsFolderLabel?: string;
  lastMorningSummaryDate?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  lastSyncedAt?: Timestamp;
}

export interface TaskItem {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  dueAt: string;
  url: string;
  description: string;
  status: TaskStatus;
  source: TaskSource;
  externalUid: string;
  notifiedStages: NotifyStage[];
  completedAt?: string;
  archived?: boolean;
  courseId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  subject: string;
  title: string;
  startAt: string;
  endAt: string;
  location: string;
  teacher: string;
  eventType: EventType;
  url: string;
  source: EventSource;
  externalUid: string;
  folderHint?: string;
  externalLinks?: ExternalLink[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CourseItem {
  id: string;
  ownerId: string;
  canvasId: string;
  name: string;
  cleanName: string;
  courseCode: string;
  syllabusSummary: string;
  url: string;
  matchesFilter: boolean;
  assignmentsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ParsedTaskInput {
  externalUid: string;
  subject: string;
  title: string;
  dueAt: string;
  url: string;
  description: string;
  source: TaskSource;
  courseId?: string;
}

export interface ParsedEventInput {
  externalUid: string;
  subject: string;
  title: string;
  startAt: string;
  endAt: string;
  location: string;
  teacher: string;
  eventType: EventType;
  url: string;
  source: EventSource;
}

export interface ParsedCourseInput {
  canvasId: string;
  name: string;
  cleanName: string;
  courseCode: string;
  syllabusSummary: string;
  url: string;
  matchesFilter: boolean;
  assignmentsCount: number;
}

export const DEFAULT_COURSE_FILTER = '40.03.01 юриспруденция';
export const DEFAULT_LMS_BASE_URL = 'https://lms.tversu.ru';

export const FIELD_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  emailMax: 254,
  displayNameMax: 120,
  groupNameMax: 60,
  urlMax: 1024,
  subjectMax: 160,
  taskTitleMax: 300,
  eventTitleMax: 240,
  courseNameMax: 240,
  courseCodeMax: 80,
  courseIdMax: 64,
  isoMax: 40,
  descriptionMax: 5000,
  syllabusMax: 5000,
  externalUidMax: 256,
  locationMax: 160,
  teacherMax: 120,
  folderHintMax: 240,
  courseFilterMax: 120,
  linkLabelMax: 120,
  maxExternalLinks: 8,
  timeHmMax: 5,
  dateKeyMax: 20,
  notifyMin: 15,
  notifyMax: 10080,
  autoSyncMin: 5,
  autoSyncMax: 120,
  autoArchiveMinDays: 1,
  autoArchiveMaxDays: 90,
  morningSummaryMin: 5,
  morningSummaryMax: 180,
  maxNotifiedStages: 5,
} as const;
