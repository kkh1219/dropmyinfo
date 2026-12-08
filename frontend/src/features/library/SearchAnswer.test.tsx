// @vitest-environment jsdom
import React, { StrictMode } from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { api } from '../../api';
import { Cards } from '../../ui';
import { SearchAnswer, SearchAnswerMemory } from './SearchAnswer';
vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
afterEach(cleanup);
const result = {
  query: 'ssl이 뭐야?',
  question_intent: true,
  total: 1,
  search_token: 't1',
  evidence_signature: 'stable',
  items: [
    {
      id: 'd',
      revision_id: 'r',
      ai_allowed: true,
      title: '암호화',
      snippet: 'SSL은 보안 연결 프로토콜이다.',
      snippet_parts: [{ text: 'SSL은 보안 연결 프로토콜이다.', strong: true }],
      block_id: 'b',
      locator: { page: 11 },
    },
  ],
};
beforeEach(() => {
  vi.mocked(api).mockReset();
});
function ready() {
  vi.mocked(api).mockImplementation(async (p) =>
    p === '/ai/status'
      ? { state: 'READY' }
      : p === '/scope-snapshots'
        ? { id: 's', eligible_count: 1 }
        : {
            id: 'a',
            state: 'READY',
            text: '저장한 자료에서 **보안 연결**을 설명합니다. [c1]',
            citations: [
              {
                id: 'c1',
                document_id: 'd',
                revision_id: 'r',
                block_id: 'b',
                title: '암호화',
                locator: { page: 11 },
              },
            ],
          },
  );
}
it('설명 문장 전체를 굵게 보여주고 해당 원문 위치를 연다', () => {
  render(<Cards items={result.items} />);
  expect(screen.getByText(result.items[0].snippet).tagName).toBe('STRONG');
  screen.getByRole('button', { name: /11.*원문/ }).click();
  expect(location.hash).toContain('block=b');
});
it('질문 제출은 같은 근거의 새 검색 토큰·StrictMode에도 한 번만 요청한다', async () => {
  ready();
  const view = render(
    <StrictMode>
      <SearchAnswerMemory>
        <SearchAnswer result={result} />
      </SearchAnswerMemory>
    </StrictMode>,
  );
  await screen.findByText(/저장한 자료에서/);
  view.rerender(
    <StrictMode>
      <SearchAnswerMemory>
        <SearchAnswer result={{ ...result, search_token: 't2' }} />
      </SearchAnswerMemory>
    </StrictMode>,
  );
  await waitFor(() =>
    expect(
      vi.mocked(api).mock.calls.filter(([p]) => p === '/answers'),
    ).toHaveLength(1),
  );
  expect(screen.getByText('보안 연결').tagName).toBe('STRONG');
});
it('키워드 검색·허용 안 된 자료·비용 상태 미확인에서는 자동 AI 요청을 하지 않는다', async () => {
  ready();
  const v = render(
    <SearchAnswerMemory>
      <SearchAnswer result={{ ...result, question_intent: false }} />
    </SearchAnswerMemory>,
  );
  await screen.findByRole('button', { name: '이 자료로 답변 만들기' });
  v.rerender(
    <SearchAnswerMemory>
      <SearchAnswer
        result={{
          ...result,
          items: [{ ...result.items[0], ai_allowed: false }],
        }}
      />
    </SearchAnswerMemory>,
  );
  await screen.findByText(/외부 AI 사용을 허용한 자료가 없습니다/);
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
  vi.mocked(api).mockResolvedValue({ state: 'COST_UNVERIFIED' });
  cleanup();
  render(
    <SearchAnswerMemory>
      <SearchAnswer result={result} />
    </SearchAnswerMemory>,
  );
  await screen.findByText(/구독 비용 조건/);
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
});
it('실패한 요청은 자동 반복하지 않고 다른 질문에 이전 답을 섞지 않는다', async () => {
  ready();
  const v = render(
    <SearchAnswerMemory>
      <SearchAnswer result={result} />
    </SearchAnswerMemory>,
  );
  await screen.findByText(/저장한 자료에서/);
  vi.mocked(api).mockImplementation(async (p) => {
    if (p === '/ai/status') return { state: 'READY' };
    if (p === '/scope-snapshots') throw Error('연결 끊김');
    return {};
  });
  v.rerender(
    <SearchAnswerMemory>
      <SearchAnswer
        result={{ ...result, query: '다른 질문?', evidence_signature: 'other' }}
      />
    </SearchAnswerMemory>,
  );
  await screen.findByText('연결 끊김');
  expect(screen.queryByText(/저장한 자료에서/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '답변 다시 요청' })).toBeEnabled();
});
it('답변 상태 조회 오류를 화면에 표시하고 자동 재요청하지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (p) =>
    p === '/ai/status'
      ? { state: 'READY' }
      : p === '/scope-snapshots'
        ? { id: 's', eligible_count: 1 }
        : p === '/answers'
          ? { id: 'pending', state: 'PENDING' }
          : p.startsWith('/answers/')
            ? Promise.reject(Error('상태 조회 실패'))
            : {},
  );
  render(
    <SearchAnswerMemory>
      <SearchAnswer result={result} />
    </SearchAnswerMemory>,
  );
  await waitFor(() =>
    expect(document.querySelector('.notice.error')).toHaveTextContent(
      '상태 조회 실패',
    ),
  );
  expect(
    vi.mocked(api).mock.calls.filter(([p]) => p === '/answers'),
  ).toHaveLength(1);
});
it('화면에서 나갔다 돌아와도 새 AI 요청 없이 같은 답변을 다시 표시한다', async () => {
  ready();
  const v = render(
    <SearchAnswerMemory>
      <SearchAnswer result={result} />
    </SearchAnswerMemory>,
  );
  await screen.findByText(/저장한 자료에서/);
  v.rerender(
    <SearchAnswerMemory>
      <div>다른 화면</div>
    </SearchAnswerMemory>,
  );
  v.rerender(
    <SearchAnswerMemory>
      <SearchAnswer result={result} />
    </SearchAnswerMemory>,
  );
  await screen.findByText(/저장한 자료에서/);
  expect(
    vi.mocked(api).mock.calls.filter(([p]) => p === '/answers'),
  ).toHaveLength(1);
});
it('약어 문맥을 선택하기 전에는 AI를 요청하지 않고 선택한 문맥만 전송한다', async () => {
  ready();
  const senses = [
    {
      id: 'web',
      label: '웹 문서 디자인',
      document_ids: ['d'],
      eligible_count: 1,
      snippet: 'CSS는 웹 문서의 디자인에 쓰인다.',
    },
    {
      id: 'db',
      label: '데이터베이스 클러스터 관리',
      document_ids: ['db'],
      eligible_count: 1,
      snippet: 'CSS는 클러스터 노드 구성을 관리한다.',
    },
  ];
  render(
    <SearchAnswerMemory>
      <SearchAnswer result={{ ...result, interpretations: senses }} />
    </SearchAnswerMemory>,
  );
  const choice = await screen.findByRole('button', { name: /웹 문서 디자인/ });
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
  choice.click();
  await screen.findByText(/저장한 자료에서/);
  expect(vi.mocked(api)).toHaveBeenCalledWith('/scope-snapshots', 'POST', {
    search_token: 't1',
    interpretation_id: 'web',
  });
});
it('근거가 부족한 답변은 명확히 표시하고 새 추론을 자동 반복하지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (p) =>
    p === '/ai/status'
      ? { state: 'READY' }
      : p === '/scope-snapshots'
        ? { id: 's', eligible_count: 1 }
        : {
            id: 'a',
            state: 'READY',
            evidence_status: 'insufficient',
            text: '저장된 자료에서 근거를 찾지 못했습니다.',
            citations: [],
          },
  );
  render(
    <SearchAnswerMemory>
      <SearchAnswer result={result} />
    </SearchAnswerMemory>,
  );
  await screen.findByText(/근거가 부족해요/);
  expect(
    vi.mocked(api).mock.calls.filter(([p]) => p === '/answers'),
  ).toHaveLength(1);
});
