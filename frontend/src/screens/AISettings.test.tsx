// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import AISettings from './AISettings';
import { api } from '../api';
vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
const options = {
  schema_version: 1,
  version: 2,
  reasoning_effort: 'low',
  max_output_tokens: 2048,
  daily_request_limit: 50,
  fallback_policy: 'disabled',
};
beforeEach(() => {
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path) => {
      if (path === '/ai/status')
        return {
          connected: true,
          granted: true,
          cost_policy: 'UNVERIFIED',
          model: 'gpt-6-luna',
          state: 'COST_POLICY_UNVERIFIED',
        };
      if (path === '/ai/options') return options;
      if (path === '/ai/models')
        return {
          items: [
            { slug: 'gpt-6-luna', display_name: 'GPT-6-Luna' },
            { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol' },
          ],
        };
      return {};
    });
});
afterEach(cleanup);
it('실제 저장된 Low·2048·50과 비용 미확인 차단 상태를 표시한다', async () => {
  render(<AISettings />);
  expect(
    ((await screen.findByLabelText('추론 강도')) as HTMLSelectElement).value,
  ).toBe('low');
  expect(
    (screen.getByLabelText('요청당 최대 생성 토큰') as HTMLSelectElement).value,
  ).toBe('2048');
  expect(
    (screen.getByLabelText('하루 AI 요청 제한') as HTMLSelectElement).value,
  ).toBe('50');
  expect(screen.getByText('비용 미확인 · AI 실행 차단 중')).toBeDefined();
  expect(screen.getByText('자동 모델 전환 없음')).toBeDefined();
});
it('추론 옵션 저장은 버전을 전달하며 비용 승인을 요청하지 않는다', async () => {
  render(<AISettings />);
  fireEvent.change(await screen.findByLabelText('추론 강도'), {
    target: { value: 'medium' },
  });
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/ai/options', 'PATCH', {
      expected_version: 2,
      reasoning_effort: 'medium',
    }),
  );
  expect(
    vi
      .mocked(api)
      .mock.calls.some(([p]) => p.includes('verify') || p === '/answers'),
  ).toBe(false);
});
it('모델 목록에서 실제 선택된 Luna를 표시하고 모델 선택만 요청한다', async () => {
  render(<AISettings />);
  fireEvent.click(
    await screen.findByRole('button', { name: '사용 가능한 모델 확인' }),
  );
  const luna = await screen.findByRole('button', { name: 'GPT-6-Luna ✓' });
  expect(luna.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(luna);
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/ai/model', 'POST', {
      slug: 'gpt-6-luna',
    }),
  );
});
it('옵션 조회 실패시 기본값이 저장된 것처럼 보이지 않고 재시도를 제공한다', async () => {
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/ai/options') throw new Error('설정 조회 실패');
    return { connected: true, cost_policy: 'UNVERIFIED' };
  });
  render(<AISettings />);
  await screen.findByText('설정 조회 실패');
  expect(screen.queryByLabelText('추론 강도')).toBeNull();
  expect(
    screen.getByRole('button', { name: 'AI 설정 다시 불러오기' }),
  ).toBeDefined();
});
it('옵션 저장 실패시 서버 값을 유지하고 오류를 표시한다', async () => {
  vi.mocked(api).mockImplementation(async (path, method) => {
    if (path === '/ai/options') {
      if (method === 'PATCH') throw new Error('설정 저장 실패');
      return options;
    }
    return { connected: true, cost_policy: 'UNVERIFIED' };
  });
  render(<AISettings />);
  fireEvent.change(await screen.findByLabelText('요청당 최대 생성 토큰'), {
    target: { value: '4096' },
  });
  await screen.findByText('설정 저장 실패');
  expect(
    (screen.getByLabelText('요청당 최대 생성 토큰') as HTMLSelectElement).value,
  ).toBe('2048');
});
it('하루 요청 제한을 명시적으로 해제하되 비용 승인은 바꾸지 않는다', async () => {
  render(<AISettings />);
  fireEvent.change(await screen.findByLabelText('하루 AI 요청 제한'), {
    target: { value: 'unlimited' },
  });
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/ai/options', 'PATCH', {
      expected_version: 2,
      daily_request_limit: null,
    }),
  );
});
