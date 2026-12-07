import { useEffect, useRef, useState } from 'react';
import { Diamond, X } from 'lucide-react';
import { useData } from '../../ui';
import AIUsage, { requestUsage } from './AIUsage';

export default function AIUsageMenu() {
  const [open, setOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const { data, error } = useData('/ai/status', [retry]);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const usage = error ? null : requestUsage(data);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const description = error
    ? '조회 실패'
    : !data
      ? '확인 중'
      : usage
        ? usage.limit === null
          ? `오늘 앱 요청 ${usage.used}회 · 횟수 제한 없음`
          : `오늘 앱 요청 ${usage.used}/${usage.limit}회`
        : '앱 요청 수 미확인';
  return (
    <div
      className="ai-usage-anchor"
      ref={anchor}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          close();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className="canvas-icon ai-usage-trigger"
        aria-label={`AI 사용량: ${description} · 구독 잔여량 미제공`}
        title={`AI 사용량 · ${description}`}
        aria-expanded={open}
        aria-controls="ai-usage-popover"
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="ai-usage-ring" viewBox="0 0 32 32" aria-hidden="true">
          <circle className="ai-usage-track" cx="16" cy="16" r="12" />
          {usage?.fraction != null ? (
            <circle
              className="ai-usage-fill"
              cx="16"
              cy="16"
              r="12"
              pathLength="100"
              strokeDasharray={`${usage.fraction * 100} 100`}
              transform="rotate(-90 16 16)"
            />
          ) : (
            <circle
              className="ai-usage-unknown"
              cx="16"
              cy="16"
              r="12"
              strokeDasharray="8 5"
            />
          )}
        </svg>
        <Diamond className="ai-usage-core" size={11} aria-hidden="true" />
      </button>
      {open && (
        <div
          id="ai-usage-popover"
          className="ai-usage-popover"
          role="dialog"
          aria-label="AI 사용량"
          tabIndex={-1}
          ref={panel}
        >
          <button
            className="canvas-icon ai-usage-close"
            aria-label="AI 사용량 닫기"
            onClick={close}
          >
            <X size={18} />
          </button>
          <AIUsage
            data={data}
            error={error}
            onRetry={() => setRetry((value) => value + 1)}
            onNavigate={close}
          />
        </div>
      )}
    </div>
  );
}
