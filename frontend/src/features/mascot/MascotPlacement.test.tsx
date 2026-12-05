// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import MascotPlacement from './MascotPlacement';

afterEach(cleanup);
it('실제 렌더 이미지를 정지 배치하며 로딩 상태를 알린다', () => {
  render(<MascotPlacement src="/review/mascot/mascot-front.png" />);
  const image = screen.getByRole('img', {
    name: '자료함 캐릭터 정지 배치 시안',
  });
  expect(image.getAttribute('src')).toBe('/review/mascot/mascot-front.png');
  expect(image.getAttribute('draggable')).toBe('false');
  expect(screen.getByRole('status').textContent).toContain('준비');
  fireEvent.load(image);
  expect(screen.queryByRole('status')).toBeNull();
});
it('이미지 오류는 파일 입력이나 AI 실행으로 이어지지 않는다', () => {
  const fetch = vi.spyOn(window, 'fetch');
  render(<MascotPlacement src="/missing.png" />);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.getByRole('status').textContent).toContain(
    '표시하지 못했습니다',
  );
  expect(screen.queryByRole('img')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockRestore();
});
it('정지 시안은 버튼이나 자동 애니메이션을 만들지 않는다', () => {
  const { container } = render(<MascotPlacement src="/poster.png" />);
  expect(screen.queryByRole('button')).toBeNull();
  expect(container.querySelector('canvas')).toBeNull();
});
