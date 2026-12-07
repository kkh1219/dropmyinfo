// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from '@testing-library/react';
import Capture from './Capture';
import Ask from './Ask';
import Login from './Login';
import DocumentTree from '../features/workspace/DocumentTree';
import { api } from '../api';
import { Ctx } from '../ui';
const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
  'node:crypto',
);

vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
const found = {
  items: [
    {
      id: 'doc-a',
      title: '실제 저장 자료',
      file_type: 'PDF',
      summary: '근거 본문',
    },
  ],
  total: 1,
  search_token: 'search-a',
  mode: 'hybrid',
};
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  location.hash = '';
  sessionStorage.clear();
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path) => {
    if (path.startsWith('/documents?')) return { items: [], total: 0 };
    if (path === '/ai/status') return { state: 'COST_POLICY_UNVERIFIED' };
    if (path === '/search') return found;
    if (path === '/scope-snapshots')
      return {
        id: 'scope-a',
        eligible_count: 1,
        total: 1,
        excluded: [],
        expires_at: '2099-01-01',
      };
    return {};
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('홈에서 자료 검색과 파일 넣기를 함께 제공하고 검색은 생성 AI를 호출하지 않는다', async () => {
  render(<Capture />);
  const input = screen.getByRole('searchbox', { name: '내 저장 자료 검색' });
  expect(screen.getByRole('region', { name: '자료 넣기' })).toBeDefined();
  fireEvent.change(input, { target: { value: '  브랜드 사례  ' } });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByText('실제 저장 자료');
  expect(api).toHaveBeenCalledWith(
    '/search',
    'POST',
    expect.objectContaining({ query: '브랜드 사례' }),
    expect.any(AbortSignal),
  );
  expect(screen.getByText(/ · 의미·본문 검색$/)).toBeDefined();
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
});

it('공백 검색은 제출할 수 없다', () => {
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '   ' } });
  expect(
    (screen.getByRole('button', { name: '내 자료 찾기' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/search')).toBe(false);
});

it('빈 캔버스의 중앙 버튼으로 파일 선택을 시작한다', () => {
  const view = render(<Capture />);
  const input =
    view.container.querySelector<HTMLInputElement>('input[type=file]')!;
  const click = vi.spyOn(input, 'click').mockImplementation(() => {});
  fireEvent.click(
    screen.getByRole('button', { name: '빈 공간을 눌러 파일 추가' }),
  );
  expect(click).toHaveBeenCalledOnce();
});

it('검색 결과가 없으면 기존 검색어를 선택해 바로 고칠 수 있다', async () => {
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/search'
      ? { items: [], total: 0, search_token: 'empty', mode: 'lexical' }
      : { items: [] },
  );
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '바꿀 검색어' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  fireEvent.click(
    await screen.findByRole('button', { name: '검색어 다시 입력' }),
  );
  const field = screen.getByRole('searchbox') as HTMLInputElement;
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe('바꿀 검색어');
  expect(field.selectionStart).toBe(0);
  expect(field.selectionEnd).toBe(field.value.length);
});

it('검색 오류를 확인한 뒤 같은 입력으로 다시 검색할 수 있다', async () => {
  let attempts = 0;
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/search') {
      if (++attempts === 1) throw new Error('일시적인 검색 오류');
      return found;
    }
    return { items: [] };
  });
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '자료' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  fireEvent.click(await screen.findByRole('button', { name: '다시 검색' }));
  await screen.findByText('실제 저장 자료');
  expect(attempts).toBe(2);
});

it('검색 완료 건수를 스크린리더에 안내한다', async () => {
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '자료' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  const status = await screen.findByRole('status', { name: '검색 완료' });
  expect(status.textContent).toContain('1개');
});

it('홈을 떠난 뒤 늦게 끝난 질문 범위 응답은 화면을 이동시키지 않는다', async () => {
  let resolveScope!: (value: unknown) => void;
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/ai/status') return { state: 'READY' };
    if (path === '/search') return found;
    if (path === '/scope-snapshots')
      return new Promise((resolve) => {
        resolveScope = resolve;
      });
    return { items: [] };
  });
  const view = render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '자료' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  fireEvent.click(
    await screen.findByRole('button', { name: '이 결과로 AI에게 질문' }),
  );
  view.unmount();
  location.hash = '#/library';
  await act(async () => {
    resolveScope({ id: 'late', eligible_count: 1 });
  });
  expect(location.hash).toBe('#/library');
  expect(sessionStorage.getItem('dropmyinfo:scope')).toBeNull();
});

it('중앙 파일 넣기 버튼에 키보드 초점을 줄 수 있다', () => {
  render(<Capture />);
  screen
    .getByRole<HTMLButtonElement>('button', {
      name: '빈 공간을 눌러 파일 추가',
    })
    .focus();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: '빈 공간을 눌러 파일 추가' }),
  );
});

it('파일 하나가 실패해도 나머지를 저장하고 합쳐서 알린다', async () => {
  const notify = vi.fn();
  vi.mocked(api).mockImplementation(async (path, _method, body) => {
    if (path === '/uploads') {
      const file = (body as FormData).get('file') as File;
      if (file.name === '실패.txt') throw new Error('파일 처리 실패');
      return { id: file.name, title: file.name };
    }
    return { items: [] };
  });
  const { container } = render(
    <Ctx.Provider value={{ notify, changed: () => {}, tick: 0 }}>
      <Capture />
    </Ctx.Provider>,
  );
  fireEvent.change(container.querySelector('input[type=file]')!, {
    target: {
      files: ['처음.txt', '실패.txt', '마지막.txt'].map(
        (name) => new File(['원본'], name),
      ),
    },
  });
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(
      expect.stringMatching(/2개 원본 저장 완료.*1개 저장 결과 미확인/),
    ),
  );
  expect(
    vi.mocked(api).mock.calls.filter(([path]) => path === '/uploads'),
  ).toHaveLength(3);
});

it('AI 사용 가능 상태여도 허용된 본문이 없는 결과는 질문 화면으로 넘기지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/ai/status') return { state: 'READY' };
    if (path === '/search') return found;
    if (path === '/scope-snapshots') return { id: 'none', eligible_count: 0 };
    return { items: [] };
  });
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '자료' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByText('실제 저장 자료');
  fireEvent.click(
    screen.getByRole('button', { name: '이 결과로 AI에게 질문' }),
  );
  await screen.findByText(/외부 AI 사용이 허용된 본문이 없습니다/);
  expect(location.hash).toBe('');
  expect(vi.mocked(api).mock.calls.some(([path]) => path === '/answers')).toBe(
    false,
  );
});

it('AI 비용 조건 미확인에서는 검색 결과가 있어도 질문 범위나 답변을 만들지 않는다', async () => {
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '브랜드 사례' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByText('실제 저장 자료');
  const ask = screen.getByRole('button', { name: '이 결과로 AI에게 질문' });
  expect((ask as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(ask);
  expect(
    vi
      .mocked(api)
      .mock.calls.some(([p]) => ['/scope-snapshots', '/answers'].includes(p)),
  ).toBe(false);
});

it('AI 질문은 실제 검색 범위와 제출했던 검색어를 전달하고 생성은 자동 실행하지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/ai/status') return { state: 'READY' };
    if (path === '/search') return found;
    if (path === '/scope-snapshots')
      return {
        id: 'scope-a',
        eligible_count: 1,
        total: 1,
        excluded: [],
        expires_at: '2099-01-01',
      };
    return { items: [] };
  });
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '브랜드 사례' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByText('실제 저장 자료');
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '아직 검색하지 않은 내용' },
  });
  fireEvent.click(
    screen.getByRole('button', { name: '이 결과로 AI에게 질문' }),
  );
  await waitFor(() =>
    expect(location.hash).toBe(
      '#/ask?question=' + encodeURIComponent('브랜드 사례'),
    ),
  );
  expect(api).toHaveBeenCalledWith('/scope-snapshots', 'POST', {
    search_token: 'search-a',
  });
  expect(JSON.parse(sessionStorage.getItem('dropmyinfo:scope')!).id).toBe(
    'scope-a',
  );
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
});

it('본문 검색만 수행되면 의미 검색으로 표시하지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/search' ? { ...found, mode: 'lexical' } : { items: [] },
  );
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '브랜드' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByText(/ · 본문 검색$/);
  expect(screen.queryByText(/의미·본문 검색/)).toBeNull();
});

it('검색 실패를 결과 없음으로 바꾸지 않으며 입력을 보존한다', async () => {
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/search') throw new Error('검색 서버 연결 실패');
    return { items: [] };
  });
  render(<Capture />);
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '내 질문' },
  });
  fireEvent.click(screen.getByRole('button', { name: '내 자료 찾기' }));
  await screen.findByText('검색 서버 연결 실패');
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(
    '내 질문',
  );
  expect(
    screen.queryByText('일치하는 자료가 없습니다. 단서를 바꿔 찾아보세요.'),
  ).toBeNull();
});

it('사이드바 트리 로딩 중 빈 자료함이라고 표시하지 않는다', () => {
  vi.mocked(api).mockImplementation(() => new Promise(() => {}));
  render(<DocumentTree />);
  expect(screen.getByText('분류를 불러오고 있어요.')).toBeDefined();
  expect(
    screen.queryByText('좋은 자료를 발견하면, 여기에 넣어두세요.'),
  ).toBeNull();
});

it('사이드바 트리 조회 오류를 빈 자료함과 구별한다', async () => {
  vi.mocked(api).mockRejectedValue(new Error('최근 자료 연결 실패'));
  render(<DocumentTree />);
  await screen.findByText('최근 자료 연결 실패');
  expect(
    screen.queryByText('좋은 자료를 발견하면, 여기에 넣어두세요.'),
  ).toBeNull();
});

it('파일 원본 저장이 확정되기 전에는 완료 알림을 표시하지 않는다', async () => {
  const notify = vi.fn();
  let saved!: (value: unknown) => void;
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/uploads'
      ? new Promise((resolve) => {
          saved = resolve;
        })
      : { items: [] },
  );
  const { container } = render(
    <Ctx.Provider value={{ notify, changed: () => {}, tick: 0 }}>
      <Capture />
    </Ctx.Provider>,
  );
  fireEvent.change(container.querySelector('input[type=file]')!, {
    target: { files: [new File(['원본'], '자료.txt', { type: 'text/plain' })] },
  });
  expect(notify).not.toHaveBeenCalled();
  await waitFor(() => expect(saved).toBeTypeOf('function'));
  saved({ id: 'stored', title: '자료.txt' });
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(
      expect.stringContaining('원본 저장 완료'),
    ),
  );
});

it('AI 질문 화면은 전달된 질문을 채우고 사용자 제출 전에는 답변을 요청하지 않는다', async () => {
  render(<Ask documentId={null} initialQuestion="브랜드 사례" />);
  await waitFor(() =>
    expect(
      (
        screen.getByRole('textbox', {
          name: '자료에 질문',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe('브랜드 사례'),
  );
  expect(vi.mocked(api).mock.calls.some(([p]) => p === '/answers')).toBe(false);
});

it('로그인은 임의 계정이 아니라 소유자 비밀번호를 사용한다고 설명한다', () => {
  render(<Login configured done={() => {}} />);
  expect(screen.getByText(/소유자 비밀번호/)).toBeDefined();
  expect(screen.queryByRole('textbox', { name: /이메일|아이디/ })).toBeNull();
});
