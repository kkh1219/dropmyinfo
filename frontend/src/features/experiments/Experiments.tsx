import { useEffect, useState, useRef, useContext } from 'react';
import { FlaskConical, History, FileText } from 'lucide-react';
import { api, go, type Row } from '../../api';
import { Button, Heading, Notice, Empty, Ctx } from '../../ui';
import { featureIdeas } from './ideas';

export default function Experiments() {
  const [catalog, setCatalog] = useState<Row | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [days, setDays] = useState(7),
    [result, setResult] = useState<Row | null>(null);
  const generation = useRef(0);
  const latestVersion = useRef(0);
  const { tick } = useContext(Ctx);
  const acceptCatalog = (next: Row) => {
    if (next.version < latestVersion.current) return;
    latestVersion.current = next.version;
    setCatalog(next);
    if (!next.flags.rediscovery) {
      generation.current++;
      setResult(null);
    }
  };
  useEffect(() => {
    const c = new AbortController();
    api('/experiments', 'GET', undefined, c.signal)
      .then(acceptCatalog)
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    return () => c.abort();
  }, [tick]);
  const toggle = async (enabled: boolean) => {
    generation.current++;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      acceptCatalog(
        await api('/experiments/settings', 'PATCH', {
          expected_version: catalog?.version,
          flags: { rediscovery: enabled },
        }),
      );
    } catch (e) {
      setError((e as Error).message);
      api('/experiments')
        .then(acceptCatalog)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  };
  const discover = async () => {
    const version = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const data = await api('/experiments/rediscovery?min_age_days=' + days);
      if (generation.current === version) setResult(data);
    } catch (e) {
      if (generation.current === version) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const enabled = !!catalog?.flags.rediscovery;
  return (
    <div className="experiment-page">
      <Heading
        title="나만의 기능 실험실"
        description="아이디어를 작은 기능으로 써보고, 나에게 맞는 것만 남기세요."
      />
      <Notice>
        <FlaskConical size={18} />
        <span>
          새 기능은 기본 꺼짐으로 시작합니다. 기능을 꺼도 저장한 원본과 메모는
          보존됩니다. 아래 아이디어 카드는 아직 구현된 기능이 아닙니다.
        </span>
      </Notice>
      <section className="panel experiment-live">
        <div className="experiment-heading">
          <div>
            <span className="tag green">
              실제로 동작하는 확장 예시 · 외부 AI 사용 없음
            </span>
            <h2>
              <History size={23} /> 묻혀 있던 자료 다시 꺼내기
            </h2>
            <p className="muted">
              오래전에 저장해둔 자료를 다시 만나보세요. 저장 날짜가 오래된
              순서로 고릅니다.
            </p>
          </div>
          <label className="experiment-switch">
            <input
              aria-label="자료 다시 꺼내기 활성화"
              type="checkbox"
              disabled={busy || !catalog}
              checked={enabled}
              onChange={(e) => toggle(e.target.checked)}
            />
            <span>{enabled ? '사용 중' : '꺼짐'}</span>
          </label>
        </div>
        {enabled ? (
          <>
            <div className="filters">
              <label className="row">
                저장한 지
                <select
                  className="field fit"
                  aria-label="다시 꺼낼 자료의 기간"
                  disabled={busy}
                  value={days}
                  onChange={(e) => {
                    generation.current++;
                    setDays(Number(e.target.value));
                    setResult(null);
                  }}
                >
                  {[
                    [0, '전체 기간'],
                    [7, '7일 이상'],
                    [30, '30일 이상'],
                    [90, '90일 이상'],
                    [365, '1년 이상'],
                  ].map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <Button primary disabled={busy} onClick={discover}>
                {busy ? '확인 중…' : '자료 다시 꺼내기'}
              </Button>
            </div>
            {result && (
              <>
                <p className="micro muted">{result.note}</p>
                {result.items.length ? (
                  <div className="experiment-results">
                    {result.items.map((d: Row) => (
                      <article className="snapshot stack" key={d.id}>
                        <FileText size={22} color="var(--accent)" />
                        <h3>{d.title}</h3>
                        <span className="micro muted">
                          {d.file_type} · {d.created_at.slice(0, 10)}
                        </span>
                        <p>{d.reason}</p>
                        {d.summary && (
                          <p className="micro muted">{d.summary}</p>
                        )}
                        <Button onClick={() => go('/reader/' + d.id)}>
                          원문 읽기
                        </Button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty>
                    이 기간에 해당하는 자료가 없습니다. 전체 기간을 선택하거나
                    자료를 더 모아보세요.
                  </Empty>
                )}
              </>
            )}
          </>
        ) : (
          <p className="experiment-off">
            켜면 실제 자료함의 자료로 체험할 수 있습니다. 예시 자료를 자동으로
            넣지 않습니다.
          </p>
        )}
        {error && <Notice error>{error}</Notice>}
      </section>
      <section className="experiment-road">
        <h2>실험에서 최종본까지</h2>
        <ol>
          {[
            '불편한 순간과 성공 기준 정하기',
            '가짜 데이터 시안으로 배치 확인',
            '테스트부터 작성하고 기능을 작게 구현',
            '실험 스위치를 켜고 실제 자료로 사용',
            '자주 쓰는 기능을 골라 화면·속도 다듬기',
            '백업·회귀 테스트·복원 확인 후 기본 기능으로 승격',
          ].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>
      <section>
        <div className="recent-heading">
          <h2>다음에 시도할 나만의 기능</h2>
          <p className="muted">
            검토용 후보입니다. 필요와 성공 기준을 정한 뒤 하나씩 구현합니다.
          </p>
        </div>
        <div className="experiment-ideas">
          {featureIdeas.map((idea) => (
            <article className="panel stack" key={idea.id}>
              <span className="tag">아이디어 · 미구현</span>
              <h3>{idea.title}</h3>
              <p>{idea.detail}</p>
              <p className="micro muted">먼저 정할 것: {idea.question}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
