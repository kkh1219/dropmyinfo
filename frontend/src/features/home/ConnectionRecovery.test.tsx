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
let connected = true,
  session = 'session-a',
  authenticated = true;
let source: {
  onerror: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
};
beforeEach(() => {
  sessionStorage.clear();
  location.hash = '#/capture';
  connected = true;
  session = 'session-a';
  authenticated = true;
  vi.stubGlobal(
    'EventSource',
    class {
      onerror = null;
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
      if (path === '/app-state') {
        if (!connected) throw new TypeError('Failed to fetch');
        return {
          authenticated,
          owner_configured: true,
          session_id: authenticated ? session : undefined,
          features: { home_mascot: false },
          event_cursor: 100,
        };
      }
      if (path === '/session/logout') {
        authenticated = false;
        return { signed_out: true };
      }
      if (path === '/captures') return { id: 'stored', title: '확정 원본' };
      if (path === '/ai/status') return { state: 'COST_POLICY_UNVERIFIED' };
      return { items: [], total: 0 };
    });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
async function start() {
  render(<App />);
  const field = await screen.findByRole('textbox', { name: '링크 또는 메모' });
  fireEvent.change(field, { target: { value: '끊겨도 보존할 미저장 초안' } });
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '작성 중 검색어' },
  });
  return field;
}
async function disconnect() {
  connected = false;
  await act(async () => source.onerror?.());
  await screen.findByRole('button', { name: '다시 연결' });
}

it('서버 이벤트가 아직 연결 중이어도 브라우저의 연결 끊김을 감지한다', async () => {
  await start();
  connected = false;
  await act(async () => window.dispatchEvent(new Event('offline')));
  await screen.findByRole('button', { name: '다시 연결' });
});

it('연결 오류에도 입력 화면을 유지하고 수동 재연결 뒤 같은 초안과 검색어를 이어간다', async () => {
  await start();
  await disconnect();
  expect(
    (
      screen.getByRole('textbox', {
        name: '링크 또는 메모',
      }) as HTMLTextAreaElement
    ).value,
  ).toBe('끊겨도 보존할 미저장 초안');
  connected = true;
  fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '다시 연결' })).toBeNull(),
  );
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(
    '작성 중 검색어',
  );
});
it('네트워크가 돌아오면 새로고침 없이 자동으로 재연결한다', async () => {
  await start();
  await disconnect();
  connected = true;
  await act(async () => dispatchEvent(new Event('online')));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: '다시 연결' })).toBeNull(),
  );
  expect(
    (
      screen.getByRole('textbox', {
        name: '링크 또는 메모',
      }) as HTMLTextAreaElement
    ).value,
  ).toBe('끊겨도 보존할 미저장 초안');
});
it('같은 탭을 새로 열어도 검증된 동일 세션의 초안과 허용 선택을 복구한다', async () => {
  const view = render(<App />);
  fireEvent.change(
    await screen.findByRole('textbox', { name: '링크 또는 메모' }),
    { target: { value: '새로고침 보호 초안' } },
  );
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'ChatGPT로 요약·분류 허용' }),
  );
  view.unmount();
  render(<App />);
  expect(
    (
      (await screen.findByRole('textbox', {
        name: '링크 또는 메모',
      })) as HTMLTextAreaElement
    ).value,
  ).toBe('새로고침 보호 초안');
  expect(
    (
      screen.getByRole('checkbox', {
        name: 'ChatGPT로 요약·분류 허용',
      }) as HTMLInputElement
    ).checked,
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  await waitFor(() =>
    expect(
      (
        screen.getByRole('textbox', {
          name: '링크 또는 메모',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe(''),
  );
  cleanup();
  render(<App />);
  expect(
    (
      (await screen.findByRole('textbox', {
        name: '링크 또는 메모',
      })) as HTMLTextAreaElement
    ).value,
  ).toBe('');
});
it('다른 로그인 세션에서는 이전 초안을 복구하지 않는다', async () => {
  await start();
  cleanup();
  session = 'session-b';
  render(<App />);
  expect(
    (
      (await screen.findByRole('textbox', {
        name: '링크 또는 메모',
      })) as HTMLTextAreaElement
    ).value,
  ).toBe('');
  expect(
    [...Array(sessionStorage.length)]
      .map((_, i) => sessionStorage.key(i))
      .some((k) => k?.endsWith('session-a')),
  ).toBe(false);
});
it('브라우저 임시 보관이 막혀도 초안은 유지하고 실제 저장 불가 상태를 알린다', async () => {
  vi.spyOn(Object.getPrototypeOf(sessionStorage), 'setItem').mockImplementation(
    () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    },
  );
  expect(() => sessionStorage.setItem('probe', 'x')).toThrow();
  await start();
  await screen.findByText(/임시 보관을 사용할 수 없습니다/);
  expect(
    (
      screen.getByRole('textbox', {
        name: '링크 또는 메모',
      }) as HTMLTextAreaElement
    ).value,
  ).toBe('끊겨도 보존할 미저장 초안');
});

it('온라인 이벤트 없이 서버만 재시작돼도 재시도 타이머로 복구한다', async () => {
  await start();
  vi.useFakeTimers();
  connected = false;
  await act(async () => source.onerror?.());
  expect(screen.getByRole('button', { name: '다시 연결' })).toBeDefined();
  connected = true;
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(screen.queryByRole('button', { name: '다시 연결' })).toBeNull();
  expect(
    (
      screen.getByRole('textbox', {
        name: '링크 또는 메모',
      }) as HTMLTextAreaElement
    ).value,
  ).toBe('끊겨도 보존할 미저장 초안');
});
it('확인된 로그아웃 응답 뒤에는 늦은 이전 세션 응답이 화면을 되살리지 않는다', async () => {
  await start();
  const original = vi.mocked(api).getMockImplementation()!;
  let delayed!: (value: unknown) => void;
  let first = true;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/app-state' && first
      ? ((first = false),
        new Promise((resolve) => {
          delayed = resolve;
        }))
      : original(path, ...args),
  );
  await act(async () =>
    source.onmessage?.({
      data: JSON.stringify({ id: 101, kind: 'document.processed', data: {} }),
    }),
  );
  await waitFor(() => expect(delayed).toBeTypeOf('function'));
  fireEvent.click(screen.getByText('로그아웃'));
  await screen.findByRole('heading', { name: '나의 자료함 열기' });
  await act(async () =>
    delayed({
      authenticated: true,
      session_id: 'session-a',
      features: { home_mascot: false },
    }),
  );
  expect(
    screen.getByRole('heading', { name: '나의 자료함 열기' }),
  ).toBeDefined();
  expect(screen.queryByRole('textbox', { name: '링크 또는 메모' })).toBeNull();
});
it('인증 만료가 확인되면 이전 초안을 지우고 로그인 화면으로 돌아간다', async () => {
  await start();
  authenticated = false;
  await act(async () => source.onerror?.());
  await screen.findByRole('heading', { name: '나의 자료함 열기' });
  expect(
    Object.keys(sessionStorage).filter((k) =>
      k.startsWith('dropmyinfo:home-draft:'),
    ),
  ).toHaveLength(0);
});
