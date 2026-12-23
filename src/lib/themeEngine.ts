import type { ThemeMode } from './types';

export type BaseScheme = 'system' | 'light' | 'dark';

export interface ThemeMeta {
  id: ThemeMode;
  label: string;
  description: string;
}

export interface ThemePalette {
  bg: string;
  surface: string;
  accent: string;
  accentSoft: string;
  text: string;
  darkBg?: string;
  darkAccent?: string;
}

export interface SavedCustomTheme {
  id: string;
  name: string;
  css: string;
  palette: ThemePalette;
  updatedAt: number;
}

export const SCHEME_OPTIONS: Array<{ id: BaseScheme; label: string }> = [
  { id: 'system', label: 'Системная' },
  { id: 'light', label: 'Светлая' },
  { id: 'dark', label: 'Тёмная' },
];

export const SKIN_OPTIONS: Array<{ id: 'classic' | 'new_year' | 'custom'; label: string; description: string }> = [
  { id: 'classic', label: 'Классическая', description: 'Спокойные цвета ТвГУ' },
  { id: 'new_year', label: 'Новогодняя', description: 'Красно-нежно-голубая, снежинки, сугроб и гирлянда' },
  { id: 'custom', label: 'Своя (CSS)', description: 'Папка ваших сохранённых тем с авто-иконками' },
];

export const BUILTIN_THEMES: ThemeMeta[] = [
  { id: 'system', label: 'Системная', description: 'Повторяет тему телефона или ПК' },
  { id: 'light', label: 'Светлая', description: 'Чистый дневной интерфейс' },
  { id: 'dark', label: 'Тёмная', description: 'Спокойные глубокие тона' },
  { id: 'new_year', label: 'Новогодняя', description: 'Красно-нежно-голубая тема (работает и светлой, и тёмной)' },
  { id: 'custom', label: 'Своя (CSS)', description: 'Папка ваших сохранённых тем' },
];

const THEME_STORAGE_KEY = 'tversu_pulse_theme';
const SCHEME_STORAGE_KEY = 'tversu_pulse_scheme';
const CUSTOM_CSS_KEY = 'tversu_pulse_custom_css';
const CUSTOM_CSS_NAME_KEY = 'tversu_pulse_custom_css_name';
const CUSTOM_THEMES_KEY = 'tversu_pulse_custom_themes';
const ACTIVE_CUSTOM_THEME_ID_KEY = 'tversu_pulse_active_custom_theme_id';
const CUSTOM_STYLE_ID = 'tversu-custom-theme-style';
const FILE_THEME_LINK_ID = 'tversu-file-theme-link';
const MAX_SAVED_THEMES = 25;

export const CUSTOM_CSS_TEMPLATE = `/* Тема для «ТвГУ Пульс» — скопируйте и попросите изменить цвета */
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

function pickCssVar(block: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\s*:\\s*([^;}\\n]+)`, 'i');
  const match = block.match(re);
  if (!match) return undefined;
  const val = match[1].trim();
  if (/^(#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))$/i.test(val)) {
    return val;
  }
  return undefined;
}

/**
 * Extracts a miniature preview palette from user-supplied CSS so every saved
 * theme automatically receives a unique swatch icon.
 */
export function extractThemePalette(rawCss: string): ThemePalette {
  const darkMatch = rawCss.match(/\.dark\s*\{([^}]*)\}/i);
  const darkBlock = darkMatch ? darkMatch[1] : '';
  const lightBlock = rawCss.replace(/\.dark\s*\{[^}]*\}/gi, '');

  const bg = pickCssVar(lightBlock, '--app-bg') || pickCssVar(rawCss, '--app-bg') || '#f4f6fb';
  const surface = pickCssVar(lightBlock, '--app-surface') || pickCssVar(rawCss, '--app-surface') || '#ffffff';
  const accent = pickCssVar(lightBlock, '--app-accent') || pickCssVar(rawCss, '--app-accent') || '#2b3e98';
  const accentSoft = pickCssVar(lightBlock, '--app-accent-soft') || pickCssVar(rawCss, '--app-accent-soft') || '#eaeeff';
  const text = pickCssVar(lightBlock, '--app-text') || pickCssVar(rawCss, '--app-text') || '#0f172a';
  const darkBg = pickCssVar(darkBlock, '--app-bg');
  const darkAccent = pickCssVar(darkBlock, '--app-accent');

  return { bg, surface, accent, accentSoft, text, darkBg, darkAccent };
}

function makeThemeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `theme_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `theme_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function cleanThemeName(rawName: string): string {
  const trimmed = rawName.replace(/\.css$/i, '').trim().slice(0, 48);
  return trimmed || 'Моя тема';
}

function persistCustomThemes(themes: SavedCustomTheme[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(themes.slice(0, MAX_SAVED_THEMES)));
  } catch {
    // Ignore storage quota errors
  }
}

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

export function loadSavedCustomThemes(): SavedCustomTheme[] {
  if (typeof window === 'undefined') return [];
  let list: SavedCustomTheme[] = [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_THEMES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        list = parsed
          .filter((item): item is SavedCustomTheme => {
            return (
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as SavedCustomTheme).id === 'string' &&
              typeof (item as SavedCustomTheme).css === 'string'
            );
          })
          .map((item) => {
            const safeCss = sanitizeCustomCss(item.css);
            return {
              id: item.id,
              name: cleanThemeName(item.name || 'Моя тема'),
              css: safeCss,
              palette: item.palette?.accent ? item.palette : extractThemePalette(safeCss),
              updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
            };
          });
      }
    }
  } catch {
    list = [];
  }

  // Seamless one-time migration from legacy single custom CSS slot
  if (list.length === 0) {
    const legacyCss = window.localStorage.getItem(CUSTOM_CSS_KEY) || '';
    const legacyName = window.localStorage.getItem(CUSTOM_CSS_NAME_KEY) || '';
    const safeLegacy = sanitizeCustomCss(legacyCss);
    if (safeLegacy) {
      const migrated: SavedCustomTheme = {
        id: makeThemeId(),
        name: cleanThemeName(legacyName || 'Сохранённая тема'),
        css: safeLegacy,
        palette: extractThemePalette(safeLegacy),
        updatedAt: Date.now(),
      };
      list = [migrated];
      persistCustomThemes(list);
      window.localStorage.setItem(ACTIVE_CUSTOM_THEME_ID_KEY, migrated.id);
    }
  }

  return list;
}

export function getActiveCustomThemeId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACTIVE_CUSTOM_THEME_ID_KEY);
}

export function setActiveCustomThemeId(id: string | null): void {
  if (typeof window === 'undefined') return;
  if (id) {
    window.localStorage.setItem(ACTIVE_CUSTOM_THEME_ID_KEY, id);
  } else {
    window.localStorage.removeItem(ACTIVE_CUSTOM_THEME_ID_KEY);
  }
}

export function getActiveCustomTheme(): SavedCustomTheme | null {
  const themes = loadSavedCustomThemes();
  if (themes.length === 0) return null;
  const activeId = getActiveCustomThemeId();
  return themes.find((t) => t.id === activeId) || themes[0];
}

export function saveNewCustomTheme(name: string, rawCss: string): { theme: SavedCustomTheme; list: SavedCustomTheme[] } {
  const safe = sanitizeCustomCss(rawCss);
  const theme: SavedCustomTheme = {
    id: makeThemeId(),
    name: cleanThemeName(name),
    css: safe,
    palette: extractThemePalette(safe),
    updatedAt: Date.now(),
  };
  const current = loadSavedCustomThemes();
  const next = [theme, ...current].slice(0, MAX_SAVED_THEMES);
  persistCustomThemes(next);
  setActiveCustomThemeId(theme.id);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_CSS_KEY, safe);
    window.localStorage.setItem(CUSTOM_CSS_NAME_KEY, theme.name);
  }
  return { theme, list: next };
}

export function updateSavedCustomTheme(
  id: string,
  name: string,
  rawCss: string,
): { theme: SavedCustomTheme | null; list: SavedCustomTheme[] } {
  const safe = sanitizeCustomCss(rawCss);
  const current = loadSavedCustomThemes();
  let updatedTheme: SavedCustomTheme | null = null;
  const next = current.map((item) => {
    if (item.id !== id) return item;
    updatedTheme = {
      ...item,
      name: cleanThemeName(name),
      css: safe,
      palette: extractThemePalette(safe),
      updatedAt: Date.now(),
    };
    return updatedTheme;
  });
  persistCustomThemes(next);
  if (updatedTheme && getActiveCustomThemeId() === id && typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_CSS_KEY, safe);
    window.localStorage.setItem(CUSTOM_CSS_NAME_KEY, (updatedTheme as SavedCustomTheme).name);
  }
  return { theme: updatedTheme, list: next };
}

export function deleteSavedCustomTheme(id: string): SavedCustomTheme[] {
  const current = loadSavedCustomThemes();
  const next = current.filter((item) => item.id !== id);
  persistCustomThemes(next);
  if (getActiveCustomThemeId() === id) {
    const fallback = next[0] || null;
    setActiveCustomThemeId(fallback ? fallback.id : null);
    if (typeof window !== 'undefined') {
      if (fallback) {
        window.localStorage.setItem(CUSTOM_CSS_KEY, fallback.css);
        window.localStorage.setItem(CUSTOM_CSS_NAME_KEY, fallback.name);
      } else {
        window.localStorage.removeItem(CUSTOM_CSS_KEY);
        window.localStorage.removeItem(CUSTOM_CSS_NAME_KEY);
      }
    }
  }
  return next;
}

export function getStoredCustomCss(): { css: string; name: string } {
  if (typeof window === 'undefined') return { css: '', name: '' };
  const active = getActiveCustomTheme();
  if (active) {
    return { css: active.css, name: active.name };
  }
  return {
    css: window.localStorage.getItem(CUSTOM_CSS_KEY) || '',
    name: window.localStorage.getItem(CUSTOM_CSS_NAME_KEY) || '',
  };
}

export function saveCustomCss(rawCss: string, name: string): string {
  const { theme } = saveNewCustomTheme(name || 'Моя тема', rawCss);
  return theme.css;
}

export function clearCustomCss(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(CUSTOM_CSS_KEY);
  window.localStorage.removeItem(CUSTOM_CSS_NAME_KEY);
  setActiveCustomThemeId(null);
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

  // Inline sanitized custom CSS theme (active theme from saved folder)
  const existingStyle = document.getElementById(CUSTOM_STYLE_ID) as HTMLStyleElement | null;
  let activeCustom: SavedCustomTheme | null = null;
  if (mode === 'custom') {
    activeCustom = getActiveCustomTheme();
    const cssToApply = activeCustom ? activeCustom.css : getStoredCustomCss().css;
    const safe = sanitizeCustomCss(cssToApply);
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
      mode === 'custom' && activeCustom
        ? dark
          ? activeCustom.palette.darkBg || activeCustom.palette.accent
          : activeCustom.palette.accent
        : mode === 'new_year'
          ? dark
            ? '#0E1E2E'
            : '#CFE7F7'
          : dark
            ? '#0B1120'
            : '#2B3E98';
    meta.setAttribute('content', color);
  }
}
