// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react';
import Experiments from './Experiments';
import { api, go } from '../../api';
vi.mock('../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api')>()),
  api: vi.fn(),
  go: vi.fn(),
}));
const disabled = { version: 1, flags: { rediscovery: false }, features: [] };
afterEach(cleanup);
beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(go).mockClear();
});
describe('확장 예시의 실제 사용 경계', () => {
  it('초기 상태에서 실험이 꺼져 있고 자료나 AI를 조회하지 않는다', async () => {
    vi.mocked(api).mockResolvedValue(disabled);
    render(<Experiments />);
    await waitFor(() =>
      expect(
        (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
          .disabled,
      ).toBe(false),
    );
    expect(
      (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(vi.mocked(api).mock.calls.map((c) => c[0])).toEqual([
      '/experiments',
    ]);
    expect(screen.getAllByText('아이디어 · 미구현')).toHaveLength(12);
  });
  it('켜고 요청했을 때 받은 실제 자료와 선택 이유를 표시한다', async () => {
    vi.mocked(api).mockImplementation(async (path) =>
      path === '/experiments'
        ? disabled
        : path === '/experiments/settings'
          ? { ...disabled, version: 2, flags: { rediscovery: true } }
          : {
              items: [
                {
                  id: 'stored-1',
                  title: '실제 저장된 회의록',
                  created_at: '2026-10-01',
                  file_type: 'TXT',
                  reason: '저장한 지 30일이 지난 자료입니다.',
                },
              ],
              note: '저장 날짜 기준',
            },
    );
    render(<Experiments />);
    await waitFor(() =>
      expect(
        (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByLabelText('자료 다시 꺼내기 활성화'));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '자료 다시 꺼내기' }),
      ).not.toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: '자료 다시 꺼내기' }));
    await screen.findByText('실제 저장된 회의록');
    expect(screen.getByText('저장한 지 30일이 지난 자료입니다.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '원문 읽기' }));
    expect(go).toHaveBeenCalledWith('/reader/stored-1');
    expect(
      vi.mocked(api).mock.calls.every((c) => c[0].startsWith('/experiments')),
    ).toBe(true);
  });
  it('서버가 설정 변경을 거부하면 켜진 것으로 표시하지 않는다', async () => {
    vi.mocked(api).mockImplementation(async (path) => {
      if (path === '/experiments/settings')
        throw new Error('설정을 저장하지 못했습니다.');
      return disabled;
    });
    render(<Experiments />);
    await waitFor(() =>
      expect(
        (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByLabelText('자료 다시 꺼내기 활성화'));
    await screen.findByText('설정을 저장하지 못했습니다.');
    expect(
      (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
        .checked,
    ).toBe(false);
  });
});

it('다른 기기에서 끈 설정을 받으면 현재 화면도 꺼진 상태로 바뀐다', async () => {
  const { Ctx } = await import('../../ui');
  vi.mocked(api).mockResolvedValue({
    ...disabled,
    flags: { rediscovery: true },
  });
  const value = { notify: () => {}, changed: () => {}, tick: 0 };
  const view = render(
    <Ctx.Provider value={value}>
      <Experiments />
    </Ctx.Provider>,
  );
  await waitFor(() =>
    expect(
      (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
        .checked,
    ).toBe(true),
  );
  vi.mocked(api).mockResolvedValue({ ...disabled, version: 2 });
  view.rerender(
    <Ctx.Provider value={{ ...value, tick: 1 }}>
      <Experiments />
    </Ctx.Provider>,
  );
  await waitFor(() =>
    expect(
      (screen.getByLabelText('자료 다시 꺼내기 활성화') as HTMLInputElement)
        .checked,
    ).toBe(false),
  );
});
