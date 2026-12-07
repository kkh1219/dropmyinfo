// @vitest-environment jsdom
import { useContext } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import App from '../../App';
import { api } from '../../api';
import HomeFeedbackProvider, {
  HomeFeedbackStateContext,
} from '../mascot/HomeFeedbackProvider';
import type { FeedbackState } from '../mascot/home-feedback';
const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
  'node:crypto',
);
vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
let state: FeedbackState;
let sessionId = 'session-a';
let source: { onmessage: ((event: { data: string }) => void) | null };
function Observe() {
  state = useContext(HomeFeedbackStateContext);
  return null;
}
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  sessionStorage.clear();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(100, 20, 900, 120),
  );
  location.hash = '#/capture';
  sessionId = 'session-a';
  vi.stubGlobal(
    'EventSource',
    class {
      onmessage = null;
      constructor() {
        source = this;
      }
      close() {}
    },
  );
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path) => {
      if (path === '/app-state')
        return {
          authenticated: true,
          session_id: sessionId,
          event_cursor: 100,
        };
      if (path === '/ai/status') return { state: 'COST_POLICY_UNVERIFIED' };
      if (path === '/documents/doc')
        return {
          id: 'doc',
          title: '검증 원문',
          revision_id: 'r1',
          file_type: 'TXT',
          blocks: [],
          size: 10,
        };
      return { items: [] };
    });
});
afterEach(() => {
  sessionStorage.clear();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function start() {
  render(
    <HomeFeedbackProvider>
      <App />
      <Observe />
    </HomeFeedbackProvider>,
  );
  fireEvent.change(
    await screen.findByRole('textbox', { name: '링크 또는 메모' }),
    { target: { value: '확인을 기다리는 원본' } },
  );
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  await waitFor(() => expect(state.mood).toBe('saving'));
}
async function route(path: string) {
  await act(async () => {
    location.hash = '#' + path;
    dispatchEvent(new Event('hashchange'));
  });
}
it.each(['saved', 'error'] as const)(
  '화면 왕복 중 저장 반응을 유지하고 원래 작업의 %s 응답으로 정리한다',
  async (result) => {
    const original = vi.mocked(api).getMockImplementation()!;
    let resolve!: (v: unknown) => void, reject!: (e: Error) => void;
    vi.mocked(api).mockImplementation((path, ...args) =>
      path === '/captures'
        ? new Promise((yes, no) => {
            resolve = yes;
            reject = no;
          })
        : original(path, ...args),
    );
    await start();
    const id = state.capture?.id;
    await route('/reader/doc');
    await screen.findByRole('link', { name: '원본 다운로드' });
    expect(state.mood).toBe('saving');
    await route('/capture');
    await screen.findByRole('textbox', { name: '링크 또는 메모' });
    expect(state.capture?.state).toBe('saving');
    await act(async () =>
      result === 'saved'
        ? resolve({ id: 'stored', title: '원본' })
        : reject(new Error('검증 오류')),
    );
    await waitFor(() => expect(state.mood).toBe(result));
    expect(state.capture?.id).toBe(id);
    expect(state.capture?.state).toBe(result);
    expect(Object.keys(state.saves)).toHaveLength(0);
  },
);
it('세션이 교체된 뒤 늦은 저장 완료가 새 세션의 캐릭터 반응을 만들지 않는다', async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  let complete!: (v: unknown) => void;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/captures'
      ? new Promise((resolve) => {
          complete = resolve;
        })
      : original(path, ...args),
  );
  await start();
  sessionId = 'session-b';
  await act(async () =>
    source.onmessage?.({
      data: JSON.stringify({ id: 101, kind: 'document.processed', data: {} }),
    }),
  );
  await waitFor(() => expect(state.mood).toBe('idle'));
  await act(async () => complete({ id: 'old', title: '이전 원본' }));
  expect(state.mood).toBe('idle');
  expect(state.capture).toBeUndefined();
  expect(Object.keys(state.saves)).toHaveLength(0);
  expect(screen.queryByText('이전 원본 · 원본 저장 완료')).toBeNull();
});

it('세션 교체 후에는 이전 일괄 업로드의 남은 파일을 보내지 않는다', async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  let complete!: (value: unknown) => void;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/uploads'
      ? new Promise((resolve) => {
          complete = resolve;
        })
      : original(path, ...args),
  );
  render(
    <HomeFeedbackProvider>
      <App />
      <Observe />
    </HomeFeedbackProvider>,
  );
  fireEvent.change(await screen.findByLabelText('보관할 파일 선택'), {
    target: {
      files: [
        new File(['first'], 'first.txt'),
        new File(['second'], 'second.txt'),
      ],
    },
  });
  await waitFor(() => expect(state.mood).toBe('saving'));
  sessionId = 'session-b';
  await act(async () =>
    source.onmessage?.({
      data: JSON.stringify({ id: 101, kind: 'document.processed', data: {} }),
    }),
  );
  await waitFor(() => expect(state.mood).toBe('idle'));
  await act(async () => complete({ id: 'old-file', title: 'first' }));
  expect(
    vi.mocked(api).mock.calls.filter(([path]) => path === '/uploads'),
  ).toHaveLength(1);
  expect(state.capture).toBeUndefined();
  expect(screen.queryByText('1개 원본 저장 완료')).toBeNull();
});
