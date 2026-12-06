// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import MascotBoundary from './MascotBoundary';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('캐릭터 코드 로딩 실패는 입력 화면을 무너뜨리지 않는다', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => {
    throw Error('chunk unavailable');
  };
  render(
    <>
      <input aria-label="입력 유지" />
      <MascotBoundary>
        <Broken />
      </MascotBoundary>
    </>,
  );
  expect(screen.getByRole('textbox', { name: '입력 유지' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('입력과 검색');
});
