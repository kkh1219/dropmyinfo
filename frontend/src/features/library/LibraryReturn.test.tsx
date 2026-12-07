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
let session = 'owner-a',
  fail = false,
  removeFirst = false,
  version = 1;
let localValues = new Map<string, string>();
let source: { onerror: (() => void) | null };
const doc = (id: string) => ({
  id,
  title: id === 'a' ? '선택 자료 A' : '선택 자료 B',
  file_type: 'TXT',
  summary: '본문 ' + version,
  ai_allowed: version === 1,
  revision_id: 'r1',
  blocks: [],
  size: 20,
});
beforeEach(() => {
  localValues = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => localValues.get(k) ?? null,
    setItem: (k: string, v: string) => localValues.set(k, String(v)),
    removeItem: (k: string) => localValues.delete(k),
    clear: () => localValues.clear(),
  });
  sessionStorage.clear();
  localStorage.clear();
  location.hash = '#/find';
  session = 'owner-a';
  fail = false;
  removeFirst = false;
  version = 1;
  vi.stubGlobal(
    'EventSource',
    class {
      onmessage = null;
      onerror = null;
      constructor() {
        source = this;
      }
      close() {}
    },
  );
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path, _method, body) => {
      if (path === '/app-state')
        return {
          authenticated: true,
          session_id: session,
          features: { home_mascot: false },
        };
      if (path === '/topics')
        return { items: [{ id: 'topic-a', name: '분류 A' }] };
      if (path === '/search') {
        if (fail) throw Error('검증용 검색 장애');
        const b = body as { cursor: number };
        return {
          items: b.cursor ? [doc('b')] : removeFirst ? [] : [doc('a')],
          total: 2,
          next_cursor: b.cursor ? null : 40,
          search_token: 'fresh-' + version,
        };
      }
      if (path.startsWith('/documents?'))
        return {
          items: removeFirst ? [] : [doc('a')],
          total: removeFirst ? 0 : 1,
          next_cursor: null,
        };
      if (path === '/documents/a') return doc('a');
      if (path === '/documents/b') return doc('b');
      if (path === '/scope-snapshots')
        return { id: 'scope', eligible_count: 1, refs: [] };
      return { items: [], state: 'WAITING_AUTH' };
    });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
  localValues.clear();
  vi.unstubAllGlobals();
});
async function route(path: string) {
  await act(async () => {
    location.hash = '#' + path;
    dispatchEvent(new Event('hashchange'));
  });
}
async function start() {
  render(<App />);
  await screen.findByLabelText('자료 검색');
  await screen.findByRole('button', { name: '선택 자료 A' });
}
async function search() {
  fireEvent.change(screen.getByLabelText('자료 검색'), {
    target: { value: '완료한 검색' },
  });
  fireEvent.click(screen.getByRole('button', { name: '찾기' }));
  await waitFor(() =>
    expect(vi.mocked(api).mock.calls.some(([p]) => p === '/search')).toBe(true),
  );
  await screen.findByRole('button', { name: '선택 자료 A' });
}
async function read(id = 'a') {
  fireEvent.click(
    screen.getByRole('button', {
      name: id === 'a' ? '선택 자료 A' : '선택 자료 B',
    }),
  );
  await screen.findByRole('link', { name: '원본 다운로드' });
}
it('원문 왕복 뒤 검색어·형식·주제·선택을 유지하고 최신 자료를 다시 조회한다', async () => {
  await start();
  await search();
  fireEvent.change(screen.getByLabelText('파일 형식'), {
    target: { value: 'TXT' },
  });
  fireEvent.change(screen.getByLabelText('주제'), {
    target: { value: 'topic-a' },
  });
  await screen.findByRole('button', { name: '선택 자료 A' });
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  await read();
  version = 2;
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '완료한 검색',
  );
  expect((screen.getByLabelText('파일 형식') as HTMLSelectElement).value).toBe(
    'TXT',
  );
  expect((screen.getByLabelText('주제') as HTMLSelectElement).value).toBe(
    'topic-a',
  );
  expect(
    (
      screen.getByRole('checkbox', {
        name: '선택 자료 A 선택',
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  expect(screen.getByText('본문 2')).toBeDefined();
  expect(screen.getByText('외부 AI 제외')).toBeDefined();
});
it('아직 제출하지 않은 입력을 보존하되 왕복 조회와 더 보기는 마지막 실행 조건을 사용한다', async () => {
  await start();
  await search();
  fireEvent.change(screen.getByLabelText('자료 검색'), {
    target: { value: '아직 제출하지 않은 입력' },
  });
  await read();
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 A' });
  fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
  await screen.findByRole('button', { name: '선택 자료 B' });
  const queries = vi
    .mocked(api)
    .mock.calls.filter(([p]) => p === '/search')
    .map(([, , b]) => (b as { query: string }).query);
  expect(queries.every((q) => q === '완료한 검색')).toBe(true);
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '아직 제출하지 않은 입력',
  );
});
it('이미 펼친 페이지와 남아 있는 선택을 복구하고 삭제된 선택만 정리한다', async () => {
  await start();
  await search();
  fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
  await screen.findByRole('button', { name: '선택 자료 B' });
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 B 선택' }));
  await read('b');
  removeFirst = true;
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 B' });
  expect(
    screen.queryByRole('checkbox', { name: '선택 자료 A 선택' }),
  ).toBeNull();
  expect(
    (
      screen.getByRole('checkbox', {
        name: '선택 자료 B 선택',
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  expect(screen.getByText(/1개 선택/)).toBeDefined();
});
it('서버 새 소식으로 다시 조회해도 현재 선택을 지우지 않는다', async () => {
  await start();
  await search();
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  version = 2;
  await act(async () => source.onerror?.());
  await screen.findByText('본문 2');
  expect(
    (
      screen.getByRole('checkbox', {
        name: '선택 자료 A 선택',
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
});
it('늦은 이전 검색 실패가 최신 필터의 결과와 오류를 덮지 않는다', async () => {
  await start();
  await search();
  const original = vi.mocked(api).getMockImplementation()!;
  let reject!: (e: Error) => void;
  vi.mocked(api).mockImplementation((path, method, body, ...args) =>
    path === '/search' &&
    (body as any).filters.type === 'TXT' &&
    !(body as any).filters.topic
      ? new Promise((_yes, no) => {
          reject = no;
        })
      : original(path, method, body, ...args),
  );
  fireEvent.change(screen.getByLabelText('파일 형식'), {
    target: { value: 'TXT' },
  });
  await waitFor(() => expect(reject).toBeTypeOf('function'));
  fireEvent.change(screen.getByLabelText('주제'), {
    target: { value: 'topic-a' },
  });
  await screen.findByRole('button', { name: '선택 자료 A' });
  await act(async () => reject(Error('늦은 이전 오류')));
  expect(screen.queryByText('늦은 이전 오류')).toBeNull();
  expect(screen.getByRole('button', { name: '선택 자료 A' })).toBeDefined();
});
it('복귀 조회가 실패하면 오래된 결과/질문 범위를 숨기고 같은 조건으로 다시 불러온다', async () => {
  await start();
  await search();
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  await read();
  fail = true;
  await route('/find');
  await screen.findByText('검증용 검색 장애');
  expect(screen.queryByRole('button', { name: '선택 자료 A' })).toBeNull();
  expect(
    (
      screen.getByRole('button', {
        name: '이 범위에 질문',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fail = false;
  version = 2;
  fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect(
    (
      screen.getByRole('checkbox', {
        name: '선택 자료 A 선택',
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  fireEvent.click(screen.getByRole('button', { name: '이 범위에 질문' }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/scope-snapshots', 'POST', {
      search_token: 'fresh-2',
    }),
  );
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
});
it('검색 화면의 스크롤을 복구하고 검색어·선택을 URL/브라우저 저장소에 기록하지 않는다', async () => {
  await start();
  await search();
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  const main = document.querySelector('main')!;
  main.scrollTop = 430;
  fireEvent.scroll(main);
  await read();
  main.scrollTop = 0;
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 A' });
  await waitFor(() => expect(main.scrollTop).toBe(430));
  expect(location.hash).toBe('#/find');
  expect([...localValues.values()].some((v) => v.includes('완료한 검색'))).toBe(
    false,
  );
  expect(
    [sessionStorage].some((s) =>
      Object.keys(s).some(
        (k) =>
          s.getItem(k)?.includes('완료한 검색') ||
          s.getItem(k)?.includes('"a"'),
      ),
    ),
  ).toBe(false);
});
it('세션이 바뀌면 이전 검색과 선택을 복구하지 않는다', async () => {
  await start();
  await search();
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  await read();
  session = 'owner-b';
  await act(async () => source.onerror?.());
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '',
  );
  expect(
    (
      screen.getByRole('checkbox', {
        name: '선택 자료 A 선택',
      }) as HTMLInputElement
    ).checked,
  ).toBe(false);
});
it('화면을 떠난 뒤 늦은 범위 응답이 다른 화면을 질문 화면으로 바꾸지 않는다', async () => {
  await start();
  await search();
  const original = vi.mocked(api).getMockImplementation()!;
  let resolve!: (v: unknown) => void;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/scope-snapshots'
      ? new Promise((yes) => {
          resolve = yes;
        })
      : original(path, ...args),
  );
  fireEvent.click(screen.getByRole('button', { name: '이 범위에 질문' }));
  await waitFor(() => expect(resolve).toBeTypeOf('function'));
  await route('/capture');
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  await act(async () => resolve({ id: 'late-scope', eligible_count: 1 }));
  expect(location.hash).toBe('#/capture');
  expect(sessionStorage.getItem('dropmyinfo:scope')).toBeNull();
});

it('기록의 메모 탭과 찾기의 검색·선택이 서로 섞이지 않는다', async () => {
  await start();
  await search();
  fireEvent.click(screen.getByRole('checkbox', { name: '선택 자료 A 선택' }));
  await route('/library');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '',
  );
  fireEvent.click(screen.getByRole('button', { name: '메모' }));
  await screen.findByText('아직 작성한 메모가 없습니다.');
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '완료한 검색',
  );
  expect(
    (
      screen.getByRole('checkbox', {
        name: '선택 자료 A 선택',
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  await route('/library');
  await screen.findByText('아직 작성한 메모가 없습니다.');
  expect(screen.queryByLabelText('자료 검색')).toBeNull();
});
it('주소로 명시한 새 검색은 별도로 열고 같은 주소의 원문 왕복은 문맥을 유지한다', async () => {
  location.hash = '#/find?q=시작검색';
  render(<App />);
  await screen.findByRole('button', { name: '선택 자료 A' });
  fireEvent.change(screen.getByLabelText('파일 형식'), {
    target: { value: 'TXT' },
  });
  await screen.findByRole('button', { name: '선택 자료 A' });
  fireEvent.change(screen.getByLabelText('자료 검색'), {
    target: { value: '제출 전 새 입력' },
  });
  await read();
  await route('/find?q=시작검색');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '제출 전 새 입력',
  );
  expect((screen.getByLabelText('파일 형식') as HTMLSelectElement).value).toBe(
    'TXT',
  );
  await route('/find?q=다른검색');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('자료 검색') as HTMLInputElement).value).toBe(
    '다른검색',
  );
  expect((screen.getByLabelText('파일 형식') as HTMLSelectElement).value).toBe(
    '',
  );
});
it('새 필터로 바꾼 뒤 늦은 범위 오류를 현재 검색 오류처럼 표시하지 않는다', async () => {
  await start();
  await search();
  const original = vi.mocked(api).getMockImplementation()!;
  let reject!: (e: Error) => void;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/scope-snapshots'
      ? new Promise((_yes, no) => {
          reject = no;
        })
      : original(path, ...args),
  );
  fireEvent.click(screen.getByRole('button', { name: '이 범위에 질문' }));
  await waitFor(() => expect(reject).toBeTypeOf('function'));
  fireEvent.change(screen.getByLabelText('파일 형식'), {
    target: { value: 'TXT' },
  });
  await screen.findByRole('button', { name: '선택 자료 A' });
  await act(async () => reject(Error('이전 범위 오류')));
  expect(screen.queryByText('이전 범위 오류')).toBeNull();
});
it('복귀 중 삭제된 주제의 필터를 모든 주제로 잘못 표시하지 않는다', async () => {
  await start();
  await search();
  fireEvent.change(screen.getByLabelText('주제'), {
    target: { value: 'topic-a' },
  });
  await screen.findByRole('button', { name: '선택 자료 A' });
  await read();
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/topics'
      ? Promise.resolve({ items: [] })
      : original(path, ...args),
  );
  await route('/find');
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect((screen.getByLabelText('주제') as HTMLSelectElement).value).toBe(
    'topic-a',
  );
  expect(
    screen.getByRole('option', { name: '선택한 주제 · 목록 확인 필요' }),
  ).toBeDefined();
});

it('더 보기 실패 뒤에는 기존 결과로 질문 범위를 만들지 않고 다시 조회한다', async () => {
  await start();
  await search();
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation((path, method, body, ...args) =>
    path === '/search' && (body as any).cursor
      ? Promise.reject(Error('추가 페이지 장애'))
      : original(path, method, body, ...args),
  );
  fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
  await screen.findByText('추가 페이지 장애');
  expect(
    (
      screen.getByRole('button', {
        name: '이 범위에 질문',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (screen.getByRole('button', { name: '공간으로 보기' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
  await waitFor(() =>
    expect(screen.queryByText('추가 페이지 장애')).toBeNull(),
  );
  expect(screen.getByRole('button', { name: '선택 자료 A' })).toBeDefined();
});

it('이미 표시된 질문 범위 오류도 새 검색 조건에서는 남기지 않는다', async () => {
  await start();
  await search();
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/scope-snapshots'
      ? Promise.reject(Error('이전 질문 범위 실패'))
      : original(path, ...args),
  );
  fireEvent.click(screen.getByRole('button', { name: '이 범위에 질문' }));
  await screen.findByText('이전 질문 범위 실패');
  fireEvent.change(screen.getByLabelText('파일 형식'), {
    target: { value: 'TXT' },
  });
  await screen.findByRole('button', { name: '선택 자료 A' });
  expect(screen.queryByText('이전 질문 범위 실패')).toBeNull();
});
