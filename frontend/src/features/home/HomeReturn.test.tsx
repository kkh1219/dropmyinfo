// @vitest-environment jsdom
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
vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
let currentSession = 'owner-session-a';
let source: { onmessage: ((event: { data: string }) => void) | null };
beforeEach(() => {
  sessionStorage.clear();
  location.hash = '#/capture';
  currentSession = 'owner-session-a';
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
          session_id: currentSession,
          event_cursor: 100,
        };
      if (path === '/ai/status') return { state: 'COST_POLICY_UNVERIFIED' };
      if (path === '/search')
        return {
          items: [{ id: 'doc', title: '원문 확인 자료', file_type: 'TXT' }],
          total: 1,
          mode: 'lexical',
        };
      if (path === '/documents/doc')
        return {
          id: 'doc',
          title: '원문 확인 자료',
          file_type: 'TXT',
          blocks: [],
          revision_id: 'r1',
          size: 10,
        };
      return { items: [], total: 0 };
    });
});
afterEach(() => {
  sessionStorage.clear();
  cleanup();
  vi.unstubAllGlobals();
});
async function navigate(path: string) {
  await act(async () => {
    location.hash = '#' + path;
    dispatchEvent(new Event('hashchange'));
  });
}

it('원문에서 홈으로 돌아오면 작성 초안·허용 선택·검색 입력을 유지하고 마지막 제출 질의를 다시 조회한다', async () => {
  render(<App />);
  const input = await screen.findByRole('textbox', { name: '링크 또는 메모' });
  fireEvent.change(input, { target: { value: '아직 저장하지 않은 초안' } });
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'ChatGPT로 요약·분류 허용' }),
  );
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '제출했던 검색어' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByRole('button', { name: '원문 확인 자료' });
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '아직 제출하지 않은 검색어' },
  });
  fireEvent.click(screen.getByRole('button', { name: '원문 확인 자료' }));
  await screen.findByRole('link', { name: '원본 다운로드' });
  await navigate('/capture');
  expect(
    (
      (await screen.findByRole('textbox', {
        name: '링크 또는 메모',
      })) as HTMLTextAreaElement
    ).value,
  ).toBe('아직 저장하지 않은 초안');
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(
    '아직 제출하지 않은 검색어',
  );
  expect(
    (
      screen.getByRole('checkbox', {
        name: 'ChatGPT로 요약·분류 허용',
      }) as HTMLInputElement
    ).checked,
  ).toBe(false);
  await waitFor(() =>
    expect(
      vi.mocked(api).mock.calls.filter(([p]) => p === '/search'),
    ).toHaveLength(2),
  );
  expect(
    vi.mocked(api).mock.calls.filter(([p]) => p === '/search')[1][2],
  ).toMatchObject({ query: '제출했던 검색어' });
});

it('서버 세션이 바뀌면 이전 세션의 홈 초안과 검색 맥락을 폐기한다', async () => {
  render(<App />);
  fireEvent.change(
    await screen.findByRole('textbox', { name: '링크 또는 메모' }),
    { target: { value: '이전 세션 초안' } },
  );
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '이전 세션 검색' },
  });
  currentSession = 'owner-session-b';
  await act(async () => {
    source.onmessage?.({
      data: JSON.stringify({ id: 101, kind: 'document.processed', data: {} }),
    });
  });
  await waitFor(() =>
    expect(
      (
        screen.getByRole('textbox', {
          name: '링크 또는 메모',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe(''),
  );
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
});

it('저장 응답을 기다리는 중 화면을 왕복해도 같은 초안을 중복 제출하지 않는다', async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  let complete!: (value: unknown) => void;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/captures'
      ? new Promise((resolve) => {
          complete = resolve;
        })
      : original(path, ...args),
  );
  render(<App />);
  fireEvent.change(
    await screen.findByRole('textbox', { name: '링크 또는 메모' }),
    { target: { value: '응답 대기 중인 초안' } },
  );
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  await navigate('/reader/doc');
  await screen.findByRole('link', { name: '원본 다운로드' });
  await navigate('/capture');
  expect(
    (
      (await screen.findByRole('textbox', {
        name: '링크 또는 메모',
      })) as HTMLTextAreaElement
    ).value,
  ).toBe('응답 대기 중인 초안');
  expect(
    (
      screen.getByRole('button', {
        name: '자료 저장',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  await act(async () =>
    complete({ id: 'saved', title: '응답 대기 중인 초안' }),
  );
  await waitFor(() =>
    expect(
      (
        screen.getByRole('textbox', {
          name: '링크 또는 메모',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe(''),
  );
});
