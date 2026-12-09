// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import MascotMotionSettings from './MascotMotionSettings';
import { MOTION_KEY, readMotionEnabled } from './motion-settings';
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('설정에서 정지를 저장하고 재진입·다른 탭에도 반영한다', () => {
  const view = render(<MascotMotionSettings />);
  fireEvent.click(screen.getByRole('switch', { name: '캐릭터 동작' }));
  expect(readMotionEnabled()).toBe(false);
  view.unmount();
  render(<MascotMotionSettings />);
  expect(
    screen
      .getByRole('switch', { name: '캐릭터 동작' })
      .getAttribute('aria-checked'),
  ).toBe('false');
  localStorage.setItem(
    MOTION_KEY,
    JSON.stringify({ version: 1, enabled: true }),
  );
  fireEvent(window, new StorageEvent('storage', { key: MOTION_KEY }));
  expect(
    screen
      .getByRole('switch', { name: '캐릭터 동작' })
      .getAttribute('aria-checked'),
  ).toBe('true');
});
it('저장 거부는 안내하고 기존 동작 설정을 유지한다', () => {
  render(<MascotMotionSettings />);
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw Error('denied');
  });
  fireEvent.click(screen.getByRole('switch', { name: '캐릭터 동작' }));
  expect(screen.getByRole('alert').textContent).toContain('저장하지 못했어요');
  expect(readMotionEnabled()).toBe(true);
});
