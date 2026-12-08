import React, { useRef, useContext } from 'react';
import { Search, Plus } from 'lucide-react';
import { api, Row, go, scopeBody } from '../api';
import {
  useData,
  Notice,
  Empty,
  Heading,
  Button,
  useAction,
  Cards,
} from '../ui';
import {
  LibraryMemoryContext,
  newLibraryMemory,
  type LibraryMemory,
} from '../features/library/LibraryMemory';
import { useLibraryView } from '../features/library/useLibraryView';
import '../features/library/library.css';
import { SearchAnswer } from '../features/library/SearchAnswer';
export default function Library({
  find,
  initialQuery = '',
}: {
  find: boolean;
  initialQuery?: string;
}) {
  const shared = useContext(LibraryMemoryContext),
    local = useRef(new Map<string, LibraryMemory>());
  const views = shared ?? local.current,
    viewKey = find ? 'find:' + initialQuery.slice(0, 2000) : 'library';
  let memory = views.get(viewKey);
  if (!memory) {
    memory = newLibraryMemory(find ? initialQuery : '');
    views.set(viewKey, memory);
  }
  return <LibraryView key={viewKey} find={find} memory={memory} />;
}
function LibraryView({
  find,
  memory,
}: {
  find: boolean;
  memory: LibraryMemory;
}) {
  const view = useLibraryView(memory);
  const { query, type, topic, tab } = view.form;
  const { result, selected, toggle, setQuery, setType, setTopic, setTab } =
    view;
  const { data: topics } = useData('/topics'),
    { data: notes } = useData('/annotations');
  const a = useAction();
  const scopeErrorCurrent = useRef<(() => boolean) | null>(null);
  const busy = view.busy || a.busy;
  const ask = () => {
    if (busy || view.error || !result?.total) return;
    const current = view.scopeGuard();
    scopeErrorCurrent.current = current;
    return a.run(
      async () => {
        try {
          const scope = await api(
            '/scope-snapshots',
            'POST',
            scopeBody(selected, result?.search_token),
          );
          if (!current()) return;
          sessionStorage.setItem('dropmyinfo:scope', JSON.stringify(scope));
          go('/ask');
        } catch (error) {
          if (current()) throw error;
        }
      },
      undefined,
      false,
    );
  };
  return (
    <div
      ref={view.root}
      className={'library-view' + (find ? ' find-home' : '')}
    >
      <Heading
        title={find ? '기억나는 만큼만, 찾아보세요.' : '나의 기록'}
        description="저장한 내용과 원문을 한곳에서 확인하세요."
        action={
          !find ? (
            <Button onClick={() => go('/editor')}>
              <Plus />새 메모
            </Button>
          ) : undefined
        }
      />
      {!find && (
        <div className="tabs">
          <button
            className={tab === 'documents' ? 'active' : ''}
            onClick={() => setTab('documents')}
          >
            자료
          </button>
          <button
            className={tab === 'notes' ? 'active' : ''}
            onClick={() => setTab('notes')}
          >
            메모
          </button>
        </div>
      )}
      {!find && tab === 'notes' ? (
        <div className="result-list">
          {notes?.items.map((n: Row) => (
            <button
              key={n.id}
              className="panel note-row"
              onClick={() => go('/editor/' + n.id)}
            >
              <strong>{n.title}</strong>
              <p className="muted">{n.content.slice(0, 150)}</p>
              <small>
                버전 {n.version} · {n.updated_at.slice(0, 10)}
              </small>
            </button>
          ))}
          {!notes?.items.length && <Empty>아직 작성한 메모가 없습니다.</Empty>}
        </div>
      ) : (
        <>
          <form
            className="memory-find-form"
            onSubmit={(e) => {
              e.preventDefault();
              view.search();
            }}
          >
            <Search />
            <input
              aria-label="자료 검색"
              placeholder="지난번 저장한 브랜드 사례, 회의록, 사진 속 문구…"
              value={query}
              maxLength={2000}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="btn primary" disabled={busy}>
              찾기
            </button>
          </form>
          <div className="filters">
            <select
              aria-label="파일 형식"
              className="field fit"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">모든 형식</option>
              {[
                'PDF',
                'DOCX',
                'XLSX',
                'PPTX',
                'HWP',
                'TXT',
                'MD',
                'CSV',
                'PNG',
                'JPG',
                'URL',
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="주제"
              className="field fit"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            >
              <option value="">모든 주제</option>
              <option value="unclassified">미분류</option>
              {topic &&
                topic !== 'unclassified' &&
                !topics?.items?.some((t: Row) => t.id === topic) && (
                  <option value={topic}>선택한 주제 · 목록 확인 필요</option>
                )}
              {topics?.items.map((t: Row) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <span className="muted micro">
              {result?.total || 0}개 · {selected.length}개 선택
            </span>
            <div className="grow" />
            <Button
              disabled={
                !result?.total ||
                busy ||
                !!view.error ||
                (!selected.length && result?.interpretations?.length > 1)
              }
              onClick={ask}
            >
              이 범위에 질문
            </Button>
            <Button
              disabled={!result?.total || busy || !!view.error}
              onClick={() =>
                go(
                  '/space' +
                    (result?.search_token
                      ? '?search=' + result.search_token
                      : ''),
                )
              }
            >
              공간으로 보기
            </Button>
          </div>
          {view.error && (
            <div role="alert">
              <Notice error>{view.error}</Notice>
              <Button onClick={() => void view.refresh()} disabled={busy}>
                다시 불러오기
              </Button>
            </div>
          )}
          {a.error && scopeErrorCurrent.current?.() && (
            <Notice error>{a.error}</Notice>
          )}
          {result?.submitted_query && !view.busy && !view.error && (
            <SearchAnswer result={result} />
          )}
          {result?.items.length ? (
            <Cards items={result.items} selected={selected} toggle={toggle} />
          ) : (
            <Empty>
              {view.busy
                ? '찾고 있습니다.'
                : '일치하는 자료가 없습니다. 다른 단어로 찾아보세요.'}
            </Empty>
          )}
          {result?.next_cursor != null && (
            <Button onClick={view.more} disabled={busy || !!view.error}>
              더 보기
            </Button>
          )}
        </>
      )}
    </div>
  );
}
