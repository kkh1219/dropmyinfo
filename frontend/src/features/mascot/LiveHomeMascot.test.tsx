// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { initialFeedback } from './home-feedback';
import LiveHomeMascot from './LiveHomeMascot';
const mock = vi.hoisted(() => ({
  ready: undefined as undefined | (() => void),
  mood: vi.fn(),
}));
vi.mock('./home-viewer', () => ({
  createHomeViewer: (_h: unknown, _url: unknown, ready: () => void) => {
    mock.ready = ready;
    return {
      setMood: mock.mood,
      setPaused: vi.fn(),
      setCapture: vi.fn(),
      dispose: vi.fn(),
    };
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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
