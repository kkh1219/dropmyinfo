import { useEffect, useState } from 'react';
import { seasonPalettes, type Season } from './palettes';
export type ThemeSettingsValue = {
  version: 1 | 2;
  season: Season;
  dark: boolean;
  mode?: 'manual' | 'auto';
};
export const THEME_KEY = 'dropmyinfo:theme:v1';
const changed = 'dropmyinfo-theme-changed';
export const defaultTheme: ThemeSettingsValue = {
  version: 1,
  season: 'spring',
  dark: false,
};
export function automaticThemeAt(now = new Date()) {
  const month = now.getMonth(),
    hour = now.getHours();
  const season: Season =
    month < 2 || month === 11
      ? 'winter'
      : month < 5
        ? 'spring'
        : month < 8
          ? 'summer'
          : 'autumn';
  return { season, dark: hour < 7 || hour >= 19 };
}
function nextAutomaticChange(now = new Date()) {
  const y = now.getFullYear(),
    m = now.getMonth(),
    d = now.getDate();
  const boundaries = [
    new Date(y, m, d, 7),
    new Date(y, m, d, 19),
    new Date(y, m, d + 1, 7),
    new Date(y, m + 1, 1),
  ];
  return (
    Math.min(
      ...boundaries
        .map((date) => date.getTime())
        .filter((time) => time > now.getTime()),
    ) - now.getTime()
  );
}
export function readTheme(): ThemeSettingsValue {
  try {
    const value = JSON.parse(localStorage.getItem(THEME_KEY) || 'null');
    if (
      (value?.version === 1 ||
        (value?.version === 2 && ['manual', 'auto'].includes(value.mode))) &&
      Object.hasOwn(seasonPalettes, value.season) &&
      typeof value.dark === 'boolean'
    )
      return value.version === 1
        ? { version: 1, season: value.season, dark: value.dark }
        : {
            version: 2,
            mode: value.mode,
            season: value.season,
            dark: value.dark,
            ...(value.mode === 'auto' ? automaticThemeAt() : {}),
          };
    return {
      ...defaultTheme,
      dark: localStorage.getItem('dropmyinfo:dark') === 'true',
    };
  } catch {
    try {
      return {
        ...defaultTheme,
        dark: localStorage.getItem('dropmyinfo:dark') === 'true',
      };
    } catch {
      return { ...defaultTheme };
    }
  }
}
export function writeTheme(value: ThemeSettingsValue) {
  const next: ThemeSettingsValue =
    value.mode === 'auto'
      ? { version: 2, mode: 'auto', ...automaticThemeAt() }
      : { version: 2, mode: 'manual', season: value.season, dark: value.dark };
  localStorage.setItem(THEME_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(changed));
}
export function subscribeTheme(callback: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    if (readTheme().mode === 'auto')
      timer = setTimeout(notify, Math.max(1, nextAutomaticChange()));
  };
  const notify = () => {
    callback();
    schedule();
  };
  const storage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === null) notify();
  };
  const visible = () => {
    if (document.visibilityState === 'visible') notify();
  };
  window.addEventListener(changed, notify);
  window.addEventListener('storage', storage);
  window.addEventListener('focus', notify);
  document.addEventListener('visibilitychange', visible);
  schedule();
  return () => {
    clearTimeout(timer);
    window.removeEventListener(changed, notify);
    window.removeEventListener('storage', storage);
    window.removeEventListener('focus', notify);
    document.removeEventListener('visibilitychange', visible);
  };
}
export function useThemeSettings() {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => subscribeTheme(() => setTheme(readTheme())), []);
  return theme;
}
export function paletteFor(theme: ThemeSettingsValue) {
  return seasonPalettes[theme.season][theme.dark ? 'night' : 'day'];
}
export function applyTheme(theme: ThemeSettingsValue) {
  const p = paletteFor(theme),
    body = document.body;
  body.classList.toggle('dark', theme.dark);
  body.dataset.theme = p.id;
  body.dataset.season = theme.season;
  body.style.colorScheme = theme.dark ? 'dark' : 'light';
  const vars = {
    bg: p.ground,
    surface: p.card,
    text: p.text,
    muted: p.muted,
    line: p.line,
    accent: p.action,
    soft: p.ground,
    'theme-sky-top': p.sky[0],
    'theme-sky-bottom': p.sky[1],
    'theme-ground': p.ground,
    'theme-action-text': p.ground,
    'theme-body': p.body,
    'theme-crest': p.crest,
    'theme-belly': p.belly,
  };
  for (const [key, value] of Object.entries(vars))
    body.style.setProperty('--' + key, value);
}
