import { useContext, useEffect, useState } from 'react';
import { ChevronRight, FileText, Folder } from 'lucide-react';
import { api, go, Row } from '../../api';
import { Ctx, Notice, useData } from '../../ui';

function TreeFiles({
  topic,
  type,
  onNavigate,
}: {
  topic: string;
  type: string;
  onNavigate?: () => void;
}) {
  const [items, setItems] = useState<Row[]>([]),
    [cursor, setCursor] = useState<number | null>(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const { tick } = useContext(Ctx);
  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setError('');
    api(
      '/documents?limit=40&topic=' +
        encodeURIComponent(topic) +
        '&type=' +
        encodeURIComponent(type),
      'GET',
      undefined,
      abort.signal,
    )
      .then((data) => {
        setItems(data.items);
        setCursor(data.next_cursor ?? null);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setBusy(false);
      });
    return () => abort.abort();
  }, [topic, type, tick]);
  const more = async () => {
    if (cursor == null || busy) return;
    setBusy(true);
    try {
      const data = await api(
        '/documents?limit=40&cursor=' +
          cursor +
          '&topic=' +
          encodeURIComponent(topic) +
          '&type=' +
          encodeURIComponent(type),
      );
      setItems((old) => [...old, ...data.items]);
      setCursor(data.next_cursor ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tree-files">
      {items.map((d) => (
        <button
          key={d.id}
          onClick={() => {
            go('/reader/' + d.id);
            onNavigate?.();
          }}
        >
          <FileText size={16} aria-hidden="true" />
          <span>{d.title}</span>
        </button>
      ))}
      {busy && <p role="status">자료를 불러오고 있어요.</p>}
      {error && <Notice error>{error}</Notice>}
      {cursor != null && items.length > 0 && (
        <button onClick={more} disabled={busy}>
          자료 더 보기
        </button>
      )}
    </div>
  );
}
function FormatBranch({
  topic,
  type,
  count,
  onNavigate,
}: {
  topic: string;
  type: string;
  count: number;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <ChevronRight size={14} aria-hidden="true" />
        <span>{type}</span>
        <small>{count}</small>
      </summary>
      {open && <TreeFiles topic={topic} type={type} onNavigate={onNavigate} />}
    </details>
  );
}
export default function DocumentTree({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
  const { data, error } = useData('/navigation/tree');
  return (
    <section className="document-tree" aria-label="저장 자료 트리">
      <div className="tree-heading">
        <span>저장한 자료</span>
        {data && <small>{data.total}개</small>}
      </div>
      {error ? (
        <Notice error>{error}</Notice>
      ) : !data ? (
        <p role="status">분류를 불러오고 있어요.</p>
      ) : data.groups.length ? (
        data.groups.map((g: Row) => (
          <details key={g.id}>
            <summary>
              <ChevronRight size={14} aria-hidden="true" />
              <Folder size={16} aria-hidden="true" />
              <span>{g.name}</span>
              <small>{g.count}</small>
            </summary>
            <div className="tree-formats">
              {g.types.map((t: Row) => (
                <FormatBranch
                  key={t.file_type}
                  topic={g.id}
                  type={t.file_type}
                  count={t.count}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </details>
        ))
      ) : (
        <p className="muted">자료를 넣으면 주제별로 여기에 모입니다.</p>
      )}
    </section>
  );
}
