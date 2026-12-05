import React, { useState } from 'react';
import { api, Row, key, go } from '../api';
import { useData, Notice, Empty, Heading, Button, useAction } from '../ui';
export default function Organize() {
  const { data: topics } = useData('/topics'),
    { data: docs } = useData('/documents?limit=200');
  const [name, setName] = useState(''),
    [topic, setTopic] = useState('');
  const a = useAction();
  return (
    <>
      <Heading
        title="주제 관리"
        description="자동 제안된 주제를 확인하고, 필요한 경우 여러 주제를 직접 지정하세요."
      />
      <div className="organize-grid">
        <aside className="panel stack">
          <h3>나의 주제</h3>
          <button onClick={() => setTopic('')}>전체 · {topics?.total}</button>
          {topics?.items.map((t: Row) => (
            <div className="row between" key={t.id}>
              <button className="text-btn" onClick={() => setTopic(t.id)}>
                {t.name} · {t.count}
              </button>
              <button
                className="micro"
                onClick={() => {
                  const n = prompt('주제 이름', t.name);
                  if (n)
                    a.run(() =>
                      api('/topics/' + t.id, 'PATCH', {
                        name: n,
                        expected_version: t.version,
                      }),
                    );
                }}
              >
                이름
              </button>
            </div>
          ))}
          <input
            className="field"
            aria-label="새 주제 이름"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={30}
            placeholder="새 주제"
          />
          <Button
            disabled={!name.trim() || a.busy}
            onClick={() =>
              a
                .run(() => api('/topics', 'POST', { name }))
                .then((r) => {
                  if (r) setName('');
                })
            }
          >
            주제 만들기
          </Button>
        </aside>
        <section className="panel stack">
          {docs?.items
            .filter((d: Row) => !topic || d.topic_ids.includes(topic))
            .map((d: Row) => (
              <div className="organize-row" key={d.id}>
                <button
                  className="result-title"
                  onClick={() => go('/reader/' + d.id)}
                >
                  {d.title}
                </button>
                <div className="tags">
                  {topics?.items.map((t: Row) => (
                    <label className="tag" key={t.id}>
                      <input
                        type="checkbox"
                        checked={d.topic_ids.includes(t.id)}
                        onChange={(e) =>
                          a.run(() =>
                            api('/documents/' + d.id + '/topics', 'PUT', {
                              expected_version: d.version,
                              topic_ids: e.target.checked
                                ? [...d.topic_ids, t.id]
                                : d.topic_ids.filter(
                                    (id: string) => id !== t.id,
                                  ),
                            }),
                          )
                        }
                      />
                      {t.name}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          {!docs?.items.length && (
            <Empty>자료를 넣으면 주제를 제안합니다.</Empty>
          )}
          {docs?.total > 200 && (
            <Notice>
              최근 200개 자료를 표시합니다. 찾기에서 주제를 좁혀 자료를
              확인하세요.
            </Notice>
          )}
        </section>
      </div>
      <RelationManager />
      {a.error && <Notice error>{a.error}</Notice>}
    </>
  );
}
function RelationManager() {
  const { data: relations } = useData('/relations'),
    { data: docs } = useData('/documents?limit=100');
  const [left, setLeft] = useState(''),
    [right, setRight] = useState(''),
    [reason, setReason] = useState('');
  const a = useAction();
  const title = (id: string) =>
    docs?.items.find((d: Row) => d.id === id)?.title || id.slice(0, 8);
  return (
    <section className="panel stack" style={{ marginTop: 20 }}>
      <h3>자료 사이의 관계</h3>
      <p className="muted micro">
        자동 관계의 근거를 확인하거나 직접 연결 이유를 남기세요.
      </p>
      <div className="row wrap">
        <select
          className="field fit"
          aria-label="연결할 첫 자료"
          value={left}
          onChange={(e) => setLeft(e.target.value)}
        >
          <option value="">첫 자료 선택</option>
          {docs?.items.map((d: Row) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
        <select
          className="field fit"
          aria-label="연결할 둘째 자료"
          value={right}
          onChange={(e) => setRight(e.target.value)}
        >
          <option value="">둘째 자료 선택</option>
          {docs?.items.map((d: Row) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
        <input
          className="field"
          style={{ maxWidth: 320 }}
          aria-label="연결 이유"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="이 자료들을 연결한 이유"
        />
        <Button
          disabled={
            a.busy || !left || !right || left === right || !reason.trim()
          }
          onClick={() =>
            a.run(
              () =>
                api('/relations', 'POST', {
                  from_id: left,
                  to_id: right,
                  reason,
                }),
              '관계를 저장했습니다.',
            )
          }
        >
          연결
        </Button>
      </div>
      {relations?.items.map((r: Row) => (
        <div className="setting-row" key={r.id}>
          <div>
            <strong>
              {title(r.from_id)} ↔ {title(r.to_id)}
            </strong>
            <p>
              {r.kind === 'manual'
                ? '직접 연결 · ' + r.evidence.reason
                : r.kind === 'direct_reference'
                  ? '원문 제목 참조 · ' + r.evidence.text
                  : '같은 주제 공유'}
            </p>
          </div>
          <Button
            disabled={a.busy}
            onClick={() => {
              if (confirm('이 연결을 해제할까요?'))
                a.run(() =>
                  api('/relations/' + r.id, 'DELETE', {
                    expected_version: r.version,
                  }),
                );
            }}
          >
            연결 해제
          </Button>
        </div>
      ))}
      {a.error && <Notice error>{a.error}</Notice>}
    </section>
  );
}
