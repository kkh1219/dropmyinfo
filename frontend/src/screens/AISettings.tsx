import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, Row, key } from '../api';
import { Ctx, useData, Notice, Heading, Button, useAction } from '../ui';
import { useContext } from 'react';
export default function AISettings() {
  const { data: s } = useData('/ai/status');
  const { data: options, error: optionsError } = useData('/ai/options');
  const { changed } = useContext(Ctx);
  const [models, setModels] = useState<Row[]>([]);
  const a = useAction();
  const update = (patch: Row) =>
    a.run(
      () =>
        api('/ai/options', 'PATCH', {
          expected_version: options?.version,
          ...patch,
        }),
      'AI 사용 설정을 저장했습니다.',
    );
  return (
    <>
      <Heading
        title="ChatGPT 연결"
        description="나의 Plus 구독을 연결하여 자료 요약과 근거 기반 질문에 사용합니다."
      />
      <div className="settings-grid">
        <section className="panel stack">
          <div className="big-icon">
            <ShieldCheck />
          </div>
          <h2>{s?.connected ? '계정 연결됨' : '구독 연결 대기'}</h2>
          <p>{s?.email || '맥북에서 연결을 시작하세요.'}</p>
          <span className="tag">{s?.state || '확인 중'}</span>
          <Notice>
            API 키와 유료 대체 경로는 사용하지 않습니다. 구독 포함 사용량만
            사용하는 조건이 확인되기 전에는 AI 요청을 보내지 않습니다.
          </Notice>
          <Button
            primary
            disabled={a.busy}
            onClick={() =>
              a
                .run(() => api('/ai/connect', 'POST', {}))
                .then((r) => {
                  if (r) window.open(r.url, '_blank', 'noopener,noreferrer');
                })
            }
          >
            맥북에서 ChatGPT 연결
          </Button>
          <p className="micro muted">
            이 버튼은 서버가 실행 중인 맥북에서 사용하세요. 새 창이 차단되면
            브라우저의 팝업 설정을 확인하세요.
          </p>
          {s?.connected && (
            <Button
              disabled={a.busy}
              onClick={() => {
                if (confirm('ChatGPT 연결을 해제할까요?'))
                  a.run(
                    () => api('/ai/disconnect', 'POST', {}),
                    '로컬 연결을 해제했습니다.',
                  );
              }}
            >
              연결 해제
            </Button>
          )}
          {a.error && <Notice error>{a.error}</Notice>}
        </section>
        <section className="panel stack">
          <h3>운영 조건</h3>
          <div className="setting-row">
            <span>비용 정책</span>
            <span>{s?.cost_policy}</span>
          </div>
          <div className="setting-row">
            <span>선택 모델</span>
            <span>{s?.model || '미선택'}</span>
          </div>
          <p className="micro muted">
            {s?.cost_policy === 'VERIFIED_PLAN_ONLY'
              ? '구독 비용 조건 확인됨 · 모델과 권한 상태에 따라 실행됩니다.'
              : '비용 미확인 · AI 실행 차단 중'}
          </p>
          <section className="ai-options stack" aria-label="AI 사용 설정">
            <h3>자료 정리용 사용 설정</h3>
            <p className="micro muted">
              권장 설정은 GPT-6-Luna · Low · 생성 상한 2048입니다.
            </p>
            {optionsError ? (
              <>
                <Notice error>{optionsError}</Notice>
                <Button onClick={changed}>AI 설정 다시 불러오기</Button>
              </>
            ) : !options ? (
              <p role="status">AI 설정을 불러오고 있습니다.</p>
            ) : (
              <>
                <label className="form-field">
                  추론 강도
                  <select
                    aria-label="추론 강도"
                    disabled={a.busy}
                    value={options.reasoning_effort}
                    onChange={(e) =>
                      update({ reasoning_effort: e.target.value })
                    }
                  >
                    <option value="low">Low · 정해진 정보 추출·분류</option>
                    <option value="medium">Medium · 복합 문서 확인</option>
                    <option value="high">High · 깊은 분석</option>
                  </select>
                </label>
                <label className="form-field">
                  요청당 최대 생성 토큰
                  <select
                    aria-label="요청당 최대 생성 토큰"
                    disabled={a.busy}
                    value={options.max_output_tokens}
                    onChange={(e) =>
                      update({ max_output_tokens: Number(e.target.value) })
                    }
                  >
                    {[2048, 4096, 8192].map((n) => (
                      <option key={n} value={n}>
                        {n.toLocaleString()} 토큰
                      </option>
                    ))}
                  </select>
                </label>
                <p className="micro muted">
                  생성 상한에는 추론 토큰도 포함됩니다. 문서 입력 토큰은 별도로
                  사용되며, 응답이 잘리면 완료로 표시하지 않습니다.
                </p>
                <label className="form-field">
                  하루 AI 요청 제한
                  <select
                    aria-label="하루 AI 요청 제한"
                    disabled={a.busy}
                    value={options.daily_request_limit ?? 'unlimited'}
                    onChange={(e) =>
                      update({
                        daily_request_limit:
                          e.target.value === 'unlimited'
                            ? null
                            : Number(e.target.value),
                      })
                    }
                  >
                    <option value="unlimited">앱 자체 횟수 제한 없음</option>
                    {Array.from({ length: 50 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}회
                      </option>
                    ))}
                  </select>
                </label>
                <p className="micro muted">
                  횟수 제한을 해제해도 ChatGPT에 설정한 앱의 주간 한도와 계정의
                  남은 사용량을 따릅니다. 크레딧 사용·자동 충전은 꺼 두세요.
                  오늘 요청 수는 기록용이며 한국 시간 오전 9시에 초기화됩니다.
                </p>
                <span className="tag">자동 모델 전환 없음</span>
                <p className="micro muted">
                  이 설정을 저장해도 구독 비용 조건 확인을 대신하지 않습니다.
                </p>
              </>
            )}
          </section>
          <a
            href="https://chatgpt.com/settings/usage"
            target="_blank"
            rel="noreferrer"
            className="btn"
          >
            ChatGPT 사용량·한도 확인 ↗
          </a>
          <p className="muted micro">
            Plus 사용량 한도와 모델 제공 여부는 계정 상태에 따라 달라집니다.
            추가 크레딧 및 자동 결제를 끈 상태를 확인한 뒤 맥북에서 비용 조건을
            등록하세요. 명령은 README에 있습니다.
          </p>
          <Button
            disabled={!s?.connected || a.busy}
            onClick={() =>
              a
                .run(() => api('/ai/models'), undefined, false)
                .then((r) => {
                  if (r) setModels(r.items);
                })
            }
          >
            사용 가능한 모델 확인
          </Button>
          <div
            className="ai-model-list stack"
            aria-label="사용 가능한 모델 목록"
          >
            {models.map((m) => (
              <button
                className="btn"
                key={m.slug}
                aria-pressed={s?.model === m.slug}
                disabled={a.busy}
                onClick={() =>
                  a.run(
                    () => api('/ai/model', 'POST', { slug: m.slug }),
                    '모델을 선택했습니다.',
                  )
                }
              >
                <span className="ai-model-name">
                  {m.display_name || m.slug}
                </span>
                {s?.model === m.slug && <span> ✓</span>}
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
