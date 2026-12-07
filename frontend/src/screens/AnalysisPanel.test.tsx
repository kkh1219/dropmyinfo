// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import SummaryPanel from '../features/reader/SummaryPanel';
import { api } from '../api';
vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
afterEach(cleanup);
beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (p) =>
    p === '/ai/status' ? { state: 'READY' } : { job_id: 'j', state: 'PENDING' },
  );
});
const d = {
  id: 'doc',
  title: '보안 수업',
  version: 3,
  revision_id: 'r',
  ai_allowed: true,
  blocks: [{ id: 'b1', text: '본문' }],
  summary: '네트워크 보안 수업의 핵심 내용입니다.',
  summary_kind: 'chatgpt',
  extraction_state: 'READY',
  ai_state: 'READY',
};
it('과거 요약은 전체 분석 완료로 표시하지 않고 명시적 분석 요청을 보낸다', async () => {
  render(<SummaryPanel document={d} oldRevision={false} />);
  await screen.findByText(
    '이전 방식의 요약입니다. 문서 전체 분석 여부는 확인되지 않았습니다.',
  );
  const button = await screen.findByRole('button', {
    name: 'AI 다시 분석',
  });
  await waitFor(() =>
    expect((button as HTMLButtonElement).disabled).toBe(false),
  );
  fireEvent.click(button);
  await waitFor(() =>
    expect(
      vi
        .mocked(api)
        .mock.calls.some(
          ([p, m, b]) =>
            p === '/documents/doc/analyze' &&
            m === 'POST' &&
            (b as { expected_version: number }).expected_version === 3,
        ),
    ).toBe(true),
  );
});
it('AI 차단 상태에서는 분석을 실행하지 않는다', async () => {
  vi.mocked(api).mockResolvedValue({ state: 'COST_POLICY_UNVERIFIED' });
  render(<SummaryPanel document={d} oldRevision={false} />);
  await screen.findByText(
    'AI 연결과 사용 한도를 확인한 뒤 분석할 수 있습니다.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'AI 다시 분석' }));
  expect(vi.mocked(api).mock.calls.every(([, m]) => !m || m === 'GET')).toBe(
    true,
  );
});
it('분석 진행·구간 상세와 부분 추출 경고를 구별한다', async () => {
  render(
    <SummaryPanel
      oldRevision
      document={{
        ...d,
        analysis: {
          state: 'RUNNING',
          stage: 'sections',
          total_parts: 12,
          completed_parts: 5,
          extraction_state: 'PARTIAL',
          sections: [
            {
              part: 1,
              summary: '첫 구간 요약',
              locators: [{ slide: 1 }, { slide: 8 }],
            },
          ],
        },
      }}
    />,
  );
  await screen.findByText('5 / 12 구간 분석');
  await screen.findByText(
    '일부 내용을 추출하지 못했습니다. 요약은 추출된 본문만 포함합니다.',
  );
  await screen.findByText('이 요약은 현재 원문 기준입니다.');
  fireEvent.click(screen.getByText('구간별 요약 보기'));
  await screen.findByText('첫 구간 요약');
  expect(screen.queryByText('통합 요약 완료')).toBeNull();
});
it('완료·한도 중단·저장 오류를 숨기지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (p) => {
    if (p === '/ai/status') return { state: 'READY' };
    throw new Error('설정한 사용 한도를 확인하세요.');
  });
  render(
    <SummaryPanel
      document={{
        ...d,
        analysis: {
          state: 'WAITING_LIMIT',
          stage: 'sections',
          total_parts: 9,
          completed_parts: 4,
          extraction_state: 'READY',
          sections: [],
        },
      }}
      oldRevision={false}
    />,
  );
  await screen.findByText('사용 한도 대기');
  const b = screen.getByRole('button', { name: '분석 이어서' });
  await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(b);
  await screen.findByText('설정한 사용 한도를 확인하세요.');
  expect(screen.getByText(d.summary)).toBeDefined();
});
