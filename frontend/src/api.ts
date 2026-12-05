export type Row = Record<string, any>;
let csrf = '';
export function setCSRF(value: string) {
  csrf = value;
}
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details: Row = {},
  ) {
    super(message);
  }
}
export async function api(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<any> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
  const form = body instanceof FormData;
  if (body && !form) headers['Content-Type'] = 'application/json';
  const r = await fetch('/api/v1' + path, {
    method,
    credentials: 'same-origin',
    headers,
    signal,
    body: body ? (form ? (body as FormData) : JSON.stringify(body)) : undefined,
  });
  const data = await r.json();
  if (!r.ok)
    throw new ApiError(
      data.code,
      data.message || '요청을 완료하지 못했습니다.',
      r.status,
      data.details,
    );
  return data;
}
export const key = () => crypto.randomUUID();
export const go = (path: string) => {
  location.hash = '#' + path;
};
export function scopeBody(selected: string[], searchToken?: string) {
  return selected.length
    ? { document_ids: [...selected] }
    : searchToken
      ? { search_token: searchToken }
      : {};
}
export function validProposal(
  proposal: Row,
  content: string,
  start: number,
  end: number,
) {
  return (
    proposal.base_content === content &&
    proposal.start === start &&
    proposal.end === end
  );
}
export function locator(loc: Row = {}) {
  return loc.page
    ? `${loc.page}쪽`
    : loc.sheet
      ? `${loc.sheet} · ${loc.cell || loc.cell_range || loc.range || ''}`
      : loc.slide
        ? `${loc.slide}번 슬라이드`
        : loc.paragraph_id
          ? `문단 ${loc.paragraph_id}`
          : loc.kind || '본문';
}
export function draftKey(id?: string, documentId?: string | null) {
  return (
    'dropmyinfo:draft:' +
    (id || (documentId ? 'source:v2:' + encodeURIComponent(documentId) : 'new'))
  );
}
export function citationPath(c: Row) {
  return (
    '/reader/' +
    encodeURIComponent(c.document_id) +
    '?block=' +
    encodeURIComponent(c.block_id || '') +
    '&revision=' +
    encodeURIComponent(c.revision_id)
  );
}
