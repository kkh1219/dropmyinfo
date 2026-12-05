import { describe, it, expect } from 'vitest';
import {
  scopeBody,
  validProposal,
  draftKey,
  locator,
  citationPath,
} from './api';
describe('사용자 범위와 편집 보존 규칙', () => {
  it('선택 자료가 전체 검색 범위보다 우선한다', () =>
    expect(scopeBody(['a'], 'all-search')).toEqual({ document_ids: ['a'] }));
  it('선택 없는 검색 질문은 현재 검색 스냅샷을 사용한다', () =>
    expect(scopeBody([], 'search-1')).toEqual({ search_token: 'search-1' }));
  it('전체 자료 범위는 별도로 요청한다', () =>
    expect(scopeBody([])).toEqual({}));
  it('다른 메모의 임시 본문을 불러오지 않는다', () =>
    expect(draftKey('a')).not.toBe(draftKey('b')));
  it('AI 제안 이후 본문이 바뀌면 적용을 거부한다', () =>
    expect(
      validProposal({ base_content: '원문', start: 0, end: 2 }, '수정문', 0, 2),
    ).toBe(false));
  it('AI 제안 이후 선택 범위가 바뀌면 적용을 거부한다', () =>
    expect(
      validProposal({ base_content: '원문', start: 0, end: 2 }, '원문', 0, 1),
    ).toBe(false));
  it('AI 제안의 원본과 범위가 모두 같아야 적용한다', () =>
    expect(
      validProposal({ base_content: '원문', start: 0, end: 2 }, '원문', 0, 2),
    ).toBe(true));
  it('시트의 실제 위치를 인용으로 표시한다', () =>
    expect(locator({ sheet: '매출', cell: 'C4' })).toBe('매출 · C4'));
});
it('인용을 열 때 답변 당시의 원문 버전을 유지한다', () => {
  expect(
    citationPath({
      document_id: 'doc-1',
      block_id: 'b4',
      revision_id: 'rev-old',
    }),
  ).toBe('/reader/doc-1?block=b4&revision=rev-old');
});
