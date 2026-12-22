import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import * as webpush from 'web-push';
import { z } from 'zod';
import { parseIcsAsEvents, parseIcsAsTasks, sanitizeHttpUrl } from './src/lib/icsParser.ts';
import type { EventType, ParsedCourseInput, ParsedEventInput, ParsedTaskInput } from './src/lib/types.ts';

const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap
const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;

const TVERSU_TIMETABLE_BASE = 'https://timetable.tversu.ru';
const TVERSU_LMS_DEFAULT_BASE = 'https://lms.tversu.ru';
const DEFAULT_COURSE_FILTER = '40.03.01 юриспруденция';

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 60) return false;
  bucket.count += 1;
  return true;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::' || norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe80:')) {
      return true;
    }
    if (norm.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(norm.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Некорректный формат ссылки.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Разрешены только ссылки http:// или https://.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Локальные и внутренние адреса запрещены.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Недопустимый IP-адрес сервера.');
    }
    return parsed;
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error('Не удалось найти сервер по указанной ссылке.');
  }
  if (addresses.length === 0 || addresses.some((a) => isPrivateOrBlockedIp(a.address))) {
    throw new Error('Адрес указывает на недоступную или внутреннюю сеть.');
  }
  return parsed;
}

async function safeFetchText(
  initialUrl: string,
  options: { accept?: string; bearerToken?: string } = {},
): Promise<{ text: string; finalUrl: string; status: number }> {
  let currentUrl = await assertSafeExternalUrl(initialUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const headers: Record<string, string> = {
        'User-Agent': 'TverSUPulse/2.1 (+https://lms.tversu.ru)',
        Accept: options.accept || 'application/json, text/calendar, text/plain;q=0.9',
      };
      if (options.bearerToken) {
        headers.Authorization = `Bearer ${options.bearerToken}`;
      }

      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Сервер вернул некорректный редирект.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await assertSafeExternalUrl(nextUrl);
        continue;
      }

      const contentLength = Number(response.headers.get('content-length') || '0');
      if (contentLength > MAX_BODY_BYTES) {
        throw new Error('Ответ сервера превышает допустимый размер (2 МБ).');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        return { text: '', finalUrl: currentUrl.toString(), status: response.status };
      }
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
          throw new Error('Ответ сервера превышает допустимый размер (2 МБ).');
        }
        chunks.push(value);
      }
      const text = new TextDecoder('utf-8').decode(Buffer.concat(chunks));
      return { text, finalUrl: currentUrl.toString(), status: response.status };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Превышено время ожидания ответа (12 сек).');
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('Слишком много перенаправлений при загрузке ссылки.');
}

function stripHtmlPreserveLines(input: string | undefined | null): string {
  return (input ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function moscowDateTimeToIso(dateDdMmYyyy: string, hhmm: string): string | null {
  const dm = dateDdMmYyyy.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  const tm = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!dm || !tm) return null;
  const day = Number(dm[1]);
  const month = Number(dm[2]) - 1;
  const year = Number(dm[3]);
  const hour = Number(tm[1]);
  const min = Number(tm[2]);
  const d = new Date(Date.UTC(year, month, day, hour - 3, min, 0));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseTversuSubjectAndType(raw: string): { subject: string; eventType: EventType; title: string } {
  const cleaned = raw.trim();
  const match = cleaned.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  const subject = (match ? match[1] : cleaned).trim().slice(0, 160) || 'Занятие';
  const kindRaw = (match ? match[2] : cleaned).toLowerCase();

  let eventType: EventType = 'other';
  if (/экзамен|зач[её]т|консультац|гиа|пересдач|коллоквиум/.test(kindRaw)) {
    eventType = 'exam';
  } else if (/лабораторн|\bлаб\b/.test(kindRaw)) {
    eventType = 'lab';
  } else if (/практич|семинар|\bпр\b|\bсем\b/.test(kindRaw)) {
    eventType = 'practice';
  } else if (/лекци|\bлек\b/.test(kindRaw)) {
    eventType = 'lecture';
  }

  // Keep title clean without repeating redundant parenthetical class types
  const title = subject.slice(0, 240);
  return { subject, eventType, title };
}

interface TversuGroupRow {
  groupName?: string;
  facultyName?: string;
}

interface TversuLessonContainer {
  lessonNumber?: number;
  date?: string;
  weekDay?: number;
  weekMark?: string;
  texts?: Array<string | null>;
}

interface TversuTimetableResponse {
  lessonTimeData?: Array<{ start?: string; end?: string }>;
  lessonsContainers?: TversuLessonContainer[];
  message?: string;
}

let cachedGroups: { expiresAt: number; groups: Array<{ groupName: string; facultyName: string }> } | null = null;

function parseTversuTimetable(data: TversuTimetableResponse, groupName: string, kind: 'classes' | 'exams'): ParsedEventInput[] {
  const times = Array.isArray(data.lessonTimeData) ? data.lessonTimeData : [];
  const rows = Array.isArray(data.lessonsContainers) ? data.lessonsContainers : [];
  const results: ParsedEventInput[] = [];

  rows.forEach((row, idx) => {
    const dateStr = (row.date || '').trim();
    const texts = Array.isArray(row.texts) ? row.texts : [];
    if (!dateStr || texts.length < 2) return;

    let startStr = '';
    let endStr = '';

    if (typeof texts[0] === 'string' && /\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}/.test(texts[0])) {
      const m = texts[0].match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
      if (m) {
        startStr = m[1];
        endStr = m[2];
      }
    }

    if (!startStr && typeof row.lessonNumber === 'number' && times[row.lessonNumber]) {
      startStr = times[row.lessonNumber].start || '';
      endStr = times[row.lessonNumber].end || '';
    }

    if (!startStr) return;
    const startAt = moscowDateTimeToIso(dateStr, startStr);
    if (!startAt) return;
    const endAt = (endStr && moscowDateTimeToIso(dateStr, endStr)) || new Date(new Date(startAt).getTime() + 95 * 60 * 1000).toISOString();

    const rawSubject = (texts[1] || '').trim();
    if (!rawSubject) return;
    const { subject, eventType, title } = parseTversuSubjectAndType(rawSubject);
    const teacher = (texts[2] || '').trim().slice(0, 120);
    const locOrUrl = (texts[3] || '').trim();
    const isUrl = /^https?:\/\//i.test(locOrUrl);
    const url = isUrl ? sanitizeHttpUrl(locOrUrl) : '';
    const location = isUrl ? 'Онлайн (ТвГУ)' : locOrUrl.slice(0, 160);

    const externalUid = `tversu-${kind}-${groupName}-${dateStr}-${startStr}-${subject}-${idx}`.slice(0, 256);

    results.push({
      externalUid,
      subject,
      title,
      startAt,
      endAt,
      location,
      teacher,
      eventType,
      url,
      source: 'tversu_site',
    });
  });

  return results;
}

const SyncIcsSchema = z.object({
  url: z.string().trim().min(8).max(1024),
  kind: z.enum(['lms', 'schedule']),
});

const TversuTimetableSchema = z.object({
  groupName: z.string().trim().min(1).max(60),
  includeExams: z.boolean().optional().default(true),
});

const CanvasSyncSchema = z.object({
  baseUrl: z.string().trim().min(8).max(256).default(TVERSU_LMS_DEFAULT_BASE),
  token: z.string().trim().min(12).max(512),
  courseFilterEnabled: z.boolean().optional().default(true),
  courseFilterText: z.string().trim().max(120).optional().default(DEFAULT_COURSE_FILTER),
});

const PushSubscriptionSchema = z.object({
  endpoint: z.string().trim().url().max(1024),
  keys: z.object({
    p256dh: z.string().trim().min(16).max(256),
    auth: z.string().trim().min(8).max(128),
  }),
});

const PushReminderSchema = z.object({
  id: z.string().trim().min(1).max(160),
  fireAtMs: z.number().finite().positive(),
  title: z.string().trim().min(1).max(140),
  body: z.string().trim().max(400),
  tag: z.string().trim().min(1).max(140),
  url: z.string().trim().max(1024).optional().default(''),
  tab: z.enum(['schedule', 'tasks', 'notifications']).optional().default('tasks'),
});

const PushScheduleRequestSchema = z.object({
  subscription: PushSubscriptionSchema,
  reminders: z.array(PushReminderSchema).max(60),
});

const PushTestRequestSchema = z.object({
  subscription: PushSubscriptionSchema,
});

const PushUnsubscribeSchema = z.object({
  endpoint: z.string().trim().url().max(1024),
});

const ALLOWED_PUSH_HOST_PATTERNS = [
  /^fcm\.googleapis\.com$/i,
  /^android\.googleapis\.com$/i,
  /^mtalk\.google\.com$/i,
  /^updates\.push\.services\.mozilla\.com$/i,
  /^push\.services\.mozilla\.com$/i,
  /^web\.push\.apple\.com$/i,
  /^push\.apple\.com$/i,
  /(^|\.)notify\.windows\.com$/i,
];

function isAllowedPushHost(hostname: string): boolean {
  return ALLOWED_PUSH_HOST_PATTERNS.some((re) => re.test(hostname));
}

async function assertValidPushEndpoint(rawEndpoint: string): Promise<void> {
  const parsed = await assertSafeExternalUrl(rawEndpoint);
  if (parsed.protocol !== 'https:') {
    throw new Error('Push endpoint должен использовать HTTPS.');
  }
  if (!isAllowedPushHost(parsed.hostname)) {
    throw new Error('Неподдерживаемый сервис доставки push-уведомлений.');
  }
}

const envVapidPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
const envVapidPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
const envVapidSubject = (process.env.VAPID_SUBJECT || 'mailto:tversu-pulse@example.com').trim();
const hasPersistentVapid = Boolean(envVapidPublic && envVapidPrivate);
const vapidKeys = hasPersistentVapid
  ? { publicKey: envVapidPublic, privateKey: envVapidPrivate }
  : webpush.generateVAPIDKeys();

webpush.setVapidDetails(envVapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);

interface PushScheduleEntry {
  subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };
  reminders: Array<z.infer<typeof PushReminderSchema>>;
  sentTags: Set<string>;
  updatedAt: number;
}

const MAX_PUSH_SUBSCRIPTIONS = 250;
const pushSchedules = new Map<string, PushScheduleEntry>();

function prunePushSchedules(): void {
  const now = Date.now();
  const staleMs = 14 * 24 * 60 * 60 * 1000;
  for (const [endpoint, entry] of pushSchedules.entries()) {
    if (now - entry.updatedAt > staleMs) {
      pushSchedules.delete(endpoint);
    }
  }
  while (pushSchedules.size > MAX_PUSH_SUBSCRIPTIONS) {
    const oldestKey = pushSchedules.keys().next().value;
    if (!oldestKey) break;
    pushSchedules.delete(oldestKey);
  }
}

async function dispatchDuePushNotifications(): Promise<void> {
  const now = Date.now();
  const staleWindowMs = 6 * 60 * 60 * 1000;
  const expiredEndpoints: string[] = [];

  for (const [endpoint, entry] of pushSchedules.entries()) {
    let sentCount = 0;
    for (const item of entry.reminders) {
      if (sentCount >= 3) break;
      if (entry.sentTags.has(item.tag)) continue;
      if (item.fireAtMs > now || item.fireAtMs < now - staleWindowMs) continue;

      entry.sentTags.add(item.tag);
      sentCount += 1;
      try {
        await webpush.sendNotification(
          entry.subscription,
          JSON.stringify({
            title: item.title,
            body: item.body,
            tag: item.tag,
            url: sanitizeHttpUrl(item.url),
            tab: item.tab,
            urgent: /просрочен|1 ч|3 ч/i.test(item.title),
          }),
          { TTL: 3600, urgency: 'high' },
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(endpoint);
          break;
        }
      }
    }
    // Keep only upcoming or recently fired items
    entry.reminders = entry.reminders.filter((r) => r.fireAtMs >= now - staleWindowMs);
    if (entry.sentTags.size > 200) {
      entry.sentTags = new Set(Array.from(entry.sentTags).slice(-100));
    }
  }

  for (const endpoint of expiredEndpoints) {
    pushSchedules.delete(endpoint);
  }
}

interface CanvasCourseRaw {
  id?: number;
  name?: string;
  course_code?: string;
  syllabus_body?: string | null;
  workflow_state?: string;
  term?: { id?: number; name?: string } | null;
}

interface CanvasAssignmentRaw {
  id?: number;
  name?: string;
  description?: string | null;
  due_at?: string | null;
  lock_at?: string | null;
  points_possible?: number | null;
  html_url?: string;
  course_id?: number;
}

interface CanvasQuizRaw {
  id?: number;
  title?: string;
  description?: string | null;
  due_at?: string | null;
  lock_at?: string | null;
  points_possible?: number | null;
  html_url?: string;
  assignment_id?: number | null;
}

interface CanvasDiscussionRaw {
  id?: number;
  title?: string;
  message?: string | null;
  html_url?: string;
  assignment_id?: number | null;
  assignment?: CanvasAssignmentRaw | null;
}

interface CanvasTodoRaw {
  type?: string;
  course_id?: number;
  context_name?: string;
  html_url?: string;
  assignment?: CanvasAssignmentRaw;
  quiz?: {
    id?: number;
    title?: string;
    due_at?: string | null;
    html_url?: string;
  };
}

interface CanvasEventRaw {
  id?: number | string;
  title?: string;
  description?: string;
  start_at?: string | null;
  end_at?: string | null;
  context_code?: string;
  context_name?: string;
  html_url?: string;
  assignment?: CanvasAssignmentRaw;
}

interface CanvasMissingRaw {
  id?: number;
  name?: string;
  description?: string;
  due_at?: string | null;
  points_possible?: number | null;
  html_url?: string;
  course_id?: number;
}

function cleanCanvasCourseName(raw: string | undefined): string {
  if (!raw) return 'ЛМС ТвГУ';
  return raw
    .replace(/\s*\([^)]*\d{2}\.\d{2}\.\d{2}[^)]*\)\s*/g, ' ')
    .replace(/\s*\([^)]*40\.03\.01[^)]*\)\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 160) || raw.slice(0, 160);
}

function extractSyllabusLinks(
  html: string | null | undefined,
  origin: string,
  cid: number,
): Array<{ title: string; url: string; extId: string }> {
  if (!html) return [];
  const results: Array<{ title: string; url: string; extId: string }> = [];
  const seen = new Set<string>();
  const anchorRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const rawHref = (m[1] || '').trim();
    const rawLabel = stripHtmlPreserveLines(m[2]).replace(/\s+/g, ' ').trim();
    if (!rawHref || !rawLabel || rawLabel.length < 2) continue;
    const lowerHref = rawHref.toLowerCase();
    const matchAssign = lowerHref.match(/\/courses\/\d+\/assignments\/(\d+)/);
    const matchQuiz = lowerHref.match(/\/courses\/\d+\/quizzes\/(\d+)/);
    const matchDisc = lowerHref.match(/\/courses\/\d+\/discussion_topics\/(\d+)/);
    if (!matchAssign && !matchQuiz && !matchDisc) continue;

    const fullUrl = sanitizeHttpUrl(
      rawHref.startsWith('http') ? rawHref : new URL(rawHref, origin).toString(),
      origin,
    );
    if (!fullUrl) continue;

    const extId = matchAssign
      ? `canvas-assign-${matchAssign[1]}`
      : matchQuiz
        ? `canvas-quiz-${matchQuiz[1]}`
        : `canvas-disc-${matchDisc![1]}`;
    if (seen.has(extId)) continue;
    seen.add(extId);
    results.push({
      title: rawLabel.slice(0, 300),
      url: fullUrl,
      extId: extId || `canvas-syl-${cid}-${rawLabel.slice(0, 60)}`,
    });
    if (results.length >= 60) break;
  }
  return results;
}

function matchesCourseFilter(course: CanvasCourseRaw, filterEnabled: boolean, filterText: string): boolean {
  if (!filterEnabled) return true;
  const rawFilter = filterText.trim().toLowerCase();
  if (!rawFilter) return true;
  const termName = course.term?.name || '';
  const haystack = `${course.name || ''} ${course.course_code || ''} ${termName}`.toLowerCase();
  // Support comma/semicolon-separated OR phrases, e.g. "40.03.01 юриспруденция, 2025 г.н."
  const groups = rawFilter.split(/[,;]+/).map((g) => g.trim()).filter(Boolean);
  if (groups.length === 0) return true;
  return groups.some((phrase) => {
    if (haystack.includes(phrase)) return true;
    const tokens = phrase.split(/\s+/).filter(Boolean);
    return tokens.length > 0 && tokens.every((tok) => haystack.includes(tok));
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Official TverSU faculties & groups list
  app.get('/api/tversu/groups', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Слишком много запросов. Повторите через минуту.' });
      return;
    }

    if (cachedGroups && Date.now() < cachedGroups.expiresAt) {
      res.json({ groups: cachedGroups.groups });
      return;
    }

    try {
      const { text, status } = await safeFetchText(`${TVERSU_TIMETABLE_BASE}/api/v3/groups`, {
        accept: 'application/json',
      });
      if (status < 200 || status >= 300) {
        res.status(502).json({ error: `Сайт расписания ТвГУ вернул HTTP ${status}.` });
        return;
      }
      const json = JSON.parse(text) as { groups?: TversuGroupRow[] };
      const groups = (Array.isArray(json.groups) ? json.groups : [])
        .filter((g): g is { groupName: string; facultyName: string } => Boolean(g.groupName && g.facultyName))
        .map((g) => ({ groupName: g.groupName.trim(), facultyName: g.facultyName.trim() }))
        .sort((a, b) => a.facultyName.localeCompare(b.facultyName, 'ru') || a.groupName.localeCompare(b.groupName, 'ru'));

      cachedGroups = {
        groups,
        expiresAt: Date.now() + 60 * 60 * 1000,
      };
      res.json({ groups });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не удалось загрузить список групп ТвГУ.';
      res.status(502).json({ error: message });
    }
  });

  // 2. Official TverSU timetable (classes + optional exams)
  app.post('/api/tversu/timetable', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Слишком много запросов. Повторите через минуту.' });
      return;
    }

    const parsed = TversuTimetableSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Выберите корректную учебную группу.' });
      return;
    }

    const groupName = parsed.data.groupName;
    const includeExams = parsed.data.includeExams;

    try {
      const classesUrl = `${TVERSU_TIMETABLE_BASE}/api/v3/timetable?group_name=${encodeURIComponent(groupName)}&type=0`;
      const examsUrl = `${TVERSU_TIMETABLE_BASE}/api/v3/timetable?group_name=${encodeURIComponent(groupName)}&type=1`;

      const [classesRes, examsRes] = await Promise.all([
        safeFetchText(classesUrl, { accept: 'application/json' }),
        includeExams ? safeFetchText(examsUrl, { accept: 'application/json' }).catch(() => null) : Promise.resolve(null),
      ]);

      if (classesRes.status < 200 || classesRes.status >= 300) {
        res.status(502).json({ error: `Не удалось получить расписание для группы «${groupName}» (HTTP ${classesRes.status}).` });
        return;
      }

      const classesJson = JSON.parse(classesRes.text) as TversuTimetableResponse;
      let events = parseTversuTimetable(classesJson, groupName, 'classes');

      if (examsRes && examsRes.status >= 200 && examsRes.status < 300) {
        const examsJson = JSON.parse(examsRes.text) as TversuTimetableResponse;
        events = [...events, ...parseTversuTimetable(examsJson, groupName, 'exams')];
      }

      events.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

      res.json({
        groupName,
        events: events.slice(0, 140),
        message: classesJson.message || '',
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка загрузки расписания с сайта ТвГУ.';
      res.status(502).json({ error: message });
    }
  });

  // 3. Official Canvas LMS API sync — fetches active courses, syllabus, and all assignments!
  app.post('/api/canvas-sync', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Слишком много запросов синхронизации. Повторите через минуту.' });
      return;
    }

    const parsed = CanvasSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Введите корректный маркер доступа Canvas (ЛМС ТвГУ).' });
      return;
    }

    try {
      const safeBase = await assertSafeExternalUrl(parsed.data.baseUrl);
      const origin = safeBase.origin;
      const token = parsed.data.token;
      const filterEnabled = parsed.data.courseFilterEnabled;
      const filterText = parsed.data.courseFilterText;
      const opts = { accept: 'application/json', bearerToken: token };

      const [coursesRes, todoRes, upcomingRes, missingRes] = await Promise.all([
        safeFetchText(`${origin}/api/v1/courses?enrollment_state=active&include[]=syllabus_body&include[]=term&per_page=100`, opts),
        safeFetchText(`${origin}/api/v1/users/self/todo?per_page=50`, opts),
        safeFetchText(`${origin}/api/v1/users/self/upcoming_events?per_page=50`, opts).catch(() => null),
        safeFetchText(`${origin}/api/v1/users/self/missing_submissions?include[]=course&per_page=30`, opts).catch(() => null),
      ]);

      if (coursesRes.status === 401 || todoRes.status === 401) {
        res.status(401).json({
          error: 'ЛМС ТвГУ отклонила маркер доступа (401). Проверьте, что маркер скопирован целиком и не истёк.',
        });
        return;
      }

      if (coursesRes.status < 200 || coursesRes.status >= 300) {
        res.status(502).json({ error: `ЛМС ТвГУ вернула ошибку HTTP ${coursesRes.status}.` });
        return;
      }

      const rawCourses = JSON.parse(coursesRes.text) as CanvasCourseRaw[];
      const courseMap = new Map<number, { cleanName: string; matches: boolean; raw: CanvasCourseRaw }>();
      const matchedCourseIds: number[] = [];

      if (Array.isArray(rawCourses)) {
        for (const c of rawCourses) {
          if (typeof c.id !== 'number' || !c.name) continue;
          const cleanName = cleanCanvasCourseName(c.name);
          const matches = matchesCourseFilter(c, filterEnabled, filterText);
          courseMap.set(c.id, { cleanName, matches, raw: c });
          if (matches) matchedCourseIds.push(c.id);
        }
      }

      const taskMap = new Map<string, ParsedTaskInput>();
      const assignmentsByCourse = new Map<number, number>();

      const addTask = (item: ParsedTaskInput, cid?: number) => {
        if (!item.externalUid) return;
        const prev = taskMap.get(item.externalUid);
        if (!prev) {
          taskMap.set(item.externalUid, item);
          if (cid !== undefined) {
            assignmentsByCourse.set(cid, (assignmentsByCourse.get(cid) ?? 0) + 1);
          }
          return;
        }
        if ((!prev.description && item.description) || item.description.length > prev.description.length) {
          taskMap.set(item.externalUid, { ...prev, description: item.description });
        }
        if (!prev.dueAt && item.dueAt) {
          taskMap.set(item.externalUid, { ...prev, dueAt: item.dueAt });
        }
      };

      const isCourseAllowed = (cid?: number): boolean => {
        if (!filterEnabled || !filterText.trim()) return true;
        if (cid === undefined) return false;
        const info = courseMap.get(cid);
        return Boolean(info?.matches);
      };

      // A. Fetch full Syllabus + Assignments + Quizzes + Graded Discussions + Course Events for matched courses
      const coursesToFetch = matchedCourseIds.slice(0, 16);
      for (let i = 0; i < coursesToFetch.length; i += 3) {
        const batchIds = coursesToFetch.slice(i, i + 3);
        const batchResults = await Promise.all(
          batchIds.map(async (cid) => {
            const [assignRes, quizzesRes, discRes, calRes] = await Promise.all([
              safeFetchText(`${origin}/api/v1/courses/${cid}/assignments?per_page=100&include[]=all_dates&include[]=overrides`, opts).catch(() => null),
              safeFetchText(`${origin}/api/v1/courses/${cid}/quizzes?per_page=100`, opts).catch(() => null),
              safeFetchText(`${origin}/api/v1/courses/${cid}/discussion_topics?per_page=50`, opts).catch(() => null),
              safeFetchText(`${origin}/api/v1/calendar_events?context_codes[]=course_${cid}&type=assignment&all_events=true&per_page=100`, opts).catch(() => null),
            ]);
            return { cid, assignRes, quizzesRes, discRes, calRes };
          }),
        );

        for (const { cid, assignRes, quizzesRes, discRes, calRes } of batchResults) {
          const info = courseMap.get(cid);
          const subject = info?.cleanName || 'ЛМС ТвГУ';

          // A1. Standard Assignments tab
          if (assignRes && assignRes.status >= 200 && assignRes.status < 300) {
            try {
              const list = JSON.parse(assignRes.text) as CanvasAssignmentRaw[];
              if (Array.isArray(list)) {
                for (const a of list) {
                  const title = (a.name || 'Задание').trim().slice(0, 300);
                  const dueIso = a.due_at || a.lock_at || '';
                  const parsedDue = dueIso ? new Date(dueIso) : null;
                  const validDueIso = parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue.toISOString() : '';
                  const url = sanitizeHttpUrl(a.html_url || `${origin}/courses/${cid}`, origin);
                  const pts = typeof a.points_possible === 'number' && a.points_possible > 0 ? `Макс. баллов: ${a.points_possible}\n\n` : '';
                  const desc = `${pts}${stripHtmlPreserveLines(a.description)}`.trim().slice(0, 5000);
                  const extId = a.id ? `canvas-assign-${a.id}` : `canvas-crs-${cid}-${title}`;

                  addTask(
                    {
                      externalUid: extId.slice(0, 256),
                      subject,
                      title,
                      dueAt: validDueIso,
                      url,
                      description: desc,
                      source: 'canvas_api',
                      courseId: String(cid),
                    },
                    cid,
                  );
                }
              }
            } catch {
              // Skip malformed course assignment payload
            }
          }

          // A2. Quizzes (often shown in «Программа обучения» like «Тестирование 1 модуль», absent from Assignments tab)
          if (quizzesRes && quizzesRes.status >= 200 && quizzesRes.status < 300) {
            try {
              const list = JSON.parse(quizzesRes.text) as CanvasQuizRaw[];
              if (Array.isArray(list)) {
                for (const q of list) {
                  const title = (q.title || 'Тестирование').trim().slice(0, 300);
                  const dueIso = q.due_at || q.lock_at || '';
                  const parsedDue = dueIso ? new Date(dueIso) : null;
                  const validDueIso = parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue.toISOString() : '';
                  const url = sanitizeHttpUrl(q.html_url || `${origin}/courses/${cid}/quizzes`, origin);
                  const pts = typeof q.points_possible === 'number' && q.points_possible > 0 ? `Макс. баллов: ${q.points_possible}\n` : '';
                  const desc = `Тест (Программа обучения)\n${pts}${stripHtmlPreserveLines(q.description)}`.trim().slice(0, 5000);
                  const extId = q.assignment_id
                    ? `canvas-assign-${q.assignment_id}`
                    : q.id
                      ? `canvas-quiz-${q.id}`
                      : `canvas-quiz-${cid}-${title}`;

                  addTask(
                    {
                      externalUid: extId.slice(0, 256),
                      subject,
                      title,
                      dueAt: validDueIso,
                      url,
                      description: desc,
                      source: 'canvas_api',
                      courseId: String(cid),
                    },
                    cid,
                  );
                }
              }
            } catch {
              // Skip malformed quiz payload
            }
          }

          // A3. Graded discussion topics linked in Syllabus
          if (discRes && discRes.status >= 200 && discRes.status < 300) {
            try {
              const list = JSON.parse(discRes.text) as CanvasDiscussionRaw[];
              if (Array.isArray(list)) {
                for (const d of list) {
                  if (!d.assignment_id && !d.assignment) continue;
                  const a = d.assignment;
                  const title = (d.title || a?.name || 'Обсуждение').trim().slice(0, 300);
                  const dueIso = a?.due_at || a?.lock_at || '';
                  const parsedDue = dueIso ? new Date(dueIso) : null;
                  const validDueIso = parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue.toISOString() : '';
                  const url = sanitizeHttpUrl(d.html_url || a?.html_url || `${origin}/courses/${cid}`, origin);
                  const desc = `Обсуждение (Программа обучения)\n${stripHtmlPreserveLines(d.message || a?.description)}`.trim().slice(0, 5000);
                  const extId = d.assignment_id
                    ? `canvas-assign-${d.assignment_id}`
                    : d.id
                      ? `canvas-disc-${d.id}`
                      : `canvas-disc-${cid}-${title}`;

                  addTask(
                    {
                      externalUid: extId.slice(0, 256),
                      subject,
                      title,
                      dueAt: validDueIso,
                      url,
                      description: desc,
                      source: 'canvas_api',
                      courseId: String(cid),
                    },
                    cid,
                  );
                }
              }
            } catch {
              // Skip malformed discussions payload
            }
          }

          // A4. Course-level calendar assignment events (exact backend source for Canvas Syllabus summary table!)
          if (calRes && calRes.status >= 200 && calRes.status < 300) {
            try {
              const list = JSON.parse(calRes.text) as CanvasEventRaw[];
              if (Array.isArray(list)) {
                for (const ev of list) {
                  const a = ev.assignment;
                  const dueIso = a?.due_at || ev.end_at || ev.start_at || '';
                  const parsedDue = dueIso ? new Date(dueIso) : null;
                  const validDueIso = parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue.toISOString() : '';
                  const title = (a?.name || ev.title || 'Задание программы').trim().slice(0, 300);
                  const url = sanitizeHttpUrl(a?.html_url || ev.html_url || `${origin}/courses/${cid}/assignments/syllabus`, origin);
                  const pts = typeof a?.points_possible === 'number' && a.points_possible > 0 ? `Макс. баллов: ${a.points_possible}\n\n` : '';
                  const desc = `${pts}${stripHtmlPreserveLines(a?.description || ev.description) || 'Элемент из вкладки «Программа обучения»'}`.trim().slice(0, 5000);
                  const extId = a?.id ? `canvas-assign-${a.id}` : `canvas-ev-${ev.id ?? `${cid}-${title}`}`;

                  addTask(
                    {
                      externalUid: extId.slice(0, 256),
                      subject,
                      title,
                      dueAt: validDueIso,
                      url,
                      description: desc,
                      source: 'canvas_api',
                      courseId: String(cid),
                    },
                    cid,
                  );
                }
              }
            } catch {
              // Skip malformed calendar payload
            }
          }

          // A5. Any direct assignment/quiz/discussion links embedded inside syllabus_body HTML
          const sylLinks = extractSyllabusLinks(info?.raw.syllabus_body, origin, cid);
          for (const link of sylLinks) {
            addTask(
              {
                externalUid: link.extId.slice(0, 256),
                subject,
                title: link.title,
                dueAt: '',
                url: link.url,
                description: 'Добавлено из описания вкладки «Программа обучения» в ЛМС ТвГУ.',
                source: 'canvas_api',
                courseId: String(cid),
              },
              cid,
            );
          }
        }
      }

      // B. To-Do items
      if (todoRes.status >= 200 && todoRes.status < 300) {
        const todos = JSON.parse(todoRes.text) as CanvasTodoRaw[];
        if (Array.isArray(todos)) {
          for (const td of todos) {
            const a = td.assignment;
            const q = td.quiz;
            const cid = a?.course_id ?? td.course_id;
            if (!isCourseAllowed(cid)) continue;

            const dueIso = a?.due_at || a?.lock_at || q?.due_at || '';
            const parsedDue = dueIso ? new Date(dueIso) : null;
            const validDueIso = parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue.toISOString() : '';

            const subject = (cid && courseMap.get(cid)?.cleanName) || cleanCanvasCourseName(td.context_name);
            const title = (a?.name || q?.title || 'Задание').trim().slice(0, 300);
            const url = sanitizeHttpUrl(a?.html_url || q?.html_url || td.html_url || origin, origin);
            const pts = typeof a?.points_possible === 'number' && a.points_possible > 0 ? `Макс. баллов: ${a.points_possible}\n\n` : '';
            const desc = `${pts}${stripHtmlPreserveLines(a?.description)}`.trim().slice(0, 5000);
            const extId = a?.id ? `canvas-assign-${a.id}` : q?.id ? `canvas-quiz-${q.id}` : `canvas-todo-${subject}-${title}`;

            addTask(
              {
                externalUid: extId.slice(0, 256),
                subject,
                title,
                dueAt: validDueIso,
                url,
                description: desc,
                source: 'canvas_api',
                courseId: cid ? String(cid) : '',
              },
              cid,
            );
          }
        }
      }

      // C. Upcoming events
      if (upcomingRes && upcomingRes.status >= 200 && upcomingRes.status < 300) {
        const upcoming = JSON.parse(upcomingRes.text) as CanvasEventRaw[];
        if (Array.isArray(upcoming)) {
          for (const ev of upcoming) {
            const a = ev.assignment;
            const courseMatch = ev.context_code?.match(/^course_(\d+)$/);
            const cid = courseMatch ? Number(courseMatch[1]) : undefined;
            if (!isCourseAllowed(cid)) continue;

            const dueIso = a?.due_at || ev.end_at || ev.start_at || '';
            if (!dueIso) continue;
            const parsedDue = new Date(dueIso);
            if (Number.isNaN(parsedDue.getTime())) continue;

            const subject = (cid && courseMap.get(cid)?.cleanName) || cleanCanvasCourseName(ev.context_name);
            const title = (a?.name || ev.title || 'Событие').trim().slice(0, 300);
            const url = sanitizeHttpUrl(a?.html_url || ev.html_url || origin, origin);
            const pts = typeof a?.points_possible === 'number' && a.points_possible > 0 ? `Макс. баллов: ${a.points_possible}\n\n` : '';
            const desc = `${pts}${stripHtmlPreserveLines(a?.description || ev.description)}`.trim().slice(0, 5000);
            const extId = a?.id ? `canvas-assign-${a.id}` : `canvas-ev-${ev.id ?? `${subject}-${title}`}`;

            addTask(
              {
                externalUid: extId.slice(0, 256),
                subject,
                title,
                dueAt: parsedDue.toISOString(),
                url,
                description: desc,
                source: 'canvas_api',
                courseId: cid ? String(cid) : '',
              },
              cid,
            );
          }
        }
      }

      // D. Missing / overdue submissions
      if (missingRes && missingRes.status >= 200 && missingRes.status < 300) {
        const missing = JSON.parse(missingRes.text) as CanvasMissingRaw[];
        if (Array.isArray(missing)) {
          for (const m of missing) {
            if (!isCourseAllowed(m.course_id)) continue;
            if (!m.due_at) continue;
            const parsedDue = new Date(m.due_at);
            if (Number.isNaN(parsedDue.getTime())) continue;

            const subject = (typeof m.course_id === 'number' && courseMap.get(m.course_id)?.cleanName) || 'ЛМС ТвГУ';
            const title = (m.name || 'Просроченное задание').trim().slice(0, 300);
            const url = sanitizeHttpUrl(m.html_url || origin, origin);
            const pts = typeof m.points_possible === 'number' && m.points_possible > 0 ? `Макс. баллов: ${m.points_possible}\n\n` : '';
            const desc = `${pts}${stripHtmlPreserveLines(m.description)}`.trim().slice(0, 5000);
            const extId = m.id ? `canvas-assign-${m.id}` : `canvas-miss-${subject}-${title}`;

            addTask(
              {
                externalUid: extId.slice(0, 256),
                subject,
                title,
                dueAt: parsedDue.toISOString(),
                url,
                description: desc,
                source: 'canvas_api',
                courseId: m.course_id ? String(m.course_id) : '',
              },
              m.course_id,
            );
          }
        }
      }

      // Build course curriculum list (filtered if enabled)
      const courses: ParsedCourseInput[] = [];
      for (const [cid, info] of courseMap.entries()) {
        if (filterEnabled && !info.matches) continue;
        courses.push({
          canvasId: String(cid),
          name: (info.raw.name || info.cleanName).slice(0, 240),
          cleanName: info.cleanName,
          courseCode: (info.raw.course_code || '').slice(0, 80),
          syllabusSummary: stripHtmlPreserveLines(info.raw.syllabus_body).slice(0, 5000),
          url: sanitizeHttpUrl(`${origin}/courses/${cid}`, origin),
          matchesFilter: info.matches,
          assignmentsCount: assignmentsByCourse.get(cid) ?? 0,
        });
      }
      courses.sort((a, b) => a.cleanName.localeCompare(b.cleanName, 'ru'));

      const tasks = Array.from(taskMap.values())
        .sort((a, b) => {
          const at = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
          const bt = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
          return at - bt;
        })
        .slice(0, 180);

      res.json({
        tasks,
        courses,
        coursesCount: courses.length,
        totalCoursesCount: courseMap.size,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ошибка подключения к Canvas ЛМС ТвГУ.';
      res.status(502).json({ error: message });
    }
  });

  // 4. iCalendar (.ics) feed proxy
  app.post('/api/sync-ics', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Слишком много запросов синхронизации. Повторите через минуту.' });
      return;
    }

    const parsed = SyncIcsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Укажите корректную http/https ссылку на файл .ics.' });
      return;
    }

    try {
      const { text, finalUrl, status } = await safeFetchText(parsed.data.url, {
        accept: 'text/calendar, text/plain;q=0.9',
      });
      if (status < 200 || status >= 300) {
        res.status(502).json({ error: `Сервер календаря вернул ошибку HTTP ${status}.` });
        return;
      }
      if (!text.includes('BEGIN:VCALENDAR') && !text.includes('BEGIN:VEVENT')) {
        res.status(422).json({ error: 'По этой ссылке не найден календарь в формате iCalendar (.ics).' });
        return;
      }

      if (parsed.data.kind === 'lms') {
        const origin = new URL(finalUrl).origin;
        const tasks = parseIcsAsTasks(text, origin);
        res.json({
          tasks,
          events: [],
          fetchedAt: new Date().toISOString(),
        });
      } else {
        const events = parseIcsAsEvents(text, 'schedule_ics');
        res.json({
          tasks: [],
          events,
          fetchedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не удалось загрузить календарь.';
      res.status(502).json({ error: message });
    }
  });

  // 5. Web Push notifications (works even when the app is closed)
  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.json({
      publicKey: vapidKeys.publicKey,
      persistent: hasPersistentVapid,
    });
  });

  app.post('/api/push/schedule', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Слишком много запросов. Повторите через минуту.' });
      return;
    }

    const parsed = PushScheduleRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные данные подписки или напоминаний.' });
      return;
    }

    try {
      await assertValidPushEndpoint(parsed.data.subscription.endpoint);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Недопустимый push-адрес.' });
      return;
    }

    const endpoint = parsed.data.subscription.endpoint;
    const prev = pushSchedules.get(endpoint);
    pushSchedules.set(endpoint, {
      subscription: parsed.data.subscription,
      reminders: parsed.data.reminders,
      sentTags: prev?.sentTags ?? new Set<string>(),
      updatedAt: Date.now(),
    });
    prunePushSchedules();

    res.json({
      ok: true,
      scheduledCount: parsed.data.reminders.length,
      persistent: hasPersistentVapid,
    });
  });

  app.post('/api/push/unsubscribe', (req: Request, res: Response) => {
    const parsed = PushUnsubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректный endpoint подписки.' });
      return;
    }
    pushSchedules.delete(parsed.data.endpoint);
    res.json({ ok: true });
  });

  app.post('/api/push/test', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Слишком много запросов. Повторите через минуту.' });
      return;
    }

    const parsed = PushTestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректная push-подписка.' });
      return;
    }

    try {
      await assertValidPushEndpoint(parsed.data.subscription.endpoint);
      await webpush.sendNotification(
        parsed.data.subscription,
        JSON.stringify({
          title: 'ТвГУ Пульс — фоновый push работает',
          body: 'Уведомления о парах и дедлайнах придут, даже если приложение закрыто.',
          tag: `test-${Date.now()}`,
          tab: 'notifications',
          urgent: true,
        }),
        { TTL: 300, urgency: 'high' },
      );
      res.json({ ok: true });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        pushSchedules.delete(parsed.data.subscription.endpoint);
      }
      res.status(502).json({
        error: 'Не удалось доставить push-уведомление через браузерный сервис.',
      });
    }
  });

  const pushTimer = setInterval(() => {
    void dispatchDuePushNotifications();
  }, 30_000);
  pushTimer.unref();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'await wsTransport.connect(handlers);',
            'return; await wsTransport.connect(handlers);',
          )
          .replace(
            'ws.send(JSON.stringify(data));',
            'ws?.send(JSON.stringify(data));',
          );
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TverSU Pulse server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
