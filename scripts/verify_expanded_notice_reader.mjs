// Synthetic notice only; real disposable API, no production content or AI calls.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire('/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json')('playwright');
const ocrReview = process.env.DMI_REVIEW_OCR === '1';
const origin = 'http://127.0.0.1:18769', out = ocrReview ? 'test-results/ocr-quality' : 'test-results/expanded-library-review';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctx = await browser.newContext({ reducedMotion: 'reduce' });
const login = await ctx.request.post(origin + '/api/v1/session/login', { headers: { Origin: origin }, data: { password: 'isolated-flow-password' } });
if (!login.ok()) throw Error('Disposable login failed');
const headers = { Origin: origin, 'X-CSRF-Token': (await login.json()).csrf_token };
const saved = await ctx.request.post(origin + '/api/v1/captures', { headers, data: { kind: 'text', title: '가상 시험 공지', content: '가상 시험 공지\n일시: 2026년 12월 9일 10:00 - 10:50\n장소: 가상 강의실\n오픈북 아니예요.', ai_allowed: false, idempotency_key: 'expanded-notice-reader-review' } });
if (!saved.ok()) throw Error('Synthetic capture failed');
const doc = await saved.json();
let original;
for (let i = 0; i < 40; i++) {
  const r = await ctx.request.get(origin + '/api/v1/documents/' + doc.id);
  original = await r.json();
  if (original.blocks?.length) break;
  await new Promise(r => setTimeout(r, 150));
}
if (!original.blocks?.length) throw Error('Synthetic extraction incomplete');
const page = await ctx.newPage(), rows = [], errors = [];
let state = 'normal', release, aiPosts = 0;
page.on('pageerror', e => errors.push(e.message));
page.on('request', r => { if (r.method() === 'POST' && /\/(answers|analyze)$/.test(r.url())) aiPosts++; });
await page.route('**/api/v1/documents/' + doc.id, async route => {
  if (state === 'loading') await new Promise(r => release = r);
  if (state === 'error') return route.fulfill({ status: 503, json: { code: 'QA_ONLY', message: '검증용 자료 읽기 오류' } });
  const summary = state === 'empty' ? '' : '일시: 2026년 12월 9일 10:00 - 10:50 · 장소: 가상 강의실 · 오픈북 아니예요.\n' + (state === 'long' ? '출제 범위와 예외 조건을 보존하는 긴 공지 설명 '.repeat(250) : '가상 시험의 출제 범위를 안내합니다.');
  return route.fulfill({ json: { ...original, warning: ocrReview ? 'OCR로 추출한 본문입니다. 숫자·영문 용어는 원본과 대조하세요. 원본과 대조해 교정한 본문입니다. 기존 AI 요약은 이전 추출 기준으로 보관했습니다.' : original.warning, summary, summary_kind: 'chatgpt', analysis: { state: 'READY', extraction_state: 'READY', completed_parts: 1, total_parts: 1, sections: [] } } });
});
try {
  for (const size of [[320,568],[375,667],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390],[667,375]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    for (const next of ['normal', 'empty', 'loading', 'error', 'long']) {
      state = next;
      await page.goto('about:blank');
      await page.goto(origin + '/#/reader/' + doc.id + '?analysis=1');
      if (state === 'loading') await page.getByText('자료를 불러오고 있습니다.', { exact: true }).waitFor();
      else if (state === 'error') await page.getByText('검증용 자료 읽기 오류', { exact: true }).waitFor();
      else {
        await page.getByRole('region', { name: '문서 요약과 전체 분석' }).waitFor();
        await page.getByText(state === 'empty' ? '본문이 준비되면 발췌를 보여드립니다.' : /일시: 2026년 12월 9일 10:00 - 10:50 · 장소: 가상 강의실 · 오픈북 아니예요/).first().waitFor();
      }
      const metrics = await page.evaluate(() => {
        const visible = e => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        const controls = [...document.querySelectorAll('button.btn, a.btn, input:not([type=checkbox]):not([type=file]), select, textarea')].filter(visible);
        return {
          overflow: document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('main.content,.reader-layout,.reader-summary')].some(e => e.scrollWidth > e.clientWidth + 1),
          small: controls.filter(e => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map(e => e.getAttribute('aria-label') || e.textContent?.slice(0, 30)),
          smallFont: controls.filter(e => e.matches('input,select,textarea')).some(e => parseFloat(getComputedStyle(e).fontSize) < 16),
        };
      });
      if (metrics.overflow || metrics.small.length || metrics.smallFont) throw Error(JSON.stringify({ state, size, ...metrics }));
      rows.push({ screen: 'reader', state, size, ...metrics });
      if (state === 'normal' && [320,844].includes(size[0])) await page.screenshot({ path: out + '/notice-reader-' + size[0] + '.png', fullPage: true });
      if (release) { release(); release = undefined; await page.getByRole('region', { name: '문서 요약과 전체 분석' }).waitFor(); }
    }
  }
  if (errors.length || aiPosts) throw Error(JSON.stringify({ errors, aiPosts }));
  await writeFile(out + '/notice-reader-rwd.json', JSON.stringify({ rows, errors, ai_posts: aiPosts, actual_ai_requests: 0, synthetic_notice_only: true }, null, 2) + '\n');
  console.log(rows.length + ' notice reader RWD states passed');
} finally {
  if (release) release();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await browser.close();
}
