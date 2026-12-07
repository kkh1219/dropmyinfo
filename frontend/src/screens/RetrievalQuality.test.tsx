// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { api } from '../api';
import { Cards } from '../ui';
import SummaryPanel from '../features/reader/SummaryPanel';
vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
afterEach(cleanup);
beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (p) =>
    p === '/ai/status' ? { state: 'READY' } : { state: 'PENDING', job_id: 'j' },
  );
});
const d = {
  id: 'd',
  title: '이전 저장 자료',
  version: 3,
  ai_allowed: false,
  summary_kind: 'excerpt',
  summary: '보관한 본문',
  blocks: [{ id: 'b1', text: '보관한 본문' }],
  extraction_state: 'READY',
  ai_state: 'SKIPPED_POLICY',
};
it('기존 미분석 자료 카드에서 AI 분석 패널로 이동하며 자동 전송하지 않는다', () => {
  render(<Cards items={[d]} />);
  fireEvent.click(
    screen.getByRole('button', { name: '이전 저장 자료 AI 분석 열기' }),
  );
  expect(location.hash).toBe('#/reader/d?analysis=1');
  expect(vi.mocked(api)).not.toHaveBeenCalled();
});
it('미분석 자료는 명시적으로 자료별 허용 후 별도 분석 요청을 보낸다', async () => {
  const view = render(<SummaryPanel document={d} oldRevision={false} />);
  await screen.findByRole('checkbox', { name: '외부 AI 사용 허용' });
  expect(screen.getByRole('button', { name: 'AI 분석하기' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '외부 AI 사용 허용' }));
  await waitFor(() =>
    expect(
      vi
        .mocked(api)
        .mock.calls.some(
          ([p, m, b]) =>
            p === '/documents/d' &&
            m === 'PATCH' &&
            (b as { ai_allowed: boolean }).ai_allowed,
        ),
    ).toBe(true),
  );
  expect(vi.mocked(api).mock.calls.some(([p]) => p.endsWith('/analyze'))).toBe(
    false,
  );
  view.rerender(
    <SummaryPanel
      document={{ ...d, version: 4, ai_allowed: true }}
      oldRevision={false}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'AI 분석하기' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'AI 분석하기' }));
  await waitFor(() =>
    expect(
      vi
        .mocked(api)
        .mock.calls.some(
          ([p, m, b]) =>
            p === '/documents/d/analyze' &&
            m === 'POST' &&
            (b as { expected_version: number }).expected_version === 4,
        ),
    ).toBe(true),
  );
});
