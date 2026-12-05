import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export default function NotificationToast({
  notice,
  onClose,
}: {
  notice: { id: number; message: string };
  onClose: () => void;
}) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(onClose, 4000);
    return () => window.clearTimeout(timer);
  }, [notice.id, paused, onClose]);
  return (
    <div
      className="workspace-notification"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setPaused(true);
      }}
      onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setPaused(false);
      }}
    >
      <span>{notice.message}</span>
      <button
        type="button"
        className="canvas-icon"
        aria-label="알림 닫기"
        onClick={onClose}
      >
        <X size={17} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Uses only persisted job transitions. Missing/unknown metadata never means success. */
export function aiProcessingNotice(event: {
  kind?: string;
  data?: Record<string, unknown>;
}): string | undefined {
  if (event.kind !== 'job.changed' || !event.data) return;
  const names: Record<string, string> = {
    SUMMARY: 'AI 요약·분류',
    ANSWER: 'AI 답변',
    EDIT: 'AI 메모 편집',
  };
  const stage = event.data.stage;
  if (typeof stage !== 'string' || !Object.hasOwn(names, stage)) return;
  const name = names[stage];
  switch (event.data.state) {
    case 'RUNNING':
      return stage === 'SUMMARY'
        ? name + '를 시작했습니다.'
        : stage === 'ANSWER'
          ? 'AI 답변 생성을 시작했습니다.'
          : name + '을 시작했습니다.';
    case 'READY':
      return stage === 'SUMMARY'
        ? name + '가 완료되었습니다.'
        : stage === 'ANSWER'
          ? 'AI 답변 생성이 완료되었습니다.'
          : name + '이 완료되었습니다.';
    case 'WAITING_AUTH':
      return name + ' 대기 · ChatGPT 연결이 필요합니다.';
    case 'COST_POLICY_UNVERIFIED':
      return name + ' 대기 · 구독 비용 조건 확인이 필요합니다.';
    case 'WAITING_LIMIT':
      return name + ' 대기 · 사용 한도를 확인하세요.';
    case 'FAILED':
      return name + '에 실패했습니다. 처리 현황에서 확인하세요.';
    case 'UNKNOWN':
      return name + ' 완료 여부를 확인하지 못했습니다. 처리 현황을 확인하세요.';
  }
}
