import React, { useState, Suspense, lazy } from 'react';
import { FileText, Orbit } from 'lucide-react';
import { Row, go } from '../api';
import { useData, Notice, Empty, Heading, Button } from '../ui';
const Space = lazy(() => import('../Space'));
export default function MapPage() {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const [topic, setTopic] = useState(''),
    [selected, setSelected] = useState('');
  const { data, error } = useData(
    '/map' +
      (topic
        ? '?topic=' + topic
        : params.get('search')
          ? '?search_token=' + params.get('search')
          : ''),
  );
  const { data: doc, error: docError } = useData(
    selected ? '/documents/' + selected : '/topics',
  );
  return (
    <>
      <Heading
        title="나의 자료 공간"
        description="주제를 따라 들어가고, 연결된 자료를 발견하세요."
      />
      <div className="filters">
        <select
          className="field fit"
          aria-label="공간 주제 범위"
          value={topic}
          onChange={(e) => {
            setTopic(e.target.value);
            setSelected('');
          }}
        >
          <option value="">전체 공간</option>
          <option value="unclassified">미분류</option>
          {data?.topics.map((t: Row) => (
            <option value={t.id} key={t.id}>
              {t.name} · {t.count}
            </option>
          ))}
        </select>
        <Button onClick={() => go('/library')}>모든 기록 보기</Button>
      </div>
      {error && <Notice error>{error}</Notice>}
      {!data && !error && <Empty>자료 연결 지도를 불러오고 있습니다.</Empty>}
      {data && (
        <div className="space-layout">
          <Suspense fallback={<Empty>3D 공간을 불러오고 있습니다.</Empty>}>
            <Space data={data} onSelect={setSelected} selectedId={selected} />
          </Suspense>
          <aside className="panel stack">
            {selected && docError ? (
              <Notice error>{docError}</Notice>
            ) : selected && !doc?.title ? (
              <p role="status">선택한 자료를 불러오고 있습니다.</p>
            ) : selected && doc?.title ? (
              <>
                <span className="eyebrow">선택한 자료</span>
                <FileText size={38} color="var(--accent)" />
                <h2>{doc.title}</h2>
                <p className="muted">
                  {doc.file_type} · {doc.date}
                </p>
                <p className="space-detail-summary">
                  {doc.summary || doc.warning || '원본으로 보관된 자료입니다.'}
                </p>
                <Button primary onClick={() => go('/reader/' + selected)}>
                  원문 읽기
                </Button>
                <Button onClick={() => go('/ask?document=' + selected)}>
                  이 자료에 질문
                </Button>
              </>
            ) : (
              <>
                <Orbit size={36} color="var(--accent)" />
                <h2>자료를 선택해 보세요.</h2>
                <p className="muted">
                  제목이나 점을 누르면 연결된 자료가 강조됩니다. 주제 이름을
                  누르면 가까이 볼 수 있어요.
                </p>
                <p className="micro muted">
                  선은 주제 공유 또는 원문에 나타난 제목 참조를 뜻합니다. 사실
                  관계를 의미하지 않습니다.
                </p>
              </>
            )}
          </aside>
        </div>
      )}
      <details className="panel map-accessible">
        <summary>화면에 표시된 자료 목록 · {data?.nodes.length || 0}개</summary>
        {data?.nodes.map((n: Row) => (
          <button
            key={n.id}
            className="list-link"
            onClick={() => go('/reader/' + n.id)}
          >
            {n.title} ↗
          </button>
        ))}
      </details>
    </>
  );
}
