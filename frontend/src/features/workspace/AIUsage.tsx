import { go, type Row } from '../../api';
import { Notice } from '../../ui';
const labels: Record<string, string> = {
  READY: '연결·비용 조건 확인됨',
  WAITING_AUTH: 'ChatGPT 연결 필요',
  COST_POLICY_UNVERIFIED: '구독 비용 조건 확인 필요',
  MODEL_REQUIRED: '모델 선택 필요',
};
export function requestUsage(data: Row | null) {
  const used = data?.daily_requests_used;
  const limit = data?.options?.daily_request_limit;
  if (!Number.isSafeInteger(used) || used < 0) return null;
  if (limit === null)
    return { used: Number(used), limit: null, fraction: null };
  if (!Number.isSafeInteger(limit) || limit <= 0) return null;
  return {
    used: Number(used),
    limit: Number(limit),
    fraction: Math.min(used / limit, 1),
  };
}

export default function AIUsage({
  data,
  error,
  onRetry,
  onNavigate,
}: {
  data: Row | null;
  error: string;
  onRetry: () => void;
  onNavigate: () => void;
}) {
  const usage = requestUsage(data);
  return (
    <section className="ai-usage-content stack" aria-label="AI 사용 상태">
      <div className="ai-usage-heading">
        <h2>AI 사용량</h2>
        <span className="tag">ChatGPT 구독</span>
      </div>
      {error ? (
        <>
          <Notice error>{error}</Notice>
          <button className="btn" onClick={onRetry}>
            사용량 다시 확인
          </button>
        </>
      ) : !data ? (
        <p role="status">사용 상태를 확인하고 있어요.</p>
      ) : (
        <>
          <p className="ai-usage-state">
            {labels[data.state] || '상태 확인 필요'}
          </p>
          {usage ? (
            <div className="ai-request-usage">
              <div>
                <span>오늘 앱 AI 요청</span>
                <strong>
                  {usage.limit === null
                    ? `${usage.used}회`
                    : `${usage.used} / ${usage.limit}회`}
                </strong>
              </div>
              {usage.limit !== null && (
                <meter
                  aria-label="오늘 앱 AI 요청"
                  min={0}
                  max={usage.limit}
                  value={Math.min(usage.used, usage.limit)}
                  aria-valuetext={`${usage.used} / ${usage.limit}회`}
                />
              )}
              {usage.limit === null && <p>앱 자체 횟수 제한 없음</p>}
              {usage.limit !== null && usage.used >= usage.limit && (
                <p>오늘 앱 요청 제한에 도달했습니다.</p>
              )}
              <p className="muted">
                이 앱의 요청 횟수입니다. ChatGPT 구독 토큰 사용률과 다릅니다.
                한국 시간 오전 9시에 초기화됩니다.
              </p>
            </div>
          ) : (
            <p>앱 요청 수를 확인할 수 없습니다.</p>
          )}
          <dl>
            <dt>선택 모델</dt>
            <dd>{data.model || '선택 전'}</dd>
            <dt>진행 중인 요청</dt>
            <dd>
              {Number.isSafeInteger(data.active_requests) &&
              data.active_requests >= 0
                ? data.active_requests + '개'
                : '확인되지 않음'}
            </dd>
          </dl>
        </>
      )}
      <p className="muted">
        ChatGPT 전체 잔여 토큰·사용률은 제공되지 않습니다.
      </p>
      <a
        className="btn"
        href="https://chatgpt.com/settings/usage"
        target="_blank"
        rel="noopener noreferrer"
      >
        ChatGPT 사용량·한도 확인 ↗
      </a>
      <button
        className="btn"
        onClick={() => {
          onNavigate();
          go('/ai');
        }}
      >
        연결 설정
      </button>
    </section>
  );
}
