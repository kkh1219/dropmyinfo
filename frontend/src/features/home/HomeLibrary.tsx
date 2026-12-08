import { Sparkles, Upload, Search } from 'lucide-react';
import { go } from '../../api';
import { Button, Cards, Notice } from '../../ui';
import { SearchAnswer } from '../library/SearchAnswer';
import type { HomeWorkspace } from './useHomeWorkspace';
function HomeEmpty({
  kind,
  onAction,
}: {
  kind: 'search' | 'library';
  onAction: () => void;
}) {
  return (
    <div className="home-empty">
      <span className="home-empty-symbol">
        {kind === 'search' ? (
          <Search aria-hidden="true" />
        ) : (
          <Upload aria-hidden="true" />
        )}
      </span>
      <div>
        <h3>
          {kind === 'search'
            ? '다른 단서로 찾아볼까요?'
            : '첫 번째 자료를 기다리고 있어요.'}
        </h3>
        <p>
          {kind === 'search'
            ? '일치하는 자료가 없습니다. 단서를 바꿔 찾아보세요.'
            : '좋은 자료를 발견하면, 여기에 넣어두세요.'}
        </p>
      </div>
      <Button onClick={onAction}>
        {kind === 'search' ? '검색어 다시 입력' : '첫 자료 넣기'}
      </Button>
    </div>
  );
}
export function HomeSearchResults({
  workspace: w,
}: {
  workspace: HomeWorkspace;
}) {
  const result = w.result;
  const ambiguous = (result?.interpretations?.length ?? 0) > 1;
  if (w.searching)
    return (
      <div className="home-search-status" role="status">
        <span className="home-loading-dot" aria-hidden="true" />
        저장한 자료를 검색하고 있습니다.
      </div>
    );
  if (!result) return null;
  return (
    <section className="home-results" aria-labelledby="home-results-title">
      <span className="home-sr-only" role="status" aria-label="검색 완료">
        {result.total}개의 자료를 찾았습니다.
      </span>
      <div className="home-results-heading">
        <div>
          <h2 id="home-results-title">
            검색 결과 <span>{result.total}개</span>
          </h2>
          <p>
            {result.submitted_query} ·{' '}
            {result.mode === 'calendar'
              ? '일정 날짜 검색'
              : result.mode === 'hybrid'
                ? '의미·본문 검색'
                : '본문 검색'}
          </p>
        </div>
        {result.total > 0 && !ambiguous && (
          <Button
            disabled={
              !w.aiReady ||
              w.question.busy ||
              !result.search_token ||
              result.interpretations?.length > 1
            }
            onClick={w.ask}
          >
            <Sparkles size={16} />이 결과로 AI에게 질문
          </Button>
        )}
      </div>
      {result.total > 0 && !ambiguous && (
        <p className="home-ai-status">
          {w.aiReady
            ? '질문으로 검색하면 허용한 자료를 읽고 아래에 답합니다. 자료별 굵은 문장과 원문도 확인해 보세요.'
            : w.aiError
              ? 'ChatGPT 상태를 확인하지 못했습니다. 자료 검색과 원문 열람은 계속할 수 있습니다.'
              : 'AI 답변은 ChatGPT 연결과 구독 비용 조건 확인 후 사용할 수 있습니다.'}
          {!w.aiReady && (
            <button className="text-btn" onClick={() => go('/ai')}>
              연결 상태 보기
            </button>
          )}
        </p>
      )}
      {result.total > 0 && <SearchAnswer result={result} />}
      {w.question.error && <Notice error>{w.question.error}</Notice>}
      {result.items.length ? (
        <Cards items={result.items} />
      ) : (
        <HomeEmpty
          kind="search"
          onAction={() => {
            w.searchInput.current?.focus();
            w.searchInput.current?.select();
          }}
        />
      )}
      {result.next_cursor != null && (
        <Button
          onClick={() =>
            go('/find?q=' + encodeURIComponent(result.submitted_query))
          }
        >
          전체 검색 결과 보기
        </Button>
      )}
    </section>
  );
}
