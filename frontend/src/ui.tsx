import React, { createContext, useEffect, useState, useContext } from 'react';
import { FileText, Database, ExternalLink } from 'lucide-react';
import { api, ApiError, Row, key, go, locator, citationPath } from './api';
export const Ctx = createContext<{
  notify: (s: string) => void;
  changed: () => void;
  tick: number;
}>({ notify: () => {}, changed: () => {}, tick: 0 });
export function useData(path: string, deps: unknown[] = []) {
  const { tick } = useContext(Ctx);
  const [resource, setResource] = useState<{
      path: string;
      value: Row;
    } | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    setError('');
    api(path, 'GET', undefined, abort.signal)
      .then((x) => {
        if (active) setResource({ path, value: x });
      })
      .catch((e) => {
        if (active && e.name !== 'AbortError') setError(e.message);
      });
    return () => {
      active = false;
      abort.abort();
    };
  }, [path, tick, ...deps]);
  return { data: resource?.path === path ? resource.value : null, error };
}
export function Notice({
  children,
  error = false,
}: {
  children: React.ReactNode;
  error?: boolean;
}) {
  return <div className={'notice' + (error ? ' error' : '')}>{children}</div>;
}
export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="empty-state">
      <Database size={30} />
      <p>{children}</p>
    </div>
  );
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">YOUR PERSONAL MEMORY</div>
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Button({
  children,
  onClick,
  disabled = false,
  primary = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      className={'btn' + (primary ? ' primary' : '')}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function useAction() {
  const { notify, changed } = useContext(Ctx);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return {
    busy,
    error,
    run: async (
      fn: () => Promise<any>,
      message?: string,
      invalidate = true,
    ) => {
      setBusy(true);
      setError('');
      try {
        const result = await fn();
        if (invalidate) changed();
        if (message) notify(message);
        return result;
      } catch (e) {
        const x = e as ApiError;
        setError(
          x.message +
            (x.code === 'VERSION_CONFLICT'
              ? ' · 다른 기기의 최신 내용을 확인한 뒤 다시 저장하세요.'
              : ''),
        );
        return null;
      } finally {
        setBusy(false);
      }
    },
  };
}
export function Cards({
  items,
  selected = [],
  toggle,
}: {
  items: Row[];
  selected?: string[];
  toggle?: (id: string) => void;
}) {
  return (
    <div className="result-list">
      {items.map((d) => (
        <article
          className={
            'result-card' + (selected.includes(d.id) ? ' selected' : '')
          }
          key={d.id}
        >
          {toggle && (
            <label className="selection-control">
              <input
                type="checkbox"
                aria-label={d.title + ' 선택'}
                checked={selected.includes(d.id)}
                onChange={() => toggle(d.id)}
              />
            </label>
          )}
          <div className="file-icon">
            <FileText />
          </div>
          <div className="grow">
            <button
              className="result-title"
              onClick={() => go('/reader/' + d.id)}
            >
              {d.title}
            </button>
            <div className="result-meta">
              {d.file_type} · {d.created_at?.slice(0, 10)} ·{' '}
              {d.search_state === 'HYBRID_READY'
                ? '의미 검색 가능'
                : d.search_state === 'LEXICAL_READY'
                  ? '본문 검색 가능'
                  : '원본 보관'}
            </div>
            <p className="snippet">
              {d.snippet_parts?.length
                ? d.snippet_parts.map((part: Row, i: number) =>
                    part.strong ? (
                      <strong key={i}>{part.text}</strong>
                    ) : (
                      <React.Fragment key={i}>{part.text}</React.Fragment>
                    ),
                  )
                : d.snippet ||
                  d.summary ||
                  d.warning ||
                  '원본에서 내용을 확인하세요.'}
            </p>
            {d.block_id && (
              <button
                className="text-btn search-source"
                onClick={() => go(citationPath({ ...d, document_id: d.id }))}
              >
                {locator(d.locator ?? {})} 원문 보기
              </button>
            )}
            <div className="tags">
              {!d.ai_allowed && <span className="tag">외부 AI 제외</span>}
              <span className="tag">{d.extraction_state}</span>
            </div>
            <button
              className="btn"
              aria-label={d.title + ' AI 분석 열기'}
              onClick={() => go('/reader/' + d.id + '?analysis=1')}
            >
              AI 분석
            </button>
          </div>
          <button
            className="icon-btn"
            aria-label={d.title + ' 열기'}
            onClick={() => go('/reader/' + d.id)}
          >
            <ExternalLink />
          </button>
        </article>
      ))}
    </div>
  );
}
