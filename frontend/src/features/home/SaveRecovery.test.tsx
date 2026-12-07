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
import { api, ApiError } from '../../api';
const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
  'node:crypto',
);
vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
let session = 'owner-a',
  lose = true;
let documents: Map<string, { id: string; title: string }>;
let submissions: {
  path: string;
  key: string;
  allowed: unknown;
  content: unknown;
}[];
let source: { onerror: (() => void) | null };
beforeEach(() => {
  sessionStorage.clear();
  location.hash = '#/capture';
  session = 'owner-a';
  lose = true;
  documents = new Map();
  submissions = [];
  vi.stubGlobal('crypto', webcrypto);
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
    .mockImplementation(async (path, _method, body) => {
      if (path === '/app-state')
        return {
          authenticated: true,
          session_id: session,
          features: { home_mascot: false },
        };
      if (path === '/ai/status') return { state: 'WAITING_AUTH' };
      if (path === '/captures' || path === '/uploads') {
        const form = body instanceof FormData;
        const b = body as Record<string, unknown>;
        const id = String(
          form ? body.get('idempotency_key') : b.idempotency_key,
        );
        const content = form ? (body.get('file') as File).name : b.content;
        submissions.push({
          path,
          key: id,
          allowed: form ? body.get('ai_allowed') : b.ai_allowed,
          content,
        });
        if (!documents.has(id))
          documents.set(id, {
            id: 'doc-' + documents.size,
            title: String(content),
          });
        if (lose && (path === '/captures' || content === 'second.txt'))
          throw new TypeError('Failed to fetch');
        return documents.get(id);
      }
      return { items: [] };
    });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const field = () =>
  screen.getByRole('textbox', {
    name: '링크 또는 메모',
  }) as HTMLTextAreaElement;
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
async function start(content = '응답이 끊긴 검증 원문') {
  render(<App />);
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  fireEvent.change(field(), { target: { value: content } });
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'ChatGPT로 요약·분류 허용' }),
  );
}
async function failed() {
  await screen.findByRole('button', { name: '저장 결과 다시 확인' });
}
it('완료 응답만 잃은 텍스트를 다시 저장해도 같은 요청으로 자료 하나만 남긴다', async () => {
  await start();
  save();
  await failed();
  expect(documents.size).toBe(1);
  lose = false;
  save();
  await waitFor(() => expect(field().value).toBe(''));
  expect(submissions).toHaveLength(2);
  expect(submissions[1].key).toBe(submissions[0].key);
  expect(documents.size).toBe(1);
  expect(
    screen.queryByRole('button', { name: '저장 결과 다시 확인' }),
  ).toBeNull();
});
it('새로고침에 해당하는 재진입 뒤 자동 제출하지 않고 이전 요청을 확인한다', async () => {
  await start();
  save();
  await failed();
  const id = submissions[0].key;
  cleanup();
  render(<App />);
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  expect(submissions).toHaveLength(1);
  await failed();
  lose = false;
  fireEvent.change(field(), { target: { value: '새로 작성한 초안' } });
  fireEvent.click(screen.getByRole('button', { name: '저장 결과 다시 확인' }));
  await waitFor(() => expect(submissions).toHaveLength(2));
  expect(submissions[1].key).toBe(id);
  expect(submissions[1].content).toBe('응답이 끊긴 검증 원문');
  expect(field().value).toBe('새로 작성한 초안');
  expect(documents.size).toBe(1);
});
it('확인 전 AI 선택을 바꿔도 새 요청을 만들지 않고 명시적인 확인은 원래 선택을 보존한다', async () => {
  await start();
  save();
  await failed();
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'ChatGPT로 요약·분류 허용' }),
  );
  save();
  await act(async () => {});
  expect(submissions).toHaveLength(1);
  lose = false;
  fireEvent.click(screen.getByRole('button', { name: '저장 결과 다시 확인' }));
  await waitFor(() => expect(submissions).toHaveLength(2));
  expect(submissions[1].allowed).toBe(false);
  expect(submissions[1].key).toBe(submissions[0].key);
});
it('파일 묶음 재선택은 확인된 파일을 건너뛰고 미확인 파일만 같은 번호로 확인한다', async () => {
  await start('');
  const select = () =>
    fireEvent.change(screen.getByLabelText('보관할 파일 선택'), {
      target: {
        files: [
          new File(['one'], 'first.txt'),
          new File(['two'], 'second.txt'),
        ],
      },
    });
  select();
  await screen.findByRole('button', { name: '파일 저장 결과 다시 확인' });
  expect(submissions).toHaveLength(2);
  expect(documents.size).toBe(2);
  lose = false;
  select();
  await waitFor(() => expect(submissions).toHaveLength(3));
  expect(submissions[2].key).toBe(submissions[1].key);
  expect(documents.size).toBe(2);
});
it('같은 이름과 크기여도 파일 내용이 다르면 다른 저장으로 구분한다', async () => {
  await start('');
  fireEvent.change(screen.getByLabelText('보관할 파일 선택'), {
    target: { files: [new File(['aaa'], 'second.txt', { lastModified: 1 })] },
  });
  await screen.findByRole('button', { name: '파일 저장 결과 다시 확인' });
  lose = false;
  fireEvent.change(screen.getByLabelText('보관할 파일 선택'), {
    target: { files: [new File(['bbb'], 'second.txt', { lastModified: 1 })] },
  });
  await waitFor(() => expect(submissions).toHaveLength(2));
  expect(submissions[1].key).not.toBe(submissions[0].key);
  expect(documents.size).toBe(2);
});
it('확정된 동일 본문을 사용자가 다시 저장하면 새 요청으로 허용한다', async () => {
  lose = false;
  await start();
  const content = field().value;
  save();
  await waitFor(() => expect(field().value).toBe(''));
  fireEvent.change(field(), { target: { value: content } });
  save();
  await waitFor(() => expect(documents.size).toBe(2));
  expect(submissions[1].key).not.toBe(submissions[0].key);
});
it('새 세션은 이전 세션의 미확인 요청을 복구하지 않는다', async () => {
  await start();
  save();
  await failed();
  cleanup();
  session = 'owner-b';
  render(<App />);
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  expect(
    screen.queryByRole('button', { name: '저장 결과 다시 확인' }),
  ).toBeNull();
  expect(field().value).toBe('');
  expect(submissions).toHaveLength(1);
});
it('최초 요청의 명확한 입력 거절은 미확인 저장으로 표시하지 않는다', async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/captures'
      ? Promise.reject(new ApiError('INVALID_CAPTURE', '잘못된 입력', 422))
      : original(path, ...args),
  );
  await start();
  save();
  await screen.findByText(/저장 실패 · 잘못된 입력/);
  expect(
    screen.queryByRole('button', { name: '저장 결과 다시 확인' }),
  ).toBeNull();
  expect(field().value).not.toBe('');
});

it('이미 미확인인 저장의 재시도가 거절되어도 이전 요청을 잊지 않는다', async () => {
  await start();
  save();
  await failed();
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/captures'
      ? Promise.reject(new ApiError('CSRF_REJECTED', '다시 로그인', 403))
      : original(path, ...args),
  );
  fireEvent.click(screen.getByRole('button', { name: '저장 결과 다시 확인' }));
  await screen.findByText(/저장 결과 미확인 ·.*다시 로그인/);
  expect(
    screen.getByRole('button', { name: '저장 결과 다시 확인' }),
  ).toBeDefined();
  expect(documents.size).toBe(1);
});
it('파일 재진입 뒤 원래 AI 선택으로 같은 파일을 확인하고 완료 항목을 지운다', async () => {
  await start('');
  fireEvent.change(screen.getByLabelText('보관할 파일 선택'), {
    target: { files: [new File(['two'], 'second.txt')] },
  });
  await screen.findByRole('button', { name: '파일 저장 결과 다시 확인' });
  const id = submissions[0].key;
  cleanup();
  render(<App />);
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  lose = false;
  fireEvent.click(
    screen.getByRole('button', { name: '파일 저장 결과 다시 확인' }),
  );
  fireEvent.change(screen.getByLabelText('보관할 파일 선택'), {
    target: { files: [new File(['two'], 'second.txt')] },
  });
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: '파일 저장 결과 다시 확인' }),
    ).toBeNull(),
  );
  expect(submissions).toHaveLength(2);
  expect(submissions[1].key).toBe(id);
  expect(submissions[1].allowed).toBe('false');
  expect(documents.size).toBe(1);
});
it('이전 세션의 늦은 통신 오류는 지운 임시 요청을 다시 만들지 않는다', async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  let reject!: (e: Error) => void;
  vi.mocked(api).mockImplementation((path, ...args) =>
    path === '/captures'
      ? new Promise((_yes, no) => {
          reject = no;
        })
      : original(path, ...args),
  );
  await start();
  save();
  await waitFor(() => expect(reject).toBeTypeOf('function'));
  session = 'owner-b';
  await act(async () => source.onerror?.());
  await waitFor(() => expect(field().value).toBe(''));
  await act(async () => reject(new TypeError('Late network error')));
  expect(
    Object.keys(sessionStorage).some(
      (k) => k.startsWith('dropmyinfo:home-save:') && k.endsWith('owner-a'),
    ),
  ).toBe(false);
  expect(
    screen.queryByRole('button', { name: '저장 결과 다시 확인' }),
  ).toBeNull();
});

it('서버 최대 크기를 넘는 파일은 지문 계산이나 전송 전에 거절한다', async () => {
  await start('');
  const file = new File(['synthetic'], 'too-large.txt');
  Object.defineProperty(file, 'size', { value: 201 * 1024 * 1024 });
  const read = vi
    .spyOn(FileReader.prototype, 'readAsArrayBuffer')
    .mockImplementation(() => {
      throw Error('must not read over-limit file');
    });
  fireEvent.change(screen.getByLabelText('보관할 파일 선택'), {
    target: { files: [file] },
  });
  await screen.findByText(/200 MiB/);
  expect(read).not.toHaveBeenCalled();
  expect(submissions).toHaveLength(0);
});
