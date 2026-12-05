import React, { useEffect, useRef, useState, useContext } from 'react';
import { Search, Plus } from 'lucide-react';
import { api, Row, key, go, scopeBody } from '../api';
import {
  useData,
  Notice,
  Empty,
  Heading,
  Button,
  useAction,
  Cards,
  Ctx,
} from '../ui';
export default function Library({
  find,
  initialQuery = '',
}: {
  find: boolean;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery.slice(0, 2000)),
    [result, setResult] = useState<Row | null>(null),
    [type, setType] = useState(''),
    [topic, setTopic] = useState(''),
    [selected, setSelected] = useState<string[]>([]),
    [tab, setTab] = useState('documents');
  const { data: topics } = useData('/topics'),
    { data: notes } = useData('/annotations');
  const a = useAction();
  const filters = { type, topic };
  const seq = useRef(0);
  const { tick } = useContext(Ctx);
  const load = async (search = false, cursor = 0) => {
    const n = ++seq.current;
    const r = await a.run(
      () =>
        search && query.trim()
          ? api('/search', 'POST', { query, filters, cursor, limit: 40 })
          : api(
              '/documents?limit=40&cursor=' +
                cursor +
                (type ? '&type=' + type : '') +
                (topic ? '&topic=' + topic : ''),
            ),
      undefined,
      false,
    );
    if (r && n === seq.current) {
      setResult((old) =>
        cursor ? { ...r, items: [...(old?.items || []), ...r.items] } : r,
      );
      if (!cursor) setSelected([]);
    }
  };
  useEffect(() => {
    load(find);
  }, [find, tick, type, topic]);
  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((i) => i !== id) : [...s, id],
    );
  const ask = () =>
    a.run(async () => {
      const scope = await api(
        '/scope-snapshots',
        'POST',
        scopeBody(selected, result?.search_token),
      );
      sessionStorage.setItem('dropmyinfo:scope', JSON.stringify(scope));
      go('/ask');
    });
  return (
    <div className={find ? 'find-home' : ''}>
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
              load(true);
            }}
          >
            <Search />
            <input
              aria-label="자료 검색"
              placeholder="지난번 저장한 브랜드 사례, 회의록, 사진 속 문구…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="btn primary" disabled={a.busy}>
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
            <Button disabled={!result?.total || a.busy} onClick={ask}>
              이 범위에 질문
            </Button>
            <Button
              disabled={!result?.total}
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
          {a.error && <Notice error>{a.error}</Notice>}
          {result?.items.length ? (
            <Cards items={result.items} selected={selected} toggle={toggle} />
          ) : (
            <Empty>
              {a.busy
                ? '찾고 있습니다.'
                : '일치하는 자료가 없습니다. 다른 단어로 찾아보세요.'}
            </Empty>
          )}
          {result?.next_cursor != null && (
            <Button onClick={() => load(find || !!query, result.next_cursor)}>
              더 보기
            </Button>
          )}
        </>
      )}
    </div>
  );
}
