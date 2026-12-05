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
import Library from './Library';
import Editor from './Editor';
import Reader from './Reader';
import { api, draftKey } from '../api';

vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: vi.fn(),
}));
afterEach(cleanup);
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, String(value)),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/topics') return { items: [] };
    if (path === '/annotations') return { items: [] };
    if (path.startsWith('/documents?')) return { items: [], total: 0 };
    if (path.startsWith('/documents/'))
      return {
        id: path.split('/')[2],
        title: '원문',
        revision_id: 'r1',
        blocks: [],
        file_type: 'TXT',
        date: '2026-12-02',
        size: 4,
      };
    return {};
  });
});

it('기존 공용 임시 메모는 지우거나 자료에 자동 연결하지 않고 자유 메모에서 복원한다', async () => {
  const draft = JSON.stringify({
    title: '이전 초안',
    content: '보존할 기존 내용',
    base_version: 0,
  });
  localStorage.setItem(draftKey(), draft);
  const source = render(<Editor id={undefined} documentId="source-a" />);
  await screen.findByRole('button', { name: '원문 ↗' });
  expect(
    (screen.getByLabelText('메모 본문') as HTMLTextAreaElement).value,
  ).toBe('');
  expect(localStorage.getItem(draftKey())).toBe(draft);
  expect(
    screen.getByRole('button', { name: '다른 임시 메모 확인' }),
  ).toBeDefined();
  source.unmount();
  render(<Editor id={undefined} documentId={null} />);
  await waitFor(() =>
    expect(
      (screen.getByLabelText('메모 본문') as HTMLTextAreaElement).value,
    ).toBe('보존할 기존 내용'),
  );
});

it('자료별 임시 메모는 같은 화면에서 자료를 바꿔도 섞이지 않으며 다시 열면 복원된다', async () => {
  const view = render(<Editor id={undefined} documentId="source-a" />);
  await screen.findByRole('button', { name: '원문 ↗' });
  fireEvent.change(screen.getByLabelText('메모 본문'), {
    target: { value: 'A의 초안' },
  });
  view.rerender(<Editor id={undefined} documentId="source-b" />);
  await waitFor(() =>
    expect(
      (screen.getByLabelText('메모 본문') as HTMLTextAreaElement).value,
    ).toBe(''),
  );
  expect(localStorage.getItem(draftKey(undefined, 'source-b'))).toBeNull();
  expect(localStorage.getItem(draftKey(undefined, 'source-a'))).toContain(
    'A의 초안',
  );
  view.rerender(<Editor id={undefined} documentId="source-a" />);
  await waitFor(() =>
    expect(
      (screen.getByLabelText('메모 본문') as HTMLTextAreaElement).value,
    ).toBe('A의 초안'),
  );
});

it('원문을 불러오지 못하면 다른 출처로 메모를 저장하지 못하도록 차단한다', async () => {
  vi.mocked(api).mockRejectedValue(new Error('자료를 찾을 수 없습니다.'));
  render(<Editor id={undefined} documentId="missing" />);
  await screen.findByText('자료를 찾을 수 없습니다.');
  fireEvent.change(screen.getByLabelText('메모 본문'), {
    target: { value: '입력한 본문' },
  });
  expect(
    (screen.getByRole('button', { name: /^저장/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
});

it('기존 메모 초안의 버전 충돌을 표시하면서 임시 본문을 보존한다', async () => {
  const draft = JSON.stringify({
    title: '임시 제목',
    content: '내가 쓰던 내용',
    base_version: 1,
  });
  localStorage.setItem(draftKey('note-a'), draft);
  vi.mocked(api).mockResolvedValue({
    id: 'note-a',
    version: 2,
    title: '서버 제목',
    content: '다른 기기에서 저장',
    source_refs: [],
  });
  render(<Editor id="note-a" documentId={null} />);
  await screen.findByText('이 기기의 임시 본문과 서버 버전이 다릅니다.');
  expect(
    (screen.getByLabelText('메모 본문') as HTMLTextAreaElement).value,
  ).toBe('내가 쓰던 내용');
  expect(
    (screen.getByRole('button', { name: /^저장/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(localStorage.getItem(draftKey('note-a'))).toBe(draft);
});

it('기록의 메모 탭에서 찾기로 이동해도 검색 입력란이 나타난다', async () => {
  const view = render(<Library find={false} />);
  fireEvent.click(screen.getByRole('button', { name: '메모' }));
  view.rerender(<Library find />);
  await screen.findByText('기억나는 만큼만, 찾아보세요.');
  expect(screen.queryByLabelText('자료 검색')).not.toBeNull();
});

it('자료 A의 미저장 메모가 자료 B의 새 메모로 섞이지 않는다', async () => {
  const first = render(<Editor id={undefined} documentId="source-a" />);
  await screen.findByRole('button', { name: '원문 ↗' });
  fireEvent.change(screen.getByLabelText('메모 본문'), {
    target: { value: '자료 A만을 위한 미저장 메모' },
  });
  await waitFor(() =>
    expect(localStorage.getItem(draftKey(undefined, 'source-a'))).toContain(
      '자료 A',
    ),
  );
  first.unmount();
  render(<Editor id={undefined} documentId="source-b" />);
  await screen.findByRole('button', { name: '원문 ↗' });
  expect(
    (screen.getByLabelText('메모 본문') as HTMLTextAreaElement).value,
  ).toBe('');
});

it('과거 원문 버전을 빠르게 바꾸면 선택한 버전과 본문이 일치한다', async () => {
  let resolveOld!: (value: unknown) => void;
  const delayed = new Promise((resolve) => {
    resolveOld = resolve;
  });
  const doc = {
    id: 'doc',
    title: '원문',
    revision_id: 'current',
    blocks: [{ id: 'b1', text: '현재 버전 본문', locator: {} }],
    file_type: 'TXT',
    date: '2026-12-02',
    size: 4,
    extraction_state: 'READY',
  };
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === '/documents/doc') return doc;
    if (path === '/documents/doc/revisions')
      return {
        items: ['old-a', 'old-b'].map((id) => ({
          id,
          file_type: 'TXT',
          file_name: id + '.txt',
          created_at: '2026-12-01T00:00:00Z',
        })),
      };
    if (path.endsWith('revision_id=old-a')) return delayed;
    if (path.endsWith('revision_id=old-b'))
      return {
        blocks: [{ id: 'b1', text: '선택한 B 버전 본문', locator: {} }],
      };
    return {};
  });
  render(<Reader id="doc" block={null} revision={null} />);
  await screen.findByText('현재 버전 본문');
  fireEvent.change(screen.getByLabelText('원문 버전'), {
    target: { value: 'old-a' },
  });
  fireEvent.change(screen.getByLabelText('원문 버전'), {
    target: { value: 'old-b' },
  });
  await screen.findByText('선택한 B 버전 본문');
  await act(async () => {
    resolveOld({
      blocks: [{ id: 'b1', text: '선택하지 않은 A 버전 본문', locator: {} }],
    });
    await delayed;
  });
  expect((screen.getByLabelText('원문 버전') as HTMLSelectElement).value).toBe(
    'old-b',
  );
  expect(screen.queryByText('선택한 B 버전 본문')).not.toBeNull();
});
