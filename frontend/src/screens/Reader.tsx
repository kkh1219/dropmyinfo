import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { api, Row, key, go, locator, citationPath } from '../api';
import { useData, Notice, Empty, Heading, Button, useAction } from '../ui';
import OriginalPreview, { fileSize } from '../features/reader/OriginalPreview';
import SummaryPanel from '../features/reader/SummaryPanel';
export default function Reader({
  id,
  block,
  revision,
}: {
  id: string;
  block: string | null;
  revision: string | null;
}) {
  const { data: d, error } = useData('/documents/' + id);
  const [view, setView] = useState('text'),
    [title, setTitle] = useState(''),
    [revisionId, setRevisionId] = useState(revision || ''),
    [oldContent, setOldContent] = useState<{
      key: string;
      blocks: Row[];
      error?: string;
    } | null>(null),
    [password, setPassword] = useState('');
  const revisionInput = useRef<HTMLInputElement>(null);
  const { data: revisionList } = useData('/documents/' + id + '/revisions');
  const a = useAction();
  useEffect(() => {
    setRevisionId(revision || '');
  }, [id, revision]);
  useEffect(() => {
    if (!revisionId || !d || revisionId === d.revision_id) return;
    let active = true;
    const abort = new AbortController();
    const requestKey = id + ':' + revisionId;
    api(
      '/documents/' + id + '/content?revision_id=' + revisionId,
      'GET',
      undefined,
      abort.signal,
    )
      .then((result) => {
        if (active) setOldContent({ key: requestKey, blocks: result.blocks });
      })
      .catch((error) => {
        if (active && error.name !== 'AbortError')
          setOldContent({ key: requestKey, blocks: [], error: error.message });
      });
    return () => {
      active = false;
      abort.abort();
    };
  }, [id, revisionId, d?.revision_id, d?.version]);
  useEffect(() => {
    setTitle(d?.title || '');
  }, [d?.title]);
  useEffect(() => {
    if (block && d)
      setTimeout(
        () =>
          document
            .getElementById('block-' + block)
            ?.scrollIntoView({ block: 'center' }),
        100,
      );
  }, [block, d]);
  if (error) return <Notice error>{error}</Notice>;
  if (!d) return <Empty>자료를 불러오고 있습니다.</Empty>;
  const shownType =
    revisionList?.items.find((r: Row) => r.id === revisionId)?.file_type ||
    d.file_type;
  const oldRevision = revisionId && revisionId !== d.revision_id;
  const revisionContent =
    oldContent?.key === id + ':' + revisionId ? oldContent : null;
  const blocks = oldRevision ? revisionContent?.blocks : d.blocks;
  const note = () =>
    go(
      d.default_note_id
        ? '/editor/' + d.default_note_id
        : '/editor?document=' + id,
    );
  return (
    <>
      <Heading
        title={d.title}
        description={`${d.file_type} · ${d.date} · ${fileSize(d.size)}`}
        action={
          <Button onClick={() => go('/library')}>
            <ArrowLeft />
            기록
          </Button>
        }
      />
      <div className="reader-layout">
        <section className="panel">
          <div className="filters">
            <select
              className="field fit"
              aria-label="원문 버전"
              value={revisionId}
              onChange={(e) => {
                setRevisionId(e.target.value);
              }}
            >
              <option value="">현재 원문</option>
              {revisionList?.items
                .filter((r: Row) => r.id !== d.revision_id)
                .map((r: Row) => (
                  <option value={r.id} key={r.id}>
                    {r.created_at.slice(0, 16)} · {r.file_name}
                  </option>
                ))}
            </select>
            <Button
              disabled={a.busy}
              onClick={() => revisionInput.current?.click()}
            >
              새 원문 버전 추가
            </Button>
            <input
              hidden
              type="file"
              ref={revisionInput}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.set('file', f);
                fd.set('expected_version', String(d.version));
                fd.set('idempotency_key', key());
                a.run(
                  () => api('/documents/' + id + '/revisions', 'POST', fd),
                  '이전 원본을 보존하고 새 버전을 저장했습니다.',
                ).then((r) => {
                  if (r) {
                    setRevisionId('');
                    setOldContent(null);
                  }
                });
                e.target.value = '';
              }}
            />
          </div>
          <div className="document-toolbar">
            <div className="tabs">
              <button
                className={view === 'text' ? 'active' : ''}
                onClick={() => setView('text')}
              >
                추출 본문
              </button>
              <button
                className={view === 'original' ? 'active' : ''}
                onClick={() => setView('original')}
              >
                원본 미리보기
              </button>
            </div>
            <a
              className="btn"
              href={
                '/api/v1/documents/' +
                id +
                '/original' +
                (revisionId ? '?revision_id=' + revisionId : '')
              }
            >
              <Download />
              원본 다운로드
            </a>
          </div>
          {d.warning && <Notice>{d.warning}</Notice>}
          {d.file_type === 'PDF' && d.extraction_state === 'LOCKED' && (
            <div className="snapshot stack">
              <label className="form-field">
                이 PDF의 암호
                <input
                  type="password"
                  autoComplete="off"
                  value={password}
                  maxLength={256}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <p className="micro muted">
                암호는 암호화된 5분 단일 사용 경로로 파서에 전달하고 작업·백업에
                남기지 않습니다.
              </p>
              <Button
                disabled={a.busy || !password}
                onClick={() =>
                  a
                    .run(() =>
                      api('/documents/' + id + '/unlock', 'POST', {
                        password,
                        expected_version: d.version,
                      }),
                    )
                    .then((r) => {
                      if (r) setPassword('');
                    })
                }
              >
                암호로 다시 분석
              </Button>
            </div>
          )}
          {view === 'text' ? (
            <article className="document-sheet">
              <div className="sheet-label">추출 본문 · 원본과 별도 보관</div>
              {oldRevision && revisionContent?.error && (
                <Notice error>{revisionContent.error}</Notice>
              )}
              {blocks?.length ? (
                blocks.map((b: Row) => (
                  <section
                    key={b.id}
                    id={'block-' + b.id}
                    className={'text-block' + (b.id === block ? ' cited' : '')}
                  >
                    <small className="block-location">
                      {locator(b.locator)}
                      {b.formula ? ' · 수식 ' + b.formula : ''}
                    </small>
                    <p>{b.text}</p>
                  </section>
                ))
              ) : (
                <Empty>본문 추출을 기다리거나 원본 파일에서 확인하세요.</Empty>
              )}
            </article>
          ) : (
            <OriginalPreview
              key={id + ':' + (revisionId || d.revision_id)}
              id={id}
              revision={revisionId || d.revision_id}
              fileType={shownType}
              title={d.title}
            />
          )}
        </section>
        <aside className="reader-side panel">
          <SummaryPanel document={d} oldRevision={!!oldRevision} />
          {['CSV', 'TSV', 'XLSX'].includes(d.file_type) && !revisionId && (
            <CalculationPanel document={d} />
          )}
          <section>
            <h3>자료 활용</h3>
            <Button primary onClick={() => go('/ask?document=' + id)}>
              이 자료에 질문
            </Button>
            <Button onClick={note}>메모 작성·편집</Button>
          </section>
          <section>
            <label className="form-field">
              자료 이름
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
              />
            </label>
            <Button
              disabled={a.busy || title === d.title}
              onClick={() =>
                a.run(
                  () =>
                    api('/documents/' + id, 'PATCH', {
                      title,
                      expected_version: d.version,
                    }),
                  '이름을 저장했습니다.',
                )
              }
            >
              이름 저장
            </Button>
            <label className="setting-row">
              <span>외부 AI 사용 허용</span>
              <input
                type="checkbox"
                checked={d.ai_allowed}
                onChange={(e) =>
                  a.run(() =>
                    api('/documents/' + id, 'PATCH', {
                      ai_allowed: e.target.checked,
                      expected_version: d.version,
                    }),
                  )
                }
              />
            </label>
            <Button
              disabled={a.busy}
              onClick={() => {
                if (confirm('이 자료를 휴지통으로 옮길까요?'))
                  a.run(() =>
                    api('/documents/' + id + '/trash', 'POST', {
                      expected_version: d.version,
                    }),
                  ).then((r) => {
                    if (r) go('/library');
                  });
              }}
            >
              휴지통으로 이동
            </Button>
          </section>
          {a.error && <Notice error>{a.error}</Notice>}
        </aside>
      </div>
    </>
  );
}
function CalculationPanel({ document }: { document: Row }) {
  const sheets = Array.from(
    new Set<string>(
      document.blocks
        .filter((b: Row) => b.locator.kind === 'cell')
        .map((b: Row) => b.locator.sheet),
    ),
  );
  const [sheet, setSheet] = useState(sheets[0] || ''),
    [range, setRange] = useState('A1:B10'),
    [operation, setOperation] = useState('sum'),
    [result, setResult] = useState<Row | null>(null);
  const a = useAction();
  return (
    <section className="snapshot stack">
      <h3>저장된 셀 값 계산</h3>
      <select
        className="field"
        aria-label="계산 시트"
        value={sheet}
        onChange={(e) => setSheet(e.target.value)}
      >
        {sheets.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <input
        className="field"
        aria-label="계산 셀 범위"
        value={range}
        onChange={(e) => setRange(e.target.value)}
        placeholder="B2:B10"
      />
      <select
        className="field"
        aria-label="계산 종류"
        value={operation}
        onChange={(e) => setOperation(e.target.value)}
      >
        {[
          ['sum', '합계'],
          ['average', '평균'],
          ['min', '최솟값'],
          ['max', '최댓값'],
          ['count', '숫자 개수'],
        ].map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <Button
        disabled={a.busy || !sheet}
        onClick={() =>
          a
            .run(
              () =>
                api('/calculations', 'POST', {
                  document_id: document.id,
                  revision_id: document.revision_id,
                  sheet,
                  range,
                  operation,
                }),
              undefined,
              false,
            )
            .then((r) => {
              if (r) setResult(r);
            })
        }
      >
        로컬에서 계산
      </Button>
      {result && (
        <>
          <h2>{result.result}</h2>
          <p className="micro muted">
            숫자 {result.numeric_count}개 · 제외 {result.skipped_count}개 ·{' '}
            {result.warning}
          </p>
          <details>
            <summary>계산 근거 셀 보기</summary>
            {result.citations.map((c: Row) => (
              <button
                className="list-link"
                key={c.block_id}
                onClick={() => go(citationPath(c))}
              >
                {locator(c.locator)} · {c.value}
              </button>
            ))}
          </details>
        </>
      )}
      {a.error && <Notice error>{a.error}</Notice>}
    </section>
  );
}
