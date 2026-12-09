// @vitest-environment jsdom
import { cleanup, render, waitFor, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { initialFeedback } from './home-feedback';
import LiveHomeMascot from './LiveHomeMascot';
const mock = vi.hoisted(() => ({
  ready: undefined as undefined | (() => void),
  mood: vi.fn(),
  capture: vi.fn(),
  paused: vi.fn(),
}));
vi.mock('./home-viewer', () => ({
  createHomeViewer: (_h: unknown, _url: unknown, ready: () => void) => {
    mock.ready = ready;
    return {
      setMood: mock.mood,
      setPaused: mock.paused,
      setCapture: mock.capture,
      dispose: vi.fn(),
    };
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mock.ready = undefined;
  vi.unstubAllGlobals();
});

it('운영 홈에는 동작 버튼을 두지 않고 저장된 정지 설정을 모델 준비 후 적용한다', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ version: 1, enabled: false }),
  });
  render(
    <LiveHomeMascot url="/model.glb" feedback={initialFeedback} production />,
  );
  expect(
    screen.queryByRole('button', { name: '캐릭터 동작 멈추기' }),
  ).toBeNull();
  await waitFor(() => expect(mock.ready).toBeTypeOf('function'));
  mock.ready!();
  expect(mock.paused).toHaveBeenLastCalledWith(true);
});

it.each(['saved', 'error', 'canceled'] as const)(
  '재진입 때 이어받은 대기 수거에는 이전에 시작한 작업의 %s 응답도 전달한다',
  async (state) => {
    const capture = {
      id: 'pending',
      state: 'saving' as const,
      startedAt: Date.now() - 10000,
      target: {
        kind: 'text' as const,
        x: 0.4,
        y: 0.1,
        count: 1,
        anchor: 'entry' as const,
      },
    };
    const feedback = {
      ...initialFeedback,
      mood: 'saving' as const,
      revision: 1,
      capture,
    };
    const view = render(
      <LiveHomeMascot url="/model.glb" feedback={feedback} production />,
    );
    await waitFor(() => expect(mock.ready).toBeTypeOf('function'));
    mock.ready!();
    expect(mock.capture).toHaveBeenLastCalledWith(capture);
    const terminal = { ...capture, state };
    view.rerender(
      <LiveHomeMascot
        url="/model.glb"
        feedback={{
          ...feedback,
          revision: 2,
          mood: state === 'canceled' ? 'idle' : state,
          capture: terminal,
        }}
        production
      />,
    );
    await waitFor(() =>
      expect(mock.capture).toHaveBeenLastCalledWith(terminal),
    );
  },
);

it('새로 표시할 때 이미 끝난 과거 수거를 다시 시작하지 않는다', async () => {
  const capture = {
    id: 'historical',
    state: 'saved' as const,
    startedAt: Date.now() - 10000,
    target: { kind: 'file' as const, x: 0.3, y: 0.4, count: 1 },
  };
  render(
    <LiveHomeMascot
      url="/model.glb"
      feedback={{ ...initialFeedback, mood: 'saved', revision: 2, capture }}
      production
    />,
  );
  await waitFor(() => expect(mock.ready).toBeTypeOf('function'));
  mock.ready!();
  expect(mock.capture).not.toHaveBeenCalled();
});
it('홈에 다시 올 때 이전 완료는 재생하지 않고 이후 완료만 반응한다', async () => {
  const feedback = {
    ...initialFeedback,
    mood: 'saved' as const,
    source: 'job' as const,
    revision: 4,
  };
  const r = render(
    <LiveHomeMascot url="/model.glb" feedback={feedback} production />,
  );
  await waitFor(() => expect(mock.ready).toBeTypeOf('function'));
  mock.ready!();
  expect(mock.mood).toHaveBeenLastCalledWith('saved', 'job', false);
  r.rerender(
    <LiveHomeMascot
      url="/model.glb"
      feedback={{ ...feedback, revision: 5 }}
      production
    />,
  );
  await waitFor(() =>
    expect(mock.mood).toHaveBeenLastCalledWith('saved', 'job'),
  );
});
