// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Cards } from './ui';
import Processing from './screens/Processing';
import Editor from './screens/Editor';
import { api } from './api';
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  api: vi.fn().mockResolvedValue({ items: [], paused: false }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(api).mockResolvedValue({ items: [], paused: false });
});

it('선택 체크박스를 감싼 터치 영역을 눌러도 올바른 자료가 선택된다', () => {
  const toggle = vi.fn();
  render(
    <Cards
      items={[
        {
          id: 'doc-a',
          title: '휴대폰에서 선택할 자료',
          created_at: '2026-12-02',
          file_type: 'TXT',
        },
      ]}
      toggle={toggle}
    />,
  );
  const checkbox = screen.getByRole('checkbox', {
    name: '휴대폰에서 선택할 자료 선택',
  });
  fireEvent.click(checkbox.closest('label')!);
  expect(toggle).toHaveBeenCalledWith('doc-a');
});

it('메모의 키보드 읽기 순서는 편집 입력 다음에 참고 자료가 온다', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
  vi.mocked(api).mockResolvedValue({
    id: 'source',
    title: '참고 원문',
    revision_id: 'r1',
  });
  render(<Editor id={undefined} documentId="source" />);
  const reference = await screen.findByRole('button', { name: '참고 원문 ↗' });
  expect(
    screen.getByLabelText('메모 제목').compareDocumentPosition(reference) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  vi.unstubAllGlobals();
});

it('작업 표는 이름이 있는 키보드 접근 영역과 스크롤 안내를 제공한다', () => {
  render(<Processing />);
  const region = screen.getByRole('region', { name: '처리 작업 목록' });
  expect(region.tabIndex).toBe(0);
  expect(region.querySelector('table')).not.toBeNull();
  expect(screen.getByText(/표는 좌우로/)).toBeDefined();
});
