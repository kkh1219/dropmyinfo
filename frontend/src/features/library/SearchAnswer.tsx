import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { api, citationPath, go, key, locator, type Row } from '../../api';
import { Button, Notice, useData } from '../../ui';
import './search-answer.css';
type Entry = {
  requestId: string;
  started: boolean;
  busy: boolean;
  scope?: string;
  answer?: Row;
  error?: string;
  listeners: Set<() => void>;
  selection?: string;
};
const Memory = createContext<Map<string, Entry> | null>(null);
export function SearchAnswerMemory({
  children,
}: {
  children: React.ReactNode;
}) {
  const cache = useRef(new Map<string, Entry>());
  return <Memory.Provider value={cache.current}>{children}</Memory.Provider>;
}
export function AnswerText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*\n]+\*\*)/g)
        .map((part, i) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={i}>{part.slice(2, -2)}</strong>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          ),
        )}
    </>
  );
}
export function SearchAnswer({ result }: { result: Row }) {
  const [, choose] = useState(0);
  const shared = useContext(Memory),
    local = useRef(new Map<string, Entry>()),
    cache = shared ?? local.current;
  const query = String(result.submitted_query ?? result.query ?? '').trim();
  const signature = JSON.stringify([
    query,
    result.evidence_signature ??
      result.items.map((d: Row) => [d.id, d.revision_id, d.ai_allowed]),
  ]);
  let entry = cache.get(signature);
  if (!entry) {
    entry = {
      requestId: key(),
      started: false,
      busy: false,
      listeners: new Set(),
    };
    cache.set(signature, entry);
  }
  const meanings: Row[] = result.interpretations ?? [];
  const selected = meanings.find((m) => m.id === entry.selection);
  if (meanings.length > 1 && !selected)
    return (
      <section className="search-answer panel" aria-label="검색 문맥 선택">
        <h3>어떤 문맥을 찾고 있나요?</h3>
        <p className="muted">
          저장된 자료에서 서로 다른 쓰임을 찾았어요. 답변할 문맥을 골라주세요.
        </p>
        <div className="search-meanings">
          {meanings.map((m) => (
            <button
              className="search-meaning"
              key={m.id}
              onClick={() => {
                entry.selection = m.id;
                choose((n) => n + 1);
              }}
            >
              <strong>{m.label}</strong>
              <span>
                {m.document_ids.length}개 자료 · 외부 AI 허용{' '}
                {m.eligible_count ?? 0}개
              </span>
              <small>{m.snippet}</small>
            </button>
          ))}
        </div>
        <p className="muted micro">
          선택하기 전에는 AI에 보내지 않습니다. 아래 발췌와 원문은 바로 확인할
          수 있어요.
        </p>
      </section>
    );
  const answerKey = signature + ':' + (selected?.id ?? '');
  let answerEntry = selected ? cache.get(answerKey) : entry;
  if (!answerEntry) {
    answerEntry = {
      requestId: key(),
      started: false,
      busy: false,
      listeners: new Set(),
    };
    cache.set(answerKey, answerEntry);
  }
  const scoped = selected
    ? {
        ...result,
        interpretation_id: selected.id,
        interpretation_label: selected.label,
        selected_eligible_count: selected.eligible_count,
        items: result.items.filter((d: Row) =>
          selected.document_ids.includes(d.id),
        ),
      }
    : result;
  return (
    <>
      {selected && (
        <div className="search-selected">
          <span>
            선택한 문맥 · <strong>{selected.label}</strong>
          </span>
          <Button
            onClick={() => {
              entry.selection = undefined;
              choose((n) => n + 1);
            }}
          >
            문맥 다시 선택
          </Button>
        </div>
      )}
      <AnswerPanel
        key={answerKey}
        result={scoped}
        question={query}
        entry={answerEntry}
      />
    </>
  );
}
function AnswerPanel({
  result,
  question,
  entry,
}: {
  result: Row;
  question: string;
  entry: Entry;
}) {
  const { data: ai, error: statusError } = useData('/ai/status');
  const [, refresh] = useState(0);
  const allowed =
    result.selected_eligible_count != null
      ? result.selected_eligible_count > 0
      : result.items.some((d: Row) => d.ai_allowed);
  const emit = () => entry.listeners.forEach((fn) => fn());
  const start = async () => {
    if (entry.busy || !allowed || ai?.state !== 'READY' || !result.search_token)
      return;
    entry.started = true;
    entry.busy = true;
    entry.error = '';
    emit();
    try {
      if (entry.answer?.id) {
        entry.answer = await api('/answers/' + entry.answer.id);
      } else {
        if (!entry.scope) {
          const scope = await api('/scope-snapshots', 'POST', {
            search_token: result.search_token,
            ...(result.interpretation_id
              ? { interpretation_id: result.interpretation_id }
              : {}),
          });
          if (!scope.eligible_count)
            throw Error('답변할 수 있는 근거가 없습니다.');
          entry.scope = scope.id;
        }
        entry.answer = await api('/answers', 'POST', {
          question,
          scope_id: entry.scope,
          client_request_id: entry.requestId,
        });
      }
    } catch (error) {
      entry.error = (error as Error).message;
    } finally {
      entry.busy = false;
      emit();
    }
  };
  useEffect(() => {
    const listener = () => refresh((n) => n + 1);
    entry.listeners.add(listener);
    return () => {
      entry.listeners.delete(listener);
    };
  }, [entry]);
  useEffect(() => {
    if (
      result.question_intent &&
      !entry.started &&
      ai?.state === 'READY' &&
      allowed
    )
      void start();
  }, [ai?.state, allowed, entry, result.question_intent]);
  const answer = entry.answer;
  useEffect(() => {
    if (
      !answer?.id ||
      !['PENDING', 'RUNNING'].includes(answer.state) ||
      entry.error
    )
      return;
    let alive = true,
      timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const value = await api('/answers/' + answer.id);
        if (alive) {
          entry.answer = value;
          emit();
          if (['PENDING', 'RUNNING'].includes(value.state))
            timer = setTimeout(poll, 1000);
        }
      } catch (error) {
        if (alive) {
          entry.error = (error as Error).message;
          emit();
        }
      }
    };
    timer = setTimeout(poll, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [answer?.id, answer?.state, entry.error]);
  if (!result.total || !question) return null;
  const running = entry.busy || ['PENDING', 'RUNNING'].includes(answer?.state);
  const terminal =
    answer && !['PENDING', 'RUNNING', 'READY'].includes(answer.state);
  const retry = () => {
    if (terminal) {
      entry.answer = undefined;
      entry.scope = undefined;
      entry.requestId = key();
    }
    void start();
  };
  return (
    <section className="search-answer panel" aria-label="내 자료 답변">
      <h3>내 자료 답변</h3>
      <p className="muted micro">
        저장한 근거로 답하고, 출처에서 직접 확인할 수 있어요.
      </p>
      {!allowed ? (
        <Notice>
          외부 AI 사용을 허용한 자료가 없습니다. 아래 원문 발췌는 확인할 수
          있어요.
        </Notice>
      ) : ai?.state !== 'READY' ? (
        <Notice>
          {statusError ||
            '답변은 ChatGPT 연결과 구독 비용 조건 확인 후 사용할 수 있습니다.'}{' '}
          <Button onClick={() => go('/ai')}>연결 상태 보기</Button>
        </Notice>
      ) : (
        <>
          {entry.error && <Notice error>{entry.error}</Notice>}
          {answer?.evidence_status === 'insufficient' && (
            <Notice>근거가 부족해요. {answer.text}</Notice>
          )}
          {answer?.text && answer.evidence_status !== 'insufficient' && (
            <p className="preserve search-answer-text">
              <AnswerText text={answer.text} />
            </p>
          )}
          {running && !entry.error && (
            <p role="status">관련 문단을 읽고 답변을 만들고 있습니다…</p>
          )}
          {terminal && (
            <Notice>
              답변을 완료하지 못했습니다. {answer.error_code || answer.state}
            </Notice>
          )}
          {answer?.state === 'READY' && !answer.text && (
            <Notice>자료에서 답을 찾지 못했습니다.</Notice>
          )}
          {answer?.citations?.map((c: Row) => (
            <button
              className="citation"
              key={c.id}
              onClick={() => go(citationPath(c))}
            >
              [{c.id}] {c.title} · {locator(c.locator ?? {})} 원문
            </button>
          ))}
          {(!entry.started || entry.error || terminal) && (
            <Button
              disabled={entry.busy}
              onClick={entry.started ? retry : start}
            >
              {entry.started ? '답변 다시 요청' : '이 자료로 답변 만들기'}
            </Button>
          )}
          {running && answer?.id && (
            <Button
              onClick={() => {
                api('/answers/' + answer.id + '/cancel', 'POST', {})
                  .then((value) => {
                    entry.answer = value;
                    emit();
                  })
                  .catch((error) => {
                    entry.error = error.message;
                    emit();
                  });
              }}
            >
              답변 중단
            </Button>
          )}
        </>
      )}
    </section>
  );
}
