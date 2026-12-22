import type { EventType, ParsedEventInput, ParsedTaskInput } from './types';

function unfoldIcsLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const unfolded: string[] = [];
  for (const line of lines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.trim().length > 0) {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function sanitizeHttpUrl(raw: string | undefined | null, fallback = ''): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 1024);
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function extractFirstUrl(text: string): string {
  const match = text.match(/https?:\/\/[^\s<>")]+/i);
  return match ? sanitizeHttpUrl(match[0]) : '';
}

function parseIcsDate(rawValue: string, params: string): { iso: string; isDateOnly: boolean } | null {
  const value = rawValue.trim();
  const isDateOnly = /VALUE=DATE\b/i.test(params) || /^\d{8}$/.test(value);

  // YYYYMMDD
  if (isDateOnly && /^\d{8}$/.test(value)) {
    const y = Number(value.slice(0, 4));
    const m = Number(value.slice(4, 6)) - 1;
    const d = Number(value.slice(6, 8));
    const date = new Date(y, m, d, 23, 59, 0);
    if (Number.isNaN(date.getTime())) return null;
    return { iso: date.toISOString(), isDateOnly: true };
  }

  // YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS
  const dtMatch = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (dtMatch) {
    const y = Number(dtMatch[1]);
    const mo = Number(dtMatch[2]) - 1;
    const d = Number(dtMatch[3]);
    const h = Number(dtMatch[4]);
    const mi = Number(dtMatch[5]);
    const s = Number(dtMatch[6] || '0');
    const isUtc = Boolean(dtMatch[7]);

    const tzMatch = params.match(/TZID=([^;:]+)/i);
    if (isUtc) {
      return { iso: new Date(Date.UTC(y, mo, d, h, mi, s)).toISOString(), isDateOnly: false };
    }
    if (tzMatch && /Moscow|Europe\/Moscow/i.test(tzMatch[1])) {
      // Moscow / Tver is UTC+3 year-round
      return { iso: new Date(Date.UTC(y, mo, d, h - 3, mi, s)).toISOString(), isDateOnly: false };
    }
    // Interpret floating time in Moscow/Tver (UTC+3) by default for TverSU feeds
    const localDate = new Date(y, mo, d, h, mi, s);
    return { iso: localDate.toISOString(), isDateOnly: false };
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return { iso: parsed.toISOString(), isDateOnly: false };
}

function detectEventType(text: string): EventType {
  const lower = text.toLowerCase();
  if (/экзамен|зач[её]т|коллоквиум|exam|контрольн/.test(lower)) return 'exam';
  if (/лабораторн|\bлаб\b|\blab\b/.test(lower)) return 'lab';
  if (/практик|семинар|\bпр\b|\bсем\b|practice/.test(lower)) return 'practice';
  if (/лекци|\bлек\b|lecture/.test(lower)) return 'lecture';
  return 'other';
}

function cleanMoodleSubject(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim()
    .slice(0, 160);
}

function extractTeacher(description: string): string {
  const patterns = [
    /преподаватель[:\s-]+([^\n;,]{3,80})/i,
    /лектор[:\s-]+([^\n;,]{3,80})/i,
    /teacher[:\s-]+([^\n;,]{3,80})/i,
  ];
  for (const p of patterns) {
    const m = description.match(p);
    if (m?.[1]) return m[1].trim().slice(0, 120);
  }
  return '';
}

function splitSubjectAndTitle(summary: string, categories: string): { subject: string; title: string } {
  const cat = cleanMoodleSubject(categories.split(',')[0] || '');
  const cleanSummary = summary.trim();

  if (cat) {
    return {
      subject: cat.slice(0, 160),
      title: cleanSummary.slice(0, 300) || cat.slice(0, 300),
    };
  }

  // Common Moodle/TverSU formats: "Предмет: Задание" or "Предмет — Задание" or "[Предмет] Задание"
  const bracketMatch = cleanSummary.match(/^\[([^\]]{2,80})\]\s*(.+)$/);
  if (bracketMatch) {
    return {
      subject: bracketMatch[1].trim().slice(0, 160),
      title: bracketMatch[2].trim().slice(0, 300),
    };
  }

  const sepMatch = cleanSummary.match(/^([^:—–]{3,90})[:—–]\s+(.+)$/);
  if (sepMatch) {
    return {
      subject: sepMatch[1].trim().slice(0, 160),
      title: sepMatch[2].trim().slice(0, 300),
    };
  }

  return {
    subject: 'Общий курс',
    title: cleanSummary.slice(0, 300) || 'Событие',
  };
}

interface RawVEvent {
  uid: string;
  summary: string;
  description: string;
  location: string;
  url: string;
  categories: string;
  dtStart: { value: string; params: string } | null;
  dtEnd: { value: string; params: string } | null;
}

function parseVEvents(icsText: string): RawVEvent[] {
  const lines = unfoldIcsLines(icsText);
  const events: RawVEvent[] = [];
  let current: RawVEvent | null = null;

  for (const line of lines) {
    if (line.startsWith('BEGIN:VEVENT')) {
      current = {
        uid: '',
        summary: '',
        description: '',
        location: '',
        url: '',
        categories: '',
        dtStart: null,
        dtEnd: null,
      };
      continue;
    }
    if (line.startsWith('END:VEVENT')) {
      if (current && current.dtStart) {
        events.push(current);
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx);
    const valPart = line.slice(colonIdx + 1);
    const semiIdx = keyPart.indexOf(';');
    const propName = (semiIdx === -1 ? keyPart : keyPart.slice(0, semiIdx)).toUpperCase();
    const params = semiIdx === -1 ? '' : keyPart.slice(semiIdx + 1);

    switch (propName) {
      case 'UID':
        current.uid = valPart.trim().slice(0, 256);
        break;
      case 'SUMMARY':
        current.summary = unescapeIcsText(valPart);
        break;
      case 'DESCRIPTION':
        current.description = unescapeIcsText(valPart);
        break;
      case 'LOCATION':
        current.location = unescapeIcsText(valPart);
        break;
      case 'URL':
        current.url = sanitizeHttpUrl(valPart);
        break;
      case 'CATEGORIES':
        current.categories = unescapeIcsText(valPart);
        break;
      case 'DTSTART':
        current.dtStart = { value: valPart, params };
        break;
      case 'DTEND':
        current.dtEnd = { value: valPart, params };
        break;
      default:
        break;
    }
  }

  return events;
}

function buildFallbackUid(prefix: string, title: string, iso: string, idx: number): string {
  const seed = `${prefix}-${iso}-${title}-${idx}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
  }
  return `${prefix}-${Math.abs(hash).toString(36)}-${idx}`;
}

export function parseIcsAsTasks(icsText: string, defaultBaseUrl = 'https://lms.tversu.ru'): ParsedTaskInput[] {
  const rawEvents = parseVEvents(icsText);
  const results: ParsedTaskInput[] = [];

  rawEvents.forEach((ev, idx) => {
    if (!ev.dtStart) return;
    const start = parseIcsDate(ev.dtStart.value, ev.dtStart.params);
    if (!start) return;

    const dueIso = ev.dtEnd
      ? parseIcsDate(ev.dtEnd.value, ev.dtEnd.params)?.iso || start.iso
      : start.iso;

    const { subject, title } = splitSubjectAndTitle(ev.summary, ev.categories);
    const extractedUrl = ev.url || extractFirstUrl(ev.description) || sanitizeHttpUrl(defaultBaseUrl);
    const cleanUid = (ev.uid || buildFallbackUid('ics-task', title, dueIso, idx)).slice(0, 256);

    results.push({
      externalUid: cleanUid,
      subject: subject || 'ЛМС ТвГУ',
      title: title || 'Задание',
      dueAt: dueIso.slice(0, 40),
      url: extractedUrl.slice(0, 1024),
      description: ev.description.slice(0, 1000),
      source: 'lms_ics',
    });
  });

  // Sort nearest deadline first, cap to 100 items
  return results
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
    .slice(0, 100);
}

export function parseIcsAsEvents(icsText: string, source: 'schedule_ics' | 'lms_ics' = 'schedule_ics'): ParsedEventInput[] {
  const rawEvents = parseVEvents(icsText);
  const results: ParsedEventInput[] = [];

  rawEvents.forEach((ev, idx) => {
    if (!ev.dtStart) return;
    const start = parseIcsDate(ev.dtStart.value, ev.dtStart.params);
    if (!start) return;

    let endIso = '';
    if (ev.dtEnd) {
      endIso = parseIcsDate(ev.dtEnd.value, ev.dtEnd.params)?.iso || '';
    }
    if (!endIso) {
      // Standard Russian university class duration: 95 minutes (1h 35m)
      endIso = new Date(new Date(start.iso).getTime() + 95 * 60 * 1000).toISOString();
    }

    const { subject, title } = splitSubjectAndTitle(ev.summary, ev.categories);
    const eventType = detectEventType(`${ev.summary} ${ev.description} ${ev.categories}`);
    const teacher = extractTeacher(ev.description);
    const url = ev.url || extractFirstUrl(ev.description);
    const cleanUid = (ev.uid || buildFallbackUid('ics-ev', title, start.iso, idx)).slice(0, 256);

    results.push({
      externalUid: cleanUid,
      subject: subject || 'Расписание ТвГУ',
      title: (title || subject || 'Занятие').slice(0, 240),
      startAt: start.iso.slice(0, 40),
      endAt: endIso.slice(0, 40),
      location: ev.location.slice(0, 160),
      teacher,
      eventType,
      url: url.slice(0, 1024),
      source,
    });
  });

  return results
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, 150);
}
