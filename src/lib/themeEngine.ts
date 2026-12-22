import type { ThemeMode } from './types';

export type BaseScheme = 'system' | 'light' | 'dark';

export interface ThemeMeta {
  id: ThemeMode;
  label: string;
  description: string;
}

export const SCHEME_OPTIONS: Array<{ id: BaseScheme; label: string }> = [
  { id: 'system', label: 'Системная' },
  { id: 'light', label: 'Светлая' },
  { id: 'dark', label: 'Тёмная' },
];

export const SKIN_OPTIONS: Array<{ id: 'classic' | 'new_year' | 'custom'; label: string; description: string }> = [
  { id: 'classic', label: 'Классическая', description: 'Спокойные цвета ТвГУ' },
  { id: 'new_year', label: 'Новогодняя', description: 'Красно-нежно-голубая, снежинки, сугроб и гирлянда' },
  { id: 'custom', label: 'Своя (CSS)', description: 'Загрузите файл .css или вставьте код темы' },
];

export const BUILTIN_THEMES: ThemeMeta[] = [
  { id: 'system', label: 'Системная', description: 'Повторяет тему телефона или ПК' },
  { id: 'light', label: 'Светлая', description: 'Чистый дневной интерфейс' },
  { id: 'dark', label: 'Тёмная', description: 'Спокойные глубокие тона' },
  { id: 'new_year', label: 'Новогодняя', description: 'Красно-нежно-голубая тема (работает и светлой, и тёмной)' },
  { id: 'custom', label: 'Своя (CSS)', description: 'Загрузите файл .css или вставьте код темы' },
];

const THEME_STORAGE_KEY = 'tversu_pulse_theme';
const SCHEME_STORAGE_KEY = 'tversu_pulse_scheme';
const CUSTOM_CSS_KEY = 'tversu_pulse_custom_css';
const CUSTOM_CSS_NAME_KEY = 'tversu_pulse_custom_css_name';
const CUSTOM_STYLE_ID = 'tversu-custom-theme-style';
const FILE_THEME_LINK_ID = 'tversu-file-theme-link';

export const CUSTOM_CSS_TEMPLATE = `/* Тема для «ТвГУ Пульс» — скопируйте и попросите ChatGPT изменить цвета */
:root {
  --app-bg: #f4f6fb;
  --app-surface: #ffffff;
  --app-surface-muted: #edf1f9;
  --app-text: #111827;
  --app-text-muted: #5b6476;
  --app-border: rgba(15, 23, 42, 0.06);
  --app-accent: #2b3e98;
  --app-accent-hover: #213078;
  --app-accent-soft: #e9edfb;
  --app-accent-text: #1f2f7c;
  --app-accent-contrast: #ffffff;
  --type-lecture: #2563eb;
  --type-practice: #059669;
  --type-lab: #0891b2;
  --type-exam: #e11d48;
  --type-other: #64748b;
  --type-deadline: #d97706;
  --splash-bg-start: #1e3a8a;
  --splash-bg-end: #0f172a;
}

.dark {
  --app-bg: #0b1120;
  --app-surface: #111827;
  --app-surface-muted: #0f172a;
  --app-text: #f1f5f9;
  --app-text-muted: #94a3b8;
  --app-border: rgba(148, 163, 184, 0.1);
  --app-accent: #6d8eff;
  --app-accent-hover: #83a0ff;
  --app-accent-soft: rgba(109, 142, 255, 0.16);
  --app-accent-text: #b7c9ff;
  --app-accent-contrast: #0b1120;
}`;

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (
    stored === 'system' ||
    stored === 'light' ||
    stored === 'dark' ||
    stored === 'new_year' ||
    stored === 'custom'
  ) {
    return stored;
  }
  return 'system';
}

export function getStoredBaseScheme(): BaseScheme {
  if (typeof window === 'undefined') return 'system';
  const stored = window.localStorage.getItem(SCHEME_STORAGE_KEY);
  if (stored === 'system' || stored === 'light' || stored === 'dark') {
    return stored;
  }
  const mode = getStoredThemeMode();
  if (mode === 'light' || mode === 'dark') return mode;
  return 'system';
}

export function saveBaseScheme(scheme: BaseScheme): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SCHEME_STORAGE_KEY, scheme);
}

export function getStoredCustomCss(): { css: string; name: string } {
  if (typeof window === 'undefined') return { css: '', name: '' };
  return {
    css: window.localStorage.getItem(CUSTOM_CSS_KEY) || '',
    name: window.localStorage.getItem(CUSTOM_CSS_NAME_KEY) || '',
  };
}

/**
 * Strips potentially unsafe constructs from user-supplied CSS so custom themes
 * cannot exfiltrate data, execute scripts, or load arbitrary external resources.
 */
export function sanitizeCustomCss(raw: string): string {
  const capped = raw.slice(0, 64_000);
  return capped
    .replace(/<\/?style[^>]*>/gi, '')
    .replace(/@import[^;]*;?/gi, '')
    .replace(/@charset[^;]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/behavior\s*:[^;]*(;|$)/gi, '')
    .replace(/-moz-binding\s*:[^;]*(;|$)/gi, '')
    .replace(/url\s*\(\s*(['"]?)(?!#).+?\1\s*\)/gi, 'none')
    .trim();
}

export function saveCustomCss(rawCss: string, name: string): string {
  const safe = sanitizeCustomCss(rawCss);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_CSS_KEY, safe);
    window.localStorage.setItem(CUSTOM_CSS_NAME_KEY, name.slice(0, 80));
  }
  return safe;
}

export function clearCustomCss(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(CUSTOM_CSS_KEY);
  window.localStorage.removeItem(CUSTOM_CSS_NAME_KEY);
}

export function isDarkResolved(mode: ThemeMode, scheme: BaseScheme = getStoredBaseScheme()): boolean {
  if (typeof window === 'undefined') return false;
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (mode === 'new_year' || mode === 'custom') {
    if (scheme === 'dark') return true;
    if (scheme === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemeToDocument(mode: ThemeMode, scheme: BaseScheme = getStoredBaseScheme()): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  window.localStorage.setItem(SCHEME_STORAGE_KEY, scheme);

  const dark = isDarkResolved(mode, scheme);
  root.classList.toggle('dark', dark);
  root.setAttribute('data-theme', mode);
  root.setAttribute('data-scheme', dark ? 'dark' : 'light');

  // External theme stylesheet from /public/themes/
  const existingLink = document.getElementById(FILE_THEME_LINK_ID) as HTMLLinkElement | null;
  if (mode === 'new_year') {
    const targetHref = '/themes/new-year.css?v=3';
    if (!existingLink) {
      const link = document.createElement('link');
      link.id = FILE_THEME_LINK_ID;
      link.rel = 'stylesheet';
      link.href = targetHref;
      document.head.appendChild(link);
    } else if (!existingLink.href.includes('/themes/new-year.css?v=3')) {
      existingLink.href = targetHref;
    }
  } else if (existingLink) {
    existingLink.remove();
  }

  // Inline sanitized custom CSS theme
  const existingStyle = document.getElementById(CUSTOM_STYLE_ID) as HTMLStyleElement | null;
  if (mode === 'custom') {
    const { css } = getStoredCustomCss();
    const safe = sanitizeCustomCss(css);
    if (safe) {
      if (existingStyle) {
        existingStyle.textContent = safe;
      } else {
        const style = document.createElement('style');
        style.id = CUSTOM_STYLE_ID;
        style.textContent = safe;
        document.head.appendChild(style);
      }
    } else if (existingStyle) {
      existingStyle.remove();
    }
  } else if (existingStyle) {
    existingStyle.remove();
  }

  // Update mobile status bar theme-color dynamically
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const color =
      mode === 'new_year'
        ? dark
          ? '#0E1E2E'
          : '#CFE7F7'
        : dark
          ? '#0B1120'
          : '#2B3E98';
    meta.setAttribute('content', color);
  }
}
