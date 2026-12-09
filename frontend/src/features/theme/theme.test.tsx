// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ThemeSettings from './ThemeSettings';
import { applyTheme, readTheme, THEME_KEY } from './settings';
import { seasonPalettes } from './palettes';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    clear: () => values.clear(),
  });
  localStorage.clear();
  document.body.removeAttribute('style');
  document.body.removeAttribute('data-theme');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('승인한 추천안 네 계절과 낮밤만 제공한다', () => {
  expect(Object.keys(seasonPalettes)).toEqual([
    'spring',
    'summer',
    'autumn',
    'winter',
  ]);
  expect(seasonPalettes.summer.day.body).toBe('#85CECD');
  expect(seasonPalettes.summer.night.body).toBe('#48ADA5');
  expect(seasonPalettes.autumn.night.body).toBe('#C99977');
});
it('계절 선택과 다크모드는 독립적으로 저장되고 다시 열어도 유지된다', () => {
  const view = render(<ThemeSettings />);
  fireEvent.click(screen.getByRole('radio', { name: '여름' }));
  fireEvent.click(screen.getByRole('switch', { name: '다크모드' }));
  expect(readTheme()).toEqual({
    version: 2,
    mode: 'manual',
    season: 'summer',
    dark: true,
  });
  fireEvent.click(screen.getByRole('radio', { name: '가을' }));
  expect(readTheme().dark).toBe(true);
  view.unmount();
  render(<ThemeSettings />);
  expect(
    screen.getByRole('radio', { name: '가을' }).getAttribute('aria-checked'),
  ).toBe('true');
  expect(
    screen
      .getByRole('switch', { name: '다크모드' })
      .getAttribute('aria-checked'),
  ).toBe('true');
});
it('기존 다크 설정을 존중하고 깨진 값·저장 접근 거부를 안전하게 처리한다', () => {
  localStorage.setItem('dropmyinfo:dark', 'true');
  expect(readTheme().dark).toBe(true);
  localStorage.setItem(THEME_KEY, '{broken');
  expect(readTheme().season).toBe('spring');
  localStorage.setItem(
    THEME_KEY,
    JSON.stringify({ version: 1, season: 'wrong', dark: 'true' }),
  );
  expect(readTheme().season).toBe('spring');
  vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
    throw Error('denied');
  });
  expect(readTheme()).toEqual({ version: 1, season: 'spring', dark: false });
});
it('저장 실패를 저장 완료로 표시하거나 선택을 덮어쓰지 않는다', () => {
  render(<ThemeSettings />);
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw Error('full');
  });
  fireEvent.click(screen.getByRole('radio', { name: '겨울' }));
  expect(screen.getByRole('alert').textContent).toContain('저장하지 못했어요');
  expect(
    screen.getByRole('radio', { name: '봄' }).getAttribute('aria-checked'),
  ).toBe('true');
});
it('다른 탭 변경을 반영하고 방향키로 네 계절을 선택한다', () => {
  render(<ThemeSettings />);
  fireEvent.keyDown(screen.getByRole('radio', { name: '봄' }), {
    key: 'ArrowRight',
  });
  expect(
    screen.getByRole('radio', { name: '여름' }).getAttribute('aria-checked'),
  ).toBe('true');
  localStorage.setItem(
    THEME_KEY,
    JSON.stringify({ version: 1, season: 'winter', dark: true }),
  );
  fireEvent(window, new StorageEvent('storage', { key: THEME_KEY }));
  expect(
    screen.getByRole('radio', { name: '겨울' }).getAttribute('aria-checked'),
  ).toBe('true');
});
it('8종 테마의 화면 토큰·다크 상태가 앱 진입부터 일치한다', () => {
  for (const season of Object.keys(
    seasonPalettes,
  ) as (keyof typeof seasonPalettes)[])
    for (const dark of [false, true]) {
      applyTheme({ version: 1, season, dark });
      expect(document.body.dataset.theme).toBe(
        season + '-' + (dark ? 'night' : 'day'),
      );
      expect(document.body.classList.contains('dark')).toBe(dark);
      expect(document.body.style.getPropertyValue('--surface')).toBe(
        seasonPalettes[season][dark ? 'night' : 'day'].card,
      );
    }
});
