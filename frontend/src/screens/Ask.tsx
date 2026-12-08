import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, Row, key, go, locator, citationPath } from '../api';
import { useData, Notice, Heading, Button, useAction } from '../ui';
export default function Ask({
  documentId,
  initialQuestion = '',
}: {
  documentId: string | null;
  initialQuestion?: string;
}) {
  const [scope, setScope] = useState<Row | null>(null),
    [question, setQuestion] = useState(initialQuestion.slice(0, 4000)),
    [answer, setAnswer] = useState<Row | null>(null);
  const { data: ai } = useData('/ai/status');
  const a = useAction();
  useEffect(() => {
    let alive = true;
    if (documentId)
      api('/scope-snapshots', 'POST', { document_ids: [documentId] }).then(
        (s) => {
          if (alive) setScope(s);
        },
      );
    else {
      const old = sessionStorage.getItem('dropmyinfo:scope');
      if (old) {
        const s = JSON.parse(old);
        if (s.expires_at > new Date().toISOString()) {
          setScope(s);
          return;
        }
      }
      api('/scope-snapshots', 'POST', {}).then((s) => {
        if (alive) setScope(s);
      });
    }
    return () => {
      alive = false;
    };
  }, [documentId]);
  useEffect(() => {
    if (!answer || !['PENDING', 'RUNNING'].includes(answer.state)) return;
    const t = setInterval(
      () => api('/answers/' + answer.id).then(setAnswer),
      1000,
    );
    return () => clearInterval(t);
  }, [answer?.id, answer?.state]);
  const send = () =>
    a
      .run(() =>
        api('/answers', 'POST', {
          question,
          scope_id: scope?.id,
          client_request_id: key(),
        }),
      )
      .then((r) => {
        if (r) setAnswer(r);
      });
  return (
    <>
      <Heading
        title="내 자료에 질문하기"
        description="저장한 근거를 읽고, 원문 위치와 함께 답변합니다."
      />
      <div className="chat-layout">
        <div className="panel chat-main">
          <div className="chat-stream">
            {answer ? (
              <>
                <div className="message user">{answer.question}</div>
                <div className="message answer">
                  {answer.evidence_status === 'insufficient' && (
                    <Notice>
                      근거가 부족해요. 저장된 자료만으로 답할 수 없습니다.
                    </Notice>
                  )}
                  <p className="preserve">
                    {answer.text || '근거를 읽고 있습니다…'}
                  </p>
                  <small>
                    {answer.state}
                    {answer.error_code ? ' · ' + answer.error_code : ''}
                  </small>
                </div>
                {answer.citations?.map((c: Row) => (
                  <button
                    className="citation"
                    key={c.id}
                    onClick={() => go(citationPath(c))}
                  >
                    [{c.id}] {c.title} · {locator(c.locator)}
                  </button>
                ))}
                {['PENDING', 'RUNNING'].includes(answer.state) && (
                  <Button
                    onClick={() =>
                      a
                        .run(() =>
                          api('/answers/' + answer.id + '/cancel', 'POST', {}),
                        )
                        .then((r) => {
                          if (r) setAnswer(r);
                        })
                    }
                  >
                    답변 중단
                  </Button>
                )}
              </>
            ) : (
              <div className="chat-empty">
                <div className="big-icon">
                  <Search />
                </div>
                <h2>자료가 기억을 도와줄 거예요.</h2>
                <p>“저장한 브랜드 사례의 공통점을 알려줘”처럼 물어보세요.</p>
              </div>
            )}
          </div>
          {ai?.state !== 'READY' && (
            <Notice>
              ChatGPT 연결과 구독 비용 조건 확인이 필요합니다.{' '}
              <Button onClick={() => go('/ai')}>연결 상태 보기</Button>
            </Notice>
          )}
          <form
            className="chat-compose"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              aria-label="자료에 질문"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={4000}
              placeholder="내 자료에 물어보세요"
            />
            <div className="compose-footer">
              <small className="muted">
                근거가 부족하면 답변을 보류합니다.
              </small>
              <button
                className="btn primary"
                disabled={
                  a.busy ||
                  !question.trim() ||
                  !scope?.eligible_count ||
                  ai?.state !== 'READY'
                }
              >
                질문하기
              </button>
            </div>
          </form>
          {a.error && <Notice error>{a.error}</Notice>}
        </div>
        <aside className="panel stack">
          <h3>질문 범위</h3>
          <p>
            {scope?.total || 0}개 자료 · 외부 AI 사용 가능{' '}
            {scope?.eligible_count || 0}개
          </p>
          <p className="muted micro">
            질문을 보낼 때 삭제 여부·원문 버전·사용 허용을 다시 확인합니다.
            선택한 자료가 많으면 질문과 관련된 문단을 우선 사용합니다.
          </p>
          {scope?.excluded.map((x: Row) => (
            <span className="tag" key={x.id}>
              제외 · {x.reason}
            </span>
          ))}
          <Button onClick={() => go('/find')}>다른 자료 선택</Button>
        </aside>
      </div>
    </>
  );
}
