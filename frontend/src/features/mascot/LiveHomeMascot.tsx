import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FeedbackState } from './home-feedback';
import type { createHomeViewer } from './home-viewer';
import type { CaptureSignal } from './capture-motion';
import { useMotionEnabled } from './motion-settings';

export default function LiveHomeMascot({
  url,
  feedback,
  scenario = 'normal',
  production = false,
}: {
  url: string;
  feedback: FeedbackState;
  scenario?: string;
  production?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const mountedAt = useRef(Date.now());
  const acceptedCapture = useRef<string | undefined>(undefined);
  const viewer = useRef<ReturnType<typeof createHomeViewer>>(undefined);
  const latest = useRef(feedback);
  latest.current = feedback;
  const [state, setState] = useState('loading'),
    [attempt, retry] = useState(0),
    [reviewPaused, setPaused] = useState(false);
  const motionEnabled = useMotionEnabled();
  const paused = production ? !motionEnabled : reviewPaused;
  const pauseRef = useRef(paused);
  pauseRef.current = paused;
  const deliverCapture = (signal?: CaptureSignal) => {
    if (
      signal &&
      viewer.current &&
      (signal.startedAt >= mountedAt.current ||
        signal.state === 'saving' ||
        signal.id === acceptedCapture.current)
    ) {
      acceptedCapture.current = signal.id;
      viewer.current.setCapture(signal);
    }
  };
  useEffect(() => {
    let canceled = false;
    setState(scenario === 'normal' ? 'loading' : scenario);
    if (scenario !== 'normal') return;
    void import('./home-viewer')
      .then(({ createHomeViewer }) => {
        if (canceled || !host.current) return;
        try {
          viewer.current = createHomeViewer(
            host.current,
            url,
            () => {
              if (canceled) return;
              setState('ready');
              viewer.current?.setPaused(pauseRef.current);
              deliverCapture(latest.current.capture);
              viewer.current?.setMood(
                latest.current.mood,
                latest.current.source,
                false,
              );
            },
            () => {
              if (!canceled) setState('error');
            },
            overlay.current ?? undefined,
          );
        } catch {
          if (!canceled) setState('error');
        }
      })
      .catch(() => {
        if (!canceled) setState('error');
      });
    return () => {
      canceled = true;
      viewer.current?.dispose();
      viewer.current = undefined;
    };
  }, [url, attempt, scenario]);
  useEffect(() => {
    deliverCapture(feedback.capture);
    viewer.current?.setMood(feedback.mood, feedback.source);
  }, [feedback.revision]);
  useEffect(() => {
    viewer.current?.setPaused(paused);
  }, [paused]);
  const messages = {
    idle: '자료를 기다리고 있어요.',
    saving: '원본 저장 응답을 기다리고 있어요.',
    saved:
      feedback.source === 'save'
        ? '원본 저장 응답을 확인했어요.'
        : '처리 완료 알림을 받았어요.',
    processing: '처리 중이에요.',
    waiting: '처리가 대기 중이에요. 연결·비용 조건·한도를 확인해 주세요.',
    error:
      '일부 저장·처리에 실패했거나 완료 여부를 확인하지 못했어요. 알림과 처리 현황을 확인해 주세요.',
  };
  return (
    <>
      {createPortal(
        <div
          ref={overlay}
          className="mascot-tongue-overlay"
          aria-hidden="true"
          data-capture-phase="idle"
        />,
        document.body,
      )}
      <div
        className="mascot-placement mascot-live"
        data-mascot-state={state}
        data-mood={feedback.mood}
      >
        <div ref={host} className="mascot-live-host" />
        {state !== 'ready' && (
          <div className="mascot-placement-status" role="status">
            {state === 'loading'
              ? '캐릭터를 준비하고 있어요.'
              : state === 'empty'
                ? '표시할 캐릭터가 없습니다.'
                : '캐릭터를 표시하지 못했어요. 입력·검색은 계속 사용할 수 있어요.'}
            {state === 'error' && scenario === 'normal' && (
              <button onClick={() => retry((n) => n + 1)}>다시 불러오기</button>
            )}
          </div>
        )}
      </div>
      <aside
        className={production ? 'mascot-home-controls' : 'mascot-review-note'}
        aria-label={production ? '캐릭터 동작' : '캐릭터 검토 안내'}
      >
        {!production && (
          <>
            <span>홈 캐릭터 연결 · 검토본</span>
            <small>
              저장·처리 응답은 검증용입니다. 실제 저장·AI 호출은 없습니다.
            </small>
          </>
        )}
        <span
          className={production ? 'home-sr-only' : undefined}
          role="status"
          aria-live="polite"
          data-feedback-status
        >
          {messages[feedback.mood]}
        </span>
        {!production && (
          <button aria-pressed={paused} onClick={() => setPaused(!paused)}>
            {paused ? '캐릭터 동작 켜기' : '캐릭터 동작 멈추기'}
          </button>
        )}
        {!production && (
          <a
            href="/review/mascot-model.html?asset=gecko"
            target="_blank"
            rel="noopener noreferrer"
          >
            전체 동작 확인 ↗
          </a>
        )}
      </aside>
    </>
  );
}
