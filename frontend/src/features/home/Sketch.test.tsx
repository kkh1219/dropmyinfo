// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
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

vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
beforeEach(() => {
  location.hash = '#/capture';
  vi.stubGlobal(
    'EventSource',
    class {
      close() {}
      onmessage = null;
    },
  );
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path) => {
      if (path === '/app-state')
        return {
          authenticated: true,
          owner_configured: true,
          document_count: 1,
        };
      if (path === '/navigation/tree')
        return {
          total: 1,
          groups: [
            {
              id: 'school',
              name: '학교',
              count: 1,
              types: [{ file_type: 'TXT', count: 1 }],
            },
          ],
        };
      if (path === '/ai/status')
        return { state: 'COST_POLICY_UNVERIFIED', cost_policy: 'UNVERIFIED' };
      if (path.startsWith('/documents?'))
        return {
          items: [{ id: 'real', title: '내 실제 자료', file_type: 'TXT' }],
          total: 1,
        };
      return { items: [] };
    });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('스케치의 사이드바·캘린더·더보기 아이콘을 제공한다', async () => {
  render(<App />);
  expect(
    await screen.findByRole('button', { name: '자료함 사이드바 열기' }),
  ).toBeDefined();
  expect(screen.getByRole('button', { name: '캘린더 열기' })).toBeDefined();
  expect(screen.getByLabelText('더보기')).toBeDefined();
});

it('사이드바는 자료만 보여주고 AI 사용량은 독립 아이콘에서 확인한다', async () => {
  render(<App />);
  fireEvent.click(
    await screen.findByRole('button', { name: '자료함 사이드바 열기' }),
  );
  expect(screen.queryByRole('tablist', { name: '사이드바 보기' })).toBeNull();
  expect(screen.getByRole('region', { name: '저장 자료 트리' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: '사이드바 닫기' }));
  fireEvent.click(screen.getByRole('button', { name: /AI 사용량/ }));
  expect(
    await screen.findByText(
      'ChatGPT 전체 잔여 토큰·사용률은 제공되지 않습니다.',
    ),
  ).toBeDefined();
  expect(screen.queryByText(/100%|0개 남음/)).toBeNull();
  fireEvent.keyDown(screen.getByRole('dialog', { name: 'AI 사용량' }), {
    key: 'Escape',
  });
  expect(screen.queryByRole('tab', { name: 'AI 사용' })).toBeNull();
});

it('텍스트 드롭도 저장 API로 전달하며 성공 응답까지 입력을 보존한다', async () => {
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/captures'
      ? { id: 'saved', title: '드롭한 내용' }
      : { items: [] },
  );
  const notify = vi.fn();
  render(
    <Ctx.Provider value={{ notify, changed: () => {}, tick: 0 }}>
      <Capture />
    </Ctx.Provider>,
  );
  fireEvent.drop(screen.getByRole('region', { name: '자료 넣기' }), {
    dataTransfer: {
      files: [],
      getData: (type: string) => (type === 'text/plain' ? '드롭한 메모' : ''),
    },
  });
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('드롭한 내용')),
  );
  expect(api).toHaveBeenCalledWith(
    '/captures',
    'POST',
    expect.objectContaining({ content: '드롭한 메모', kind: 'text' }),
  );
});

it('메모 입력은 최대 높이 이후 내부 스크롤하고 하단 검색창과 분리된다', async () => {
  render(<Capture />);
  const memo = screen.getByRole('textbox', {
    name: '링크 또는 메모',
  }) as HTMLTextAreaElement;
  Object.defineProperty(memo, 'scrollHeight', {
    configurable: true,
    value: 2000,
  });
  fireEvent.change(memo, { target: { value: '긴 메모\n'.repeat(100) } });
  await waitFor(() => expect(memo.style.overflowY).toBe('auto'));
  expect(
    screen
      .getByRole('button', { name: '내 자료 찾기' })
      .closest('.canvas-search-bar'),
  ).not.toBeNull();
});

it('키보드로 보이는 높이만 줄어들어도 긴 메모 높이를 다시 제한한다', async () => {
  let height = 600;
  const viewport = new EventTarget();
  Object.defineProperty(viewport, 'height', { get: () => height });
  vi.stubGlobal('visualViewport', viewport);
  const remove = vi.spyOn(viewport, 'removeEventListener');
  const view = render(<Capture />);
  const memo = screen.getByRole('textbox', {
    name: '링크 또는 메모',
  }) as HTMLTextAreaElement;
  Object.defineProperty(memo, 'scrollHeight', {
    configurable: true,
    value: 2000,
  });
  fireEvent.change(memo, { target: { value: '긴 한글 메모\n'.repeat(100) } });
  height = 280;
  viewport.dispatchEvent(new Event('resize'));
  await waitFor(() => expect(parseFloat(memo.style.height)).toBeLessThan(80));
  expect(memo.style.overflowY).toBe('auto');
  view.unmount();
  expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
});

it('트리에서 실제 자료를 열면 사이드바를 닫는다', async () => {
  render(<App />);
  fireEvent.click(
    await screen.findByRole('button', { name: '자료함 사이드바 열기' }),
  );
  fireEvent.click(await screen.findByText('학교'));
  const topic = screen.getByText('학교').closest('details')!;
  topic.open = true;
  const format = await screen.findByText('TXT');
  const branch = format.closest('details')!;
  branch.open = true;
  fireEvent(branch, new Event('toggle'));
  fireEvent.click(await screen.findByRole('button', { name: '내 실제 자료' }));
  expect(location.hash).toBe('#/reader/real');
  expect(
    screen.queryByRole('complementary', { name: '나의 자료함' }),
  ).toBeNull();
});

it('hover 미리보기는 열기 아이콘을 덮는 고정 패널과 구별한다', async () => {
  vi.stubGlobal(
    'PointerEvent',
    class extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit) {
        super(type, init);
        this.pointerType = init.pointerType || '';
      }
    },
  );
  render(<App />);
  const trigger = await screen.findByRole('button', {
    name: '자료함 사이드바 열기',
  });
  fireEvent.pointerEnter(trigger.parentElement!, { pointerType: 'mouse' });
  const panel = await screen.findByRole('complementary', {
    name: '나의 자료함',
  });
  expect(panel.classList.contains('is-peek')).toBe(true);
  fireEvent.click(trigger);
  expect(panel.classList.contains('is-peek')).toBe(false);
});

it('AI 연결 설정으로 이동하면 사용량 팝업을 닫는다', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /AI 사용량/ }));
  fireEvent.click(await screen.findByRole('button', { name: '연결 설정' }));
  expect(location.hash).toBe('#/ai');
  expect(screen.queryByRole('dialog', { name: 'AI 사용량' })).toBeNull();
});
