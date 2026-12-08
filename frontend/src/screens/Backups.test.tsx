// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Backups from './Backups';
import { api } from '../api';
import '@testing-library/jest-dom/vitest';

vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(api).mockReset();
});
afterEach(cleanup);

it('목록을 읽는 중에는 백업 없음으로 표시하지 않는다', () => {
  vi.mocked(api).mockImplementation(() => new Promise(() => {}));
  render(<Backups />);
  expect(screen.queryByText('아직 생성된 백업이 없습니다.')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(
    '백업 목록을 불러오고 있습니다.',
  );
});

it('목록 조회 실패를 빈 백업으로 표시하지 않는다', async () => {
  vi.mocked(api).mockRejectedValue(new Error('합성 백업 목록 오류'));
  render(<Backups />);
  expect(await screen.findByText('합성 백업 목록 오류')).toBeInTheDocument();
  expect(screen.queryByText('아직 생성된 백업이 없습니다.')).toBeNull();
});

it('다른 복원 파일을 검사하면 이전 검사 결과와 비밀번호를 제거한다', async () => {
  let reject: (reason: Error) => void = () => {};
  let validations = 0;
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/backups') return { items: [] };
    if (++validations === 1)
      return {
        id: 'synthetic-restore',
        nonce: 'synthetic-nonce',
        document_count: 2,
        annotation_count: 1,
      };
    return new Promise((_, r) => {
      reject = r;
    });
  });
  render(<Backups />);
  const file = screen.getByLabelText('전체 백업 파일');
  fireEvent.change(file, {
    target: { files: [new File(['first'], 'first.zip')] },
  });
  await screen.findByText(/검증 완료 · 자료 2개/);
  fireEvent.change(screen.getByLabelText('현재 비밀번호'), {
    target: { value: 'synthetic-only-password' },
  });
  fireEvent.change(file, {
    target: { files: [new File(['broken'], 'broken.zip')] },
  });
  expect(screen.queryByText(/검증 완료 · 자료 2개/)).toBeNull();
  expect(screen.queryByLabelText('현재 비밀번호')).toBeNull();
  expect(
    screen.queryByRole('button', { name: '맥북에서 복원 최종 확인' }),
  ).toBeNull();
  reject(new Error('손상된 합성 백업입니다.'));
  expect(
    await screen.findByText('손상된 합성 백업입니다.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: '맥북에서 복원 최종 확인' }),
  ).toBeNull();
});
