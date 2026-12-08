/* Development-only visual fixtures. Not an entry in the production build. */
import React, { useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../src/App';
import '../src/style.css';
import '../src/responsive.css';
import '../src/home.css';
import '../src/canvas.css';
import motionSource from '../src/home.css?raw';
import canvasMotionSource from '../src/canvas.css?raw';
import PlacementReview from './mascot/PlacementReview';
import {
  HomeFeedbackContext,
  feedbackReducer,
  initialFeedback,
} from '../src/features/mascot/home-feedback';

const params = new URLSearchParams(location.search);
const scenario = params.get('state') || 'normal';
const view = params.get('screen') || 'home';
// Wait on these DOM markers before measuring a resized browser viewport.
const reportViewport = () => {
  document.documentElement.dataset.reviewWidth = String(window.innerWidth);
  document.documentElement.dataset.reviewHeight = String(window.innerHeight);
};
window.addEventListener('resize', reportViewport);
reportViewport();
document.body.classList.toggle('dark', params.get('theme') === 'dark');
// Test only: evaluate the production reduced-motion rules without changing OS preferences.
if (params.get('motion') === 'reduce') {
  const style = document.createElement('style');
  style.textContent = (motionSource + '\n' + canvasMotionSource)
    .replaceAll('(prefers-reduced-motion: reduce)', '(min-width: 0px)')
    .replaceAll('(prefers-reduced-motion: no-preference)', '(max-width: 0px)');
  document.head.append(style);
}
const long =
  '아주긴자료이름과검색질문'.repeat(35) + 'long-unbroken-name-'.repeat(25);
const items =
  scenario === 'empty'
    ? []
    : [
        {
          id: 'review-a',
          title: scenario === 'long' ? long : '브랜드 경험 사례 모음',
          file_type: 'PDF',
          created_at: '2026-12-02',
          search_state: 'HYBRID_READY',
          extraction_state: 'READY',
          ai_allowed: false,
          summary:
            scenario === 'long'
              ? long
              : '화면 검증용 자료입니다. 운영 자료함에 저장되지 않습니다.',
        },
        {
          id: 'review-b',
          title: '서비스 기획 회의록',
          file_type: 'DOCX',
          created_at: '2026-12-02',
          search_state: 'LEXICAL_READY',
          extraction_state: 'READY',
          ai_allowed: false,
          summary: '파일을 넣고 내용을 검색하는 흐름을 검토합니다.',
        },
        {
          id: 'review-c',
          title: '사진 속 공간 아이디어',
          file_type: 'PNG',
          created_at: '2026-12-03',
          search_state: 'LEXICAL_READY',
          extraction_state: 'READY',
          ai_allowed: false,
          summary:
            '검증용 이미지 카드입니다. 사진 속 글자와 참고 메모를 함께 찾아봅니다.',
        },
      ];
const scope = {
  id: 'review-scope',
  total: items.length,
  eligible_count: 0,
  excluded: [],
  expires_at: '2099-01-01',
};
let reviewSource:
  | { onmessage: ((event: { data: string }) => void) | null }
  | undefined;
window.EventSource = class {
  onmessage = null;
  constructor() {
    reviewSource = this;
  }
  close() {}
} as unknown as typeof EventSource;
if (params.get('controls') === '1') {
  let eventId = 900;
  let eventStep = 0;
  const control = document.createElement('button');
  control.textContent = '검증용 AI 알림';
  control.setAttribute('aria-label', '검증용 AI 알림 전송');
  control.style.cssText =
    'position:fixed;bottom:100px;right:12px;min-height:44px;padding:8px 16px;background:var(--surface);z-index:200';
  control.onclick = () =>
    reviewSource?.onmessage?.({
      data: JSON.stringify({
        id: ++eventId,
        kind: 'job.changed',
        data: {
          job_id: 'review-job',
          stage: 'SUMMARY',
          state:
            params.get('noticeState') === 'cycle'
              ? ['RUNNING', 'READY', 'WAITING_LIMIT', 'FAILED'][eventStep++ % 4]
              : params.get('noticeState') || 'READY',
        },
      }),
    });
  document.body.append(control);
}
let aiOptionsFixture = {
  schema_version: 1,
  version: 1,
  reasoning_effort: 'low',
  max_output_tokens: 2048,
  daily_request_limit: 50,
  fallback_policy: 'disabled',
};
const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, options) => {
  const address = input instanceof Request ? input.url : String(input);
  if (!new URL(address, location.href).pathname.startsWith('/api/v1/'))
    return nativeFetch(input, options);
  const path =
    new URL(address, location.href).pathname.replace('/api/v1', '') +
    new URL(address, location.href).search;
  const response = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  if (path.startsWith('/documents/review-reader')) {
    if (
      view === 'analysis' &&
      !path.includes('/preview-info') &&
      !path.endsWith('/revisions')
    ) {
      if (path.endsWith('/analyze')) {
        if (params.get('save') === 'loading') return new Promise(() => {});
        if (params.get('save') === 'error')
          return response(
            {
              code: 'LIMIT',
              message:
                '연결 오류로 분석을 요청하지 못했습니다. 원본은 유지됩니다.',
            },
            409,
          );
        return response(
          { job_id: 'review-analysis-job', state: 'PENDING' },
          202,
        );
      }
      if (scenario === 'loading') return new Promise(() => {});
      if (scenario === 'error')
        return response(
          { code: 'REVIEW_ERROR', message: '원문 조회에 실패했습니다.' },
          503,
        );
      const state =
        (
          {
            queued: 'PENDING',
            running: 'RUNNING',
            merging: 'RUNNING',
            limited: 'WAITING_LIMIT',
          } as Record<string, string>
        )[scenario] || 'READY';
      const report = ['legacy', 'empty'].includes(scenario)
        ? null
        : {
            schema_version: 1,
            algorithm_version: 2,
            job_id: 'review-analysis-job',
            revision_id: 'revision-a',
            state,
            stage:
              scenario === 'merging'
                ? 'merge'
                : state === 'READY'
                  ? 'complete'
                  : 'sections',
            total_parts: 12,
            completed_parts:
              state === 'READY' || scenario === 'merging'
                ? 12
                : state === 'PENDING'
                  ? 0
                  : 5,
            source_units: 80,
            coverage: 'extracted_text',
            extraction_state: scenario === 'partial' ? 'PARTIAL' : 'READY',
            sections:
              state === 'PENDING'
                ? []
                : Array.from({ length: 12 }, (_, i) => ({
                    part: i + 1,
                    summary:
                      scenario === 'long'
                        ? long
                        : '이 구간에서 인증서와 암호화 통신의 핵심을 설명합니다.',
                    locators: [
                      { slide: i * 7 + 1 },
                      { slide: Math.min(80, i * 7 + 7) },
                    ],
                  })),
          };
      return response({
        id: 'review-reader',
        title: scenario === 'long' ? long : '80페이지 네트워크 보안 수업',
        revision_id: 'revision-a',
        version: 3,
        date: '2026-12-05',
        size: 3000000,
        file_type: 'PPTX',
        ai_allowed: true,
        summary:
          scenario === 'empty'
            ? ''
            : scenario === 'long'
              ? long
              : '네트워크 보안에서 인증과 암호화 통신의 역할을 설명하는 수업입니다.',
        summary_kind: scenario === 'empty' ? 'none' : 'chatgpt',
        extraction_state: scenario === 'partial' ? 'PARTIAL' : 'READY',
        search_state: 'HYBRID_READY',
        ai_state: state,
        analysis: report,
        blocks:
          scenario === 'empty'
            ? []
            : [
                {
                  id: 'b1',
                  text: 'TLS 인증서와 핸드셰이크를 설명합니다.',
                  locator: { slide: 80 },
                },
              ],
      });
    }

    if (path.includes('/preview-info')) {
      if (scenario === 'loading') return new Promise(() => {});
      if (scenario === 'error')
        return response(
          { code: 'PREVIEW_ERROR', message: '검증용 미리보기 오류' },
          503,
        );
      if (scenario === 'unsupported') return response({ kind: 'unavailable' });
      return response({
        kind: 'text',
        text:
          scenario === 'empty'
            ? ''
            : scenario === 'long'
              ? long + '\n  들여쓰기와 줄바꿈을 보존합니다.\n'.repeat(50)
              : '김치찌개 레시피\n\n  김치와 두부를 넣습니다.\n<script>실행하지 않는 원문</script>',
        truncated: scenario === 'long',
      });
    }
    if (path.endsWith('/revisions'))
      return response({
        items: [
          {
            id: 'revision-a',
            file_type: 'TXT',
            file_name: '원문.txt',
            created_at: '2026-12-04T00:00:00Z',
          },
        ],
      });
    return response({
      id: 'review-reader',
      title: scenario === 'long' ? long : '김치찌개 레시피',
      revision_id: 'revision-a',
      version: 1,
      date: '2026-12-04',
      size: 22,
      file_type: 'TXT',
      ai_allowed: false,
      summary: '본문 발췌입니다.',
      summary_kind: 'excerpt',
      extraction_state: 'READY',
      search_state: 'HYBRID_READY',
      ai_state: 'COST_POLICY_UNVERIFIED',
      blocks: [
        { id: 'b1', text: '김치찌개 레시피', locator: { paragraph_id: 'p1' } },
      ],
    });
  }
  if (path === '/captures' || path === '/uploads') {
    if (params.get('save') === 'loading') return new Promise(() => {});
    if (params.get('save') === 'error')
      return response(
        {
          code: 'REVIEW_SAVE_ERROR',
          message: '저장 연결 오류입니다. 입력한 내용은 유지됩니다.',
        },
        503,
      );
    return response({
      id: 'review-saved',
      title: scenario === 'long' ? long : '검증용 메모',
    });
  }
  if (path === '/app-state')
    return response({
      authenticated: view !== 'login',
      owner_configured: true,
      csrf_token: 'review-only',
      document_count: items.length,
    });
  if (path === '/ai/status') {
    if (view === 'analysis' && scenario === 'ai-error')
      return response(
        { code: 'AI_STATUS_ERROR', message: '상태 조회 실패' },
        503,
      );
    return response({
      connected: params.get('connected') !== '0',
      granted: params.get('connected') !== '0',
      state:
        params.get('connected') === '0'
          ? 'WAITING_AUTH'
          : view === 'analysis' && scenario !== 'blocked'
            ? 'READY'
            : 'COST_POLICY_UNVERIFIED',
      model:
        params.get('connected') === '0'
          ? ''
          : scenario === 'long'
            ? long
            : 'gpt-6-luna',
      email: scenario === 'long' ? long + '@example.invalid' : '',
      active_requests: 0,
      cost_policy:
        view === 'analysis' && scenario !== 'blocked'
          ? 'VERIFIED_PLAN_ONLY'
          : 'UNVERIFIED',
    });
  }
  if (path === '/ai/options') {
    if (scenario === 'loading')
      return new Promise((_resolve, reject) =>
        options?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        ),
      );
    if (scenario === 'error')
      return response(
        { code: 'REVIEW_OPTIONS_ERROR', message: 'AI 설정 조회 오류입니다.' },
        503,
      );
    if (options?.method === 'PATCH') {
      if (params.get('save') === 'loading') return new Promise(() => {});
      if (params.get('save') === 'error')
        return response(
          { code: 'VERSION_CONFLICT', message: 'AI 설정 저장 오류입니다.' },
          409,
        );
      const { expected_version, ...patch } = JSON.parse(
        String(options?.body || '{}'),
      );
      if (expected_version !== aiOptionsFixture.version)
        return response(
          { code: 'VERSION_CONFLICT', message: '설정 버전이 바뀌었습니다.' },
          409,
        );
      aiOptionsFixture = {
        ...aiOptionsFixture,
        ...patch,
        version: aiOptionsFixture.version + 1,
      };
    }
    return response(aiOptionsFixture);
  }
  if (path === '/ai/models')
    return response({
      items: [
        'gpt-6.2-sol',
        'gpt-6.2-astra',
        'gpt-6.1-terra',
        'gpt-6.1-sol',
        'gpt-6-astra',
        'gpt-6-sol',
        'gpt-6-luna',
        'gpt-5.6-luna',
      ].map((slug) => ({
        slug,
        display_name: scenario === 'long' ? long : slug,
      })),
    });
  if (path === '/ai/model')
    return response({
      model: JSON.parse(String(options?.body || '{}')).slug,
      cost_policy: 'UNVERIFIED',
    });
  if (
    path.startsWith('/documents?') ||
    path === '/search' ||
    path.startsWith('/calendar?') ||
    path === '/navigation/tree'
  ) {
    if (scenario === 'loading')
      return new Promise((_resolve, reject) =>
        options?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        ),
      );
    if (scenario === 'error')
      return response(
        {
          code: 'REVIEW_ERROR',
          message: '검증용 연결 오류입니다. 입력한 내용은 유지됩니다.',
        },
        503,
      );
    if (path === '/navigation/tree')
      return response({
        total: items.length,
        groups: items.length
          ? [
              {
                id: 'brand',
                name: scenario === 'long' ? long : '브랜딩',
                count: items.length,
                types: [{ file_type: 'PDF', count: items.length }],
              },
            ]
          : [],
      });
    if (path.startsWith('/calendar?')) {
      const requested =
        new URLSearchParams(path.split('?')[1]).get('month') || '2026-12';
      return response({
        month: requested,
        version: 1,
        pending_count: 0,
        items:
          scenario === 'empty'
            ? []
            : [
                {
                  id: 'event-a',
                  title: scenario === 'long' ? long : '프로젝트 발표',
                  date: requested + '-18',
                  state: 'candidate',
                  document_id: 'review-a',
                  revision_id: 'revision-a',
                  document_title: '학교 프로젝트',
                  quote: '프로젝트 발표 일정은 ' + requested + '-18입니다.',
                  block_id: 'b1',
                  source_available: true,
                },
              ],
      });
    }
    return response({
      items: path.includes('trash=true')
        ? items.map((item) => ({
            ...item,
            deleted_at: '2026-12-08T00:00:00Z',
            version: 1,
          }))
        : items,
      total: items.length,
      search_token: 'review-search',
      mode: 'hybrid',
    });
  }
  if (path === '/scope-snapshots') return response(scope);
  if (path === '/topics' || path === '/annotations')
    return response({ items: [] });
  return response(
    {
      code: 'REVIEW_UNSUPPORTED',
      message: '격리된 화면 검증에서 실행하지 않는 동작입니다.',
    },
    409,
  );
};
if (view === 'ask')
  sessionStorage.setItem('dropmyinfo:scope', JSON.stringify(scope));
function ReviewHome() {
  const [feedback, dispatch] = useReducer(feedbackReducer, initialFeedback);
  return (
    <HomeFeedbackContext.Provider value={dispatch}>
      <App />
      <PlacementReview live feedback={feedback} />
    </HomeFeedbackContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(
  params.get('mascot') === 'live' ? (
    <ReviewHome />
  ) : (
    <>
      <App />
      {params.get('mascot') === '1' && <PlacementReview />}
    </>
  ),
);
