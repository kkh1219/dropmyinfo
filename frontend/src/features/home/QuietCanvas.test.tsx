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
import Capture from '../../screens/Capture';
import { api } from '../../api';
import { Ctx } from '../../ui';
import { HomeFeedbackContext } from '../mascot/home-feedback';
const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
  'node:crypto',
);
vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
let source: { onmessage: ((event: { data: string }) => void) | null };
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  location.hash = '#/capture';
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
          owner_configured: true,
          event_cursor: 100,
        };
      if (path === '/ai/status') return { state: 'WAITING_AUTH' };
      if (path === '/captures') return { id: 'real', title: '김치찌개 레시피' };
      return { items: [] };
    });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('캐릭터는 저장 응답 전 성공하지 않고 실패 시 입력과 오류 상태를 보존한다', async () => {
  const feedback = vi.fn();
  let rejectSave!: (error: Error) => void;
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/captures')
      return new Promise((_resolve, reject) => {
        rejectSave = reject;
      });
    return { state: 'COST_POLICY_UNVERIFIED' };
  });
  render(
    <HomeFeedbackContext.Provider value={feedback}>
      <Capture />
    </HomeFeedbackContext.Provider>,
  );
  fireEvent.change(screen.getByRole('textbox', { name: '링크 또는 메모' }), {
    target: { value: '보존할 메모' },
  });
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  expect(feedback).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'save', state: 'saving' }),
  );
  expect(feedback).not.toHaveBeenCalledWith(
    expect.objectContaining({ state: 'saved' }),
  );
  await act(async () => rejectSave(new Error('저장 실패')));
  expect(feedback).toHaveBeenLastCalledWith(
    expect.objectContaining({ state: 'error' }),
  );
  expect(
    (
      screen.getByRole('textbox', {
        name: '링크 또는 메모',
      }) as HTMLTextAreaElement
    ).value,
  ).toBe('보존할 메모');
});
it('중앙은 설명·아이콘 없는 접근 가능한 파일 선택 버튼이다', () => {
  const view = render(<Capture />);
  const button = screen.getByRole('button', {
    name: '빈 공간을 눌러 파일 추가',
  });
  expect(button.textContent).toBe('');
  expect(button.querySelector('svg')).toBeNull();
  const click = vi
    .spyOn(
      view.container.querySelector<HTMLInputElement>('input[type=file]')!,
      'click',
    )
    .mockImplementation(() => {});
  fireEvent.click(button);
  expect(click).toHaveBeenCalledOnce();
  button.focus();
  expect(document.activeElement).toBe(button);
});
it('반복 저장 후에도 중앙에 영수증이 쌓이지 않고 확정 후 상단 알림만 표시한다', async () => {
  render(<App />);
  const memo = await screen.findByRole('textbox', { name: '링크 또는 메모' });
  for (let i = 0; i < 3; i++) {
    fireEvent.change(memo, { target: { value: '김치찌개 레시피' } });
    fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
    await waitFor(() => expect((memo as HTMLTextAreaElement).value).toBe(''));
  }
  expect(screen.getByRole('region', { name: '자료 넣기' }).textContent).toBe(
    '',
  );
  expect(document.querySelectorAll('.capture-receipt')).toHaveLength(0);
  expect(
    document.querySelector('.workspace-notification')?.textContent,
  ).toContain('원본 저장 완료');
});
it('저장 확정 전 알림이 없고 실패시 입력을 유지한다', async () => {
  const notify = vi.fn();
  let rejectSave!: (e: Error) => void;
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/captures'
      ? new Promise((_r, reject) => {
          rejectSave = reject;
        })
      : { items: [] },
  );
  render(
    <Ctx.Provider value={{ notify, changed: () => {}, tick: 0 }}>
      <Capture />
    </Ctx.Provider>,
  );
  const memo = screen.getByRole('textbox', { name: '링크 또는 메모' });
  fireEvent.change(memo, { target: { value: '아직 저장되지 않은 메모' } });
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  expect(notify).not.toHaveBeenCalled();
  await act(async () => rejectSave(new Error('저장 서버 연결 실패')));
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(
      expect.stringContaining('저장 서버 연결 실패'),
    ),
  );
  expect((memo as HTMLTextAreaElement).value).toBe('아직 저장되지 않은 메모');
  expect(screen.getByRole('region', { name: '저장 결과 확인' })).toBeDefined();
  expect(
    screen.getByRole('button', { name: '저장 결과 다시 확인' }),
  ).toBeDefined();
});
it('다중 업로드 일부 실패를 합쳐 알리며 나머지는 계속 저장한다', async () => {
  const notify = vi.fn();
  const feedback = vi.fn();
  vi.mocked(api).mockImplementation(async (path, _method, body) => {
    if (path === '/uploads') {
      const file = (body as FormData).get('file') as File;
      if (file.name === '실패.txt') throw new Error('저장 실패');
      return { id: file.name, title: file.name };
    }
    return { items: [] };
  });
  const view = render(
    <HomeFeedbackContext.Provider value={feedback}>
      <Ctx.Provider value={{ notify, changed: () => {}, tick: 0 }}>
        <Capture />
      </Ctx.Provider>
    </HomeFeedbackContext.Provider>,
  );
  fireEvent.change(view.container.querySelector('input[type=file]')!, {
    target: {
      files: ['처음.txt', '실패.txt', '마지막.txt'].map(
        (n) => new File(['원본'], n),
      ),
    },
  });
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(
      expect.stringMatching(/2개 원본 저장 완료.*1개 저장 결과 미확인/),
    ),
  );
  expect(
    vi.mocked(api).mock.calls.filter(([p]) => p === '/uploads'),
  ).toHaveLength(3);
  expect(document.querySelectorAll('.capture-receipt')).toHaveLength(0);
  expect(feedback.mock.calls.map(([e]) => e.state)).toEqual([
    'saving',
    'error',
  ]);
});
it('캐릭터 처리 상태는 식별된 실제 이벤트만 전달하고 취소·중복도 구분한다', async () => {
  const feedback = vi.fn();
  render(
    <HomeFeedbackContext.Provider value={feedback}>
      <App />
    </HomeFeedbackContext.Provider>,
  );
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  const emit = (id: number, data: unknown) =>
    act(() =>
      source.onmessage?.({
        data: JSON.stringify({ id, kind: 'job.changed', data }),
      }),
    );
  emit(101, { stage: 'SUMMARY', state: 'RUNNING', job_id: 'a' });
  emit(101, { stage: 'SUMMARY', state: 'READY', job_id: 'a' });
  emit(102, { stage: 'SUMMARY', state: 'READY' });
  emit(103, { stage: 'UNKNOWN', state: 'READY', job_id: 'a' });
  emit(104, { stage: 'SUMMARY', state: 'CANCELED', job_id: 'a' });
  expect(feedback.mock.calls.map(([e]) => e)).toEqual([
    { kind: 'job', id: 'a', state: 'RUNNING' },
    { kind: 'job', id: 'a', state: 'CANCELED' },
  ]);
});
it('홈을 떠난 뒤 늦게 끝난 저장은 캐릭터를 다시 작동시키지 않는다', async () => {
  const feedback = vi.fn();
  let resolveSave!: (value: unknown) => void;
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/captures'
      ? new Promise((resolve) => {
          resolveSave = resolve;
        })
      : { items: [] },
  );
  const view = render(
    <HomeFeedbackContext.Provider value={feedback}>
      <Capture />
    </HomeFeedbackContext.Provider>,
  );
  fireEvent.change(screen.getByRole('textbox', { name: '링크 또는 메모' }), {
    target: { value: '저장 중 화면 이동' },
  });
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  view.unmount();
  await act(async () => resolveSave({ id: 'confirmed', title: '저장 확인' }));
  expect(feedback.mock.calls.map(([event]) => event.state)).toEqual([
    'saving',
    'canceled',
  ]);
});
it('AI 실제 이벤트만 알리고 과거·중복·잘못된 이벤트는 재알림하지 않는다', async () => {
  render(<App />);
  await screen.findByRole('textbox', { name: '링크 또는 메모' });
  const emit = (event: unknown) =>
    act(() => source.onmessage?.({ data: JSON.stringify(event) }));
  emit({
    id: 99,
    kind: 'job.changed',
    data: { stage: 'SUMMARY', state: 'READY' },
  });
  expect(document.querySelector('.workspace-notification')).toBeNull();
  emit({
    id: 101,
    kind: 'job.changed',
    data: { stage: 'SUMMARY', state: 'RUNNING' },
  });
  expect(
    document.querySelector('.workspace-notification')?.textContent,
  ).toContain('AI 요약·분류를 시작');
  emit({
    id: 102,
    kind: 'job.changed',
    data: { stage: 'SUMMARY', state: 'READY' },
  });
  expect(
    document.querySelector('.workspace-notification')?.textContent,
  ).toContain('AI 요약·분류가 완료');
  emit({
    id: 102,
    kind: 'job.changed',
    data: { stage: 'SUMMARY', state: 'FAILED' },
  });
  expect(
    document.querySelector('.workspace-notification')?.textContent,
  ).toContain('AI 요약·분류가 완료');
  act(() => source.onmessage?.({ data: 'not-json' }));
  emit({
    id: 103,
    kind: 'job.changed',
    data: { stage: 'INDEX', state: 'READY' },
  });
  expect(
    document.querySelector('.workspace-notification')?.textContent,
  ).toContain('AI 요약·분류가 완료');
  emit({
    id: 104,
    kind: 'job.changed',
    data: { stage: 'SUMMARY', state: 'COST_POLICY_UNVERIFIED' },
  });
  expect(
    document.querySelector('.workspace-notification')?.textContent,
  ).toContain('비용 조건 확인');
});
it('반복된 같은 알림도 시간을 다시 세며 자동 숨김과 닫기를 제공한다', async () => {
  vi.useFakeTimers();
  await act(async () => {
    render(<App />);
  });
  const memo = screen.getByRole('textbox', { name: '링크 또는 메모' });
  const save = async () => {
    fireEvent.change(memo, { target: { value: '김치찌개 레시피' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
    });
  };
  await save();
  act(() => vi.advanceTimersByTime(3000));
  await save();
  act(() => vi.advanceTimersByTime(1500));
  expect(document.querySelector('.workspace-notification')).not.toBeNull();
  act(() => vi.advanceTimersByTime(2500));
  expect(document.querySelector('.workspace-notification')).toBeNull();
  await save();
  fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
  expect(document.querySelector('.workspace-notification')).toBeNull();
});
it('텍스트는 입력창 하단 좌표만 시각 이벤트로 보내며 저장 요청에 좌표·원문 복사본을 추가하지 않는다', async () => {
  const feedback = vi.fn();
  render(
    <HomeFeedbackContext.Provider value={feedback}>
      <Capture />
    </HomeFeedbackContext.Provider>,
  );
  const entry = screen.getByRole('region', { name: '텍스트와 링크 넣기' });
  vi.spyOn(entry, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(100, 80, 600, 140),
  );
  fireEvent.change(screen.getByRole('textbox', { name: '링크 또는 메모' }), {
    target: { value: '시각 이벤트에 넣지 않을 원문' },
  });
  fireEvent.click(screen.getByRole('button', { name: '자료 저장' }));
  await waitFor(() =>
    expect(feedback).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'saved' }),
    ),
  );
  const first = feedback.mock.calls[0][0];
  expect(first.target).toEqual({
    kind: 'text',
    anchor: 'entry',
    x: 400 / innerWidth,
    y: 214 / innerHeight,
    count: 1,
  });
  expect(JSON.stringify(feedback.mock.calls)).not.toContain(
    '시각 이벤트에 넣지 않을 원문',
  );
  const request = vi
    .mocked(api)
    .mock.calls.find(([path]) => path === '/captures')!;
  expect(request[2]).toEqual({
    kind: 'text',
    content: '시각 이벤트에 넣지 않을 원문',
    ai_allowed: true,
    idempotency_key: expect.any(String),
  });
});
