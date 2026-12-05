// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import Reader from './Reader';
import { api } from '../api';
vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
afterEach(cleanup);
const doc = {
  id: 'doc',
  title: '김치찌개 레시피',
  revision_id: 'current',
  blocks: [],
  file_type: 'TXT',
  date: '2026-12-04',
  size: 22,
};
let preview: unknown;
beforeEach(() => {
  preview = {
    kind: 'text',
    text: '김치찌개 레시피\n  두부 넣기\n<script>alert(1)</script>',
    truncated: false,
  };
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path) => {
    if (path.includes('/preview-info')) return preview;
    if (path.endsWith('/revisions'))
      return {
        items: [
          {
            id: 'old',
            file_type: 'TXT',
            file_name: '이전.txt',
            created_at: '2026-12-03T00:00:00Z',
          },
        ],
      };
    if (path.includes('/content?')) return { blocks: [] };
    return doc;
  });
});
async function open() {
  render(<Reader id="doc" block={null} revision={null} />);
  fireEvent.click(await screen.findByRole('button', { name: '원본 미리보기' }));
}
it('작은 파일은 0.0KB 대신 실제 바이트를 표시한다', async () => {
  render(<Reader id="doc" block={null} revision={null} />);
  await screen.findByText('TXT · 2026-12-04 · 22 B');
});
it('텍스트 원본은 공백과 줄바꿈을 보존하며 스크립트를 실행하지 않는다', async () => {
  await open();
  const region = await screen.findByLabelText('텍스트 원본');
  expect(region.textContent).toBe((preview as { text: string }).text);
  expect(region.querySelector('script')).toBeNull();
  expect(screen.queryByTitle('원본 미리보기')).toBeNull();
  expect(
    vi
      .mocked(api)
      .mock.calls.some(
        ([p]) => p === '/documents/doc/preview-info?revision_id=current',
      ),
  ).toBe(true);
});
it('미지원 형식은 안내와 다운로드를 제공하며 오류 응답 iframe을 띄우지 않는다', async () => {
  preview = { kind: 'unavailable' };
  await open();
  await screen.findByText(
    '이 형식은 원본 미리보기를 지원하지 않습니다. 추출 본문을 읽거나 원본을 다운로드하세요.',
  );
  expect(screen.queryByTitle('원본 미리보기')).toBeNull();
  expect(screen.getByRole('link', { name: '원본 다운로드' })).toBeDefined();
});
it('빈 원본과 일부만 표시한 대용량 원본을 구별한다', async () => {
  preview = { kind: 'text', text: '', truncated: false };
  await open();
  await screen.findByText('빈 텍스트 파일입니다.');
  cleanup();
  preview = { kind: 'text', text: '큰 원문 일부', truncated: true };
  await open();
  await screen.findByText(
    '미리보기는 처음 1 MiB까지만 표시합니다. 전체 내용은 원본을 다운로드하세요.',
  );
});
it('조회 중과 실패를 표시하고 재시도로 복구한다', async () => {
  let reject!: (e: Error) => void;
  preview = new Promise((_, r) => {
    reject = r;
  });
  await open();
  await screen.findByText('원본 미리보기를 불러오고 있습니다.');
  await act(async () => {
    reject(new Error('연결을 확인하세요.'));
  });
  await screen.findByText(
    '원본 미리보기를 불러오지 못했습니다. 원본 다운로드는 계속 사용할 수 있습니다.',
  );
  preview = { kind: 'text', text: '다시 불러온 원문', truncated: false };
  fireEvent.click(screen.getByRole('button', { name: '미리보기 다시 시도' }));
  await screen.findByText('다시 불러온 원문');
});
it('선택 버전의 응답만 보이고 늦은 이전 응답은 무시한다', async () => {
  let resolve!: (v: unknown) => void;
  preview = new Promise((r) => {
    resolve = r;
  });
  await open();
  preview = { kind: 'text', text: '이전 버전 원문', truncated: false };
  fireEvent.change(screen.getByLabelText('원문 버전'), {
    target: { value: 'old' },
  });
  await screen.findByText('이전 버전 원문');
  await act(async () => {
    resolve({
      kind: 'text',
      text: '선택하지 않은 현재 원문',
      truncated: false,
    });
  });
  await waitFor(() =>
    expect(screen.queryByText('선택하지 않은 현재 원문')).toBeNull(),
  );
});
it('PDF와 이미지는 검증된 미리보기 종류에 맞게 렌더한다', async () => {
  preview = { kind: 'pdf' };
  await open();
  const frame = await screen.findByTitle('원본 미리보기');
  expect(frame.getAttribute('src')).toBe(
    '/api/v1/documents/doc/preview?revision_id=current',
  );
  cleanup();
  preview = { kind: 'image' };
  await open();
  const img = await screen.findByAltText('김치찌개 레시피');
  expect(img.getAttribute('src')).toBe(
    '/api/v1/documents/doc/original?inline=true&revision_id=current',
  );
});
