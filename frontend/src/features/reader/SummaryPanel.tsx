import { api, key, Row, locator } from '../../api';
import { Button, Notice, useAction, useData } from '../../ui';

export default function SummaryPanel({
  document: d,
  oldRevision,
}: {
  document: Row;
  oldRevision: boolean;
}) {
  const { data: ai, error: aiError } = useData('/ai/status');
  const action = useAction();
  const report = d.analysis;
  const state = report?.state;
  const busy =
    state === 'RUNNING' || state === 'PENDING' || d.ai_state === 'RUNNING';
  const resumable = report && !['READY', 'RUNNING', 'PENDING'].includes(state);
  const labels: Record<string, string> = {
    PENDING: '분석 대기',
    RUNNING: report?.stage === 'merge' ? '전체 요약 통합 중' : '구간 분석 중',
    READY: '통합 요약 완료',
    WAITING_LIMIT: '사용 한도 대기',
    COST_POLICY_UNVERIFIED: 'AI 사용 차단',
    WAITING_AUTH: 'ChatGPT 연결 필요',
    FAILED: '분석 오류',
    UNKNOWN: '분석 결과 확인 필요',
  };
  return (
    <section className="reader-summary" aria-label="문서 요약과 전체 분석">
      <h3>{d.summary_kind === 'chatgpt' ? 'ChatGPT 요약' : '본문 발췌'}</h3>
      <p>{d.summary || '본문이 준비되면 발췌를 보여드립니다.'}</p>
      {oldRevision && (
        <p className="field-help">이 요약은 현재 원문 기준입니다.</p>
      )}
      {report ? (
        <div className="summary-progress" role="status" aria-live="polite">
          <strong>{labels[state] || '분석 상태 확인 필요'}</strong>
          {report.total_parts > 0 && (
            <>
              <span>
                {report.completed_parts} / {report.total_parts} 구간 분석
              </span>
              <progress
                aria-label="본문 구간 분석 진행"
                max={report.total_parts}
                value={report.completed_parts}
              />
            </>
          )}
          <small>분석 범위: 추출된 본문 전체</small>
          {report.extraction_state !== 'READY' && (
            <p>
              일부 내용을 추출하지 못했습니다. 요약은 추출된 본문만 포함합니다.
            </p>
          )}
        </div>
      ) : (
        d.summary_kind === 'chatgpt' && (
          <p className="field-help">
            이전 방식의 요약입니다. 문서 전체 분석 여부는 확인되지 않았습니다.
          </p>
        )
      )}
      {!!report?.sections?.length && (
        <details className="summary-sections">
          <summary>구간별 요약 보기</summary>
          <ol>
            {report.sections.map((section: Row) => (
              <li key={section.part}>
                <strong>구간 {section.part}</strong>
                {!!section.locators?.length && (
                  <small>
                    {locator(section.locators[0])}
                    {section.locators.length > 1
                      ? ' ~ ' +
                        locator(section.locators[section.locators.length - 1])
                      : ''}
                  </small>
                )}
                <p>{section.summary}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="field-help">
        그림·도표의 의미까지 해석했다는 뜻은 아닙니다. 추출 누락 안내와 원문도
        함께 확인하세요.
      </p>
      <Button
        disabled={
          action.busy ||
          busy ||
          ai?.state !== 'READY' ||
          !d.ai_allowed ||
          !d.blocks?.length
        }
        onClick={() =>
          action.run(
            () =>
              api('/documents/' + d.id + '/analyze', 'POST', {
                expected_version: d.version,
                idempotency_key: key(),
              }),
            '전체 본문 분석을 요청했습니다.',
          )
        }
      >
        {action.busy
          ? '분석 요청 중…'
          : resumable
            ? '분석 이어서'
            : '추출 본문 전체 분석'}
      </Button>
      {aiError ? (
        <p className="field-help">AI 연결 상태를 확인하지 못했습니다.</p>
      ) : !ai ? (
        <p className="field-help">AI 연결 상태 확인 중…</p>
      ) : ai.state !== 'READY' ? (
        <p className="field-help">AI 사용을 허용한 뒤 분석할 수 있습니다.</p>
      ) : !d.ai_allowed ? (
        <p className="field-help">이 자료의 외부 AI 사용이 꺼져 있습니다.</p>
      ) : null}
      {action.error && <Notice error>{action.error}</Notice>}
    </section>
  );
}
