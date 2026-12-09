// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import WorkspaceHeader from './WorkspaceHeader';
import Settings from '../../screens/Settings';
import { api } from '../../api';

vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn(),
}));
const status = {
  state: 'COST_POLICY_UNVERIFIED',
  model: 'gpt-6-luna',
  daily_requests_used: 3,
  options: { daily_request_limit: 50 },
  active_requests: 0,
};
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path) =>
      path === '/ai/status' ? status : { items: [] },
    );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('서비스 이름을 꿀꺽으로 표시한다', () => {
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  expect(screen.getByRole('link', { name: /^꿀꺽$/ })).toBeDefined();
  expect(screen.queryByText('dropmyinfo', { exact: true })).toBeNull();
});

it('더보기는 질문·처리·백업·실험실·AI 연결을 나열하지 않는다', () => {
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  const menu = screen.getByLabelText('더보기').closest('details')!;
  menu.open = true;
  expect(
    within(menu)
      .getAllByRole('button')
      .map((b) => b.textContent),
  ).toEqual([
    '새 메모',
    '주제 관리',
    '휴지통',
    '설정',
    '테마 설정',
    '로그아웃',
  ]);
});

it('설정에서 처리·백업·실험실로 이동할 수 있다', async () => {
  render(<Settings />);
  const tools = screen.getByRole('region', { name: '관리 도구' });
  for (const [name, route] of [
    ['처리 현황', 'processing'],
    ['백업·복원', 'backups'],
    ['기능 실험실', 'experiments'],
  ]) {
    fireEvent.click(
      within(tools).getByRole('button', { name: new RegExp(name) }),
    );
    expect(location.hash).toBe('#/' + route);
  }
});

it('앱 요청 수를 표시하고 구독 토큰 비율로 가장하지 않는다', async () => {
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  const trigger = await screen.findByRole('button', {
    name: /AI 사용량: 오늘 앱 요청 3\/50회/,
  });
  fireEvent.click(trigger);
  const panel = screen.getByRole('dialog', { name: 'AI 사용량' });
  expect(within(panel).getByText('3 / 50회')).toBeDefined();
  expect(
    within(panel)
      .getByRole('meter', { name: '오늘 앱 AI 요청' })
      .getAttribute('value'),
  ).toBe('3');
  expect(within(panel).getByText('구독 비용 조건 확인 필요')).toBeDefined();
  expect(
    within(panel).getByText(
      'ChatGPT 전체 잔여 토큰·사용률은 제공되지 않습니다.',
    ),
  ).toBeDefined();
  expect(
    within(panel)
      .getByRole('link', { name: /ChatGPT 사용량/ })
      .getAttribute('href'),
  ).toBe('https://chatgpt.com/settings/usage');
  expect(
    vi
      .mocked(api)
      .mock.calls.every(([, method]) => !method || method === 'GET'),
  ).toBe(true);
  fireEvent.keyDown(panel, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('사용량 조회 중에는 수치를 표시하지 않고 완료 뒤 갱신한다', async () => {
  let resolve!: (value: unknown) => void;
  vi.mocked(api).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /AI 사용량/ }));
  expect(screen.getByText('사용 상태를 확인하고 있어요.')).toBeDefined();
  expect(screen.queryByRole('meter')).toBeNull();
  resolve(status);
  expect(await screen.findByText('3 / 50회')).toBeDefined();
});

it('사용량이 미제공되면 0% 또는 100%로 채우지 않는다', async () => {
  vi.mocked(api).mockResolvedValue({ state: 'WAITING_AUTH' });
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /AI 사용량/ }));
  expect(
    await screen.findByText('앱 요청 수를 확인할 수 없습니다.'),
  ).toBeDefined();
  expect(screen.queryByRole('meter')).toBeNull();
  expect(screen.queryByText(/0%|100%/)).toBeNull();
});

it('조회 실패 후 다시 확인할 수 있으며 조회 실패를 사용 가능으로 표시하지 않는다', async () => {
  vi.mocked(api)
    .mockRejectedValueOnce(new Error('조회 실패'))
    .mockResolvedValue(status);
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /AI 사용량/ }));
  expect(await screen.findByText('조회 실패')).toBeDefined();
  expect(screen.queryByRole('meter')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '사용량 다시 확인' }));
  expect(await screen.findByText('3 / 50회')).toBeDefined();
});

it('외부 클릭으로 닫고 상한에 도달한 요청 수를 그대로 표시한다', async () => {
  vi.mocked(api).mockResolvedValue({ ...status, daily_requests_used: 50 });
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /AI 사용량/ }));
  expect(
    await screen.findByText('오늘 앱 요청 제한에 도달했습니다.'),
  ).toBeDefined();
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
it('횟수 제한이 없으면 실제 횟수만 표시하고 사용률 그래프를 만들지 않는다', async () => {
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/ai/status'
      ? {
          ...status,
          daily_requests_used: 901,
          options: { daily_request_limit: null },
        }
      : { items: [] },
  );
  render(<WorkspaceHeader home={false} onLogout={() => {}} />);
  fireEvent.click(
    await screen.findByRole('button', { name: /오늘 앱 요청 901회/ }),
  );
  expect(await screen.findByText('901회')).toBeDefined();
  expect(screen.getByText('앱 자체 횟수 제한 없음')).toBeDefined();
  expect(screen.queryByRole('meter')).toBeNull();
});
