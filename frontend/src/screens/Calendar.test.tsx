// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import Calendar from './Calendar';
import { api } from '../api';
vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path) =>
      path.startsWith('/calendar?')
        ? {
            version: 3,
            items: [
              {
                id: 'candidate',
                document_id: 'source',
                date:
                  new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7) +
                  '-18',
                title: '발표 일정',
                document_title: '학교 메모',
                quote: '2026-12-18 발표',
                year_basis: 'document-title',
                year_evidence: '2026년 학교 공지',
                state: 'candidate',
                source_available: true,
              },
            ],
          }
        : { version: 4 },
    );
});
afterEach(cleanup);
it('일정 후보를 열면 확인 영역에 초점을 옮기고 확정시 버전과 출처를 전달한다', async () => {
  render(<Calendar />);
  fireEvent.click(
    (await screen.findAllByRole('button', { name: /발표 일정/ }))[0],
  );
  const detail = screen.getByRole('region', { name: '일정 확인' });
  expect(document.activeElement).toBe(detail);
  expect(
    screen.getByText(
      '연도는 자료 제목을 기준으로 보완한 후보입니다. 날짜를 확인한 뒤 저장하세요.',
    ),
  ).toBeDefined();
  fireEvent.change(screen.getByLabelText('일정 이름'), {
    target: { value: '최종 발표' },
  });
  fireEvent.click(screen.getByRole('button', { name: '일정 저장' }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      '/calendar/entries',
      'POST',
      expect.objectContaining({
        expected_version: 3,
        candidate_id: 'candidate',
        document_id: 'source',
        title: '최종 발표',
        state: 'saved',
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByRole('region', { name: '일정 확인' })).toBeNull(),
  );
});
it('저장 실패시 입력과 출처를 유지하고 제외 항목은 선택해서 다시 조회한다', async () => {
  vi.mocked(api)
    .mockImplementationOnce(async () => ({
      version: 1,
      items: [
        {
          id: 'candidate',
          document_id: 'source',
          date:
            new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7) +
            '-18',
          title: '발표 일정',
          quote: '근거',
          state: 'candidate',
          source_available: true,
        },
      ],
    }))
    .mockRejectedValueOnce(new Error('저장 실패'));
  render(<Calendar />);
  fireEvent.click(
    (await screen.findAllByRole('button', { name: /발표 일정/ }))[0],
  );
  fireEvent.click(screen.getByRole('button', { name: '일정 저장' }));
  await screen.findByText('저장 실패');
  expect((screen.getByLabelText('일정 이름') as HTMLInputElement).value).toBe(
    '발표 일정',
  );
  fireEvent.click(screen.getByLabelText('제외한 항목도 보기'));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.stringContaining('include_hidden=true'),
      'GET',
      undefined,
      expect.any(AbortSignal),
    ),
  );
});
