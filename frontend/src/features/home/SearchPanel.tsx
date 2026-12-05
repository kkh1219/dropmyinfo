import { Search, Sparkles, AlertCircle } from 'lucide-react';
import { Notice } from '../../ui';
import type { HomeWorkspace } from './useHomeWorkspace';
export default function SearchPanel({
  workspace: w,
}: {
  workspace: HomeWorkspace;
}) {
  return (
    <section className="home-search-panel" aria-labelledby="home-search-title">
      <div className="home-panel-heading">
        <span className="home-symbol">
          <Search aria-hidden="true" />
        </span>
        <h2 id="home-search-title">내 자료 검색</h2>
        <span className="home-scope-label">저장한 자료만</span>
      </div>
      <p className="home-panel-description">
        제목이나 기억나는 내용으로 찾아보세요.
      </p>
      <form
        className="home-search-form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          w.search();
        }}
      >
        <label className="home-sr-only" htmlFor="home-query">
          내 저장 자료 검색
        </label>
        <div className="home-query-box">
          <Search size={20} aria-hidden="true" />
          <input
            id="home-query"
            ref={w.searchInput}
            type="search"
            value={w.query}
            onChange={(e) => w.setQuery(e.target.value)}
            maxLength={2000}
            placeholder="어떤 자료가 필요하세요?"
            autoComplete="off"
            aria-describedby="home-search-help"
          />
        </div>
        <button
          className="btn primary home-search-submit"
          disabled={!w.query.trim() || w.searching}
        >
          {w.searching ? '자료를 찾고 있어요…' : '내 자료 찾기'}
        </button>
      </form>
      <div className="home-query-examples" aria-label="검색어 예시">
        <span>예를 들면</span>
        {['브랜드 사례', '회의록', '사진 속 문구'].map((example) => (
          <button
            key={example}
            onClick={() => {
              w.setQuery(example);
              w.searchInput.current?.focus();
            }}
          >
            {example}
          </button>
        ))}
      </div>
      <div className="home-search-note" id="home-search-help">
        <Sparkles size={18} aria-hidden="true" />
        <p>
          내용으로 찾고, 원문으로 확인하세요.
          <br />
          찾은 자료를 근거로 AI 질문도 이어갈 수 있어요.
        </p>
      </div>
      {w.searchError && (
        <div className="home-error" role="alert">
          <Notice error>
            <AlertCircle size={18} aria-hidden="true" />
            {w.searchError}
          </Notice>
          <button className="btn" onClick={w.search} disabled={w.searching}>
            다시 검색
          </button>
        </div>
      )}
    </section>
  );
}
