import { useEffect, useState } from 'react';
import { seasonPalettes, type Season } from './palettes';
export type ThemeSettingsValue = { version: 1; season: Season; dark: boolean };
export const THEME_KEY = 'dropmyinfo:theme:v1';
const changed = 'dropmyinfo-theme-changed';
export const defaultTheme: ThemeSettingsValue = {
  version: 1,
  season: 'spring',
  dark: false,
};
export function readTheme(): ThemeSettingsValue {
  try {
    const value = JSON.parse(localStorage.getItem(THEME_KEY) || 'null');
    if (
      value?.version === 1 &&
      Object.hasOwn(seasonPalettes, value.season) &&
      typeof value.dark === 'boolean'
    )
      return { version: 1, season: value.season, dark: value.dark };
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
  localStorage.setItem(THEME_KEY, JSON.stringify(value));
  window.dispatchEvent(new Event(changed));
}
export function subscribeTheme(callback: () => void) {
  const storage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === null) callback();
  };
  window.addEventListener(changed, callback);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(changed, callback);
    window.removeEventListener('storage', storage);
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
