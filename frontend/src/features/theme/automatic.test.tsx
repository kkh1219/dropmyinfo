// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import ThemeSettings from './ThemeSettings';
import { readTheme, THEME_KEY, subscribeTheme, paletteFor } from './settings';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 9, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const auto = () =>
  localStorage.setItem(
    THEME_KEY,
    JSON.stringify({ version: 2, mode: 'auto', season: 'summer', dark: false }),
  );

it.each([
  [0, 'winter'],
  [1, 'winter'],
  [2, 'spring'],
  [3, 'spring'],
  [4, 'spring'],
  [5, 'summer'],
  [6, 'summer'],
  [7, 'summer'],
  [8, 'autumn'],
  [9, 'autumn'],
  [10, 'autumn'],
  [11, 'winter'],
])('기기 날짜의 %i월은 %s 계절이다', (month, season) => {
  auto();
  vi.setSystemTime(new Date(2026, Number(month), 15, 12));
  expect(readTheme().season).toBe(season);
});
it.each([
  [6, 59, true],
  [7, 0, false],
  [18, 59, false],
  [19, 0, true],
  [0, 0, true],
])('자동은 %i:%i 경계에서 다크=%s', (hour, minute, dark) => {
  auto();
  vi.setSystemTime(new Date(2026, 11, 9, Number(hour), Number(minute)));
  expect(readTheme().dark).toBe(dark);
});
it('자동은 명시적으로 선택하고 수동 계절로 돌아오면 시간에 따라 변하지 않는다', () => {
  localStorage.setItem(
    THEME_KEY,
    JSON.stringify({ version: 1, season: 'summer', dark: true }),
  );
  render(<ThemeSettings />);
  expect(
    screen.getByRole('radio', { name: '여름' }).getAttribute('aria-checked'),
  ).toBe('true');
  fireEvent.click(screen.getByRole('radio', { name: '자동' }));
  expect(readTheme()).toMatchObject({
    mode: 'auto',
    season: 'winter',
    dark: false,
  });
  expect(
    (screen.getByRole('switch', { name: '다크모드' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: '가을' }));
  fireEvent.click(screen.getByRole('switch', { name: '다크모드' }));
  act(() => {
    vi.setSystemTime(new Date(2027, 5, 1, 12));
    fireEvent(window, new Event('focus'));
  });
  expect(readTheme()).toMatchObject({
    mode: 'manual',
    season: 'autumn',
    dark: true,
  });
});
it('계속 열린 화면과 캐릭터 구독에 07시·19시 경계를 전달한다', () => {
  vi.setSystemTime(new Date(2026, 11, 9, 6, 59, 59));
  auto();
  const callback = vi.fn(() => paletteFor(readTheme()));
  const unsubscribe = subscribeTheme(callback);
  render(<ThemeSettings />);
  act(() => vi.advanceTimersByTime(1000));
  expect(readTheme().dark).toBe(false);
  expect(callback).toHaveReturnedWith(
    expect.objectContaining({ id: 'winter-day' }),
  );
  act(() => vi.advanceTimersByTime(12 * 60 * 60 * 1000));
  expect(
    screen
      .getByRole('switch', { name: '다크모드' })
      .getAttribute('aria-checked'),
  ).toBe('true');
  expect(callback).toHaveReturnedWith(
    expect.objectContaining({ id: 'winter-night' }),
  );
  unsubscribe();
});
it('계절 경계의 자정과 절전 후 창 복귀에도 현재 날짜로 갱신한다', () => {
  vi.setSystemTime(new Date(2027, 1, 28, 23, 59, 59));
  auto();
  render(<ThemeSettings />);
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('status').textContent).toContain('봄');
  act(() => {
    vi.setSystemTime(new Date(2027, 5, 1, 8));
    fireEvent(window, new Event('focus'));
  });
  expect(screen.getByRole('status').textContent).toContain('여름');
  expect(
    screen
      .getByRole('switch', { name: '다크모드' })
      .getAttribute('aria-checked'),
  ).toBe('false');
});
it('자동 저장 실패는 기존 수동 선택을 유지한다', () => {
  render(<ThemeSettings />);
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw Error('denied');
  });
  fireEvent.click(screen.getByRole('radio', { name: '자동' }));
  expect(screen.getByRole('alert').textContent).toContain('저장하지 못했어요');
  expect(
    screen.getByRole('radio', { name: '봄' }).getAttribute('aria-checked'),
  ).toBe('true');
});
