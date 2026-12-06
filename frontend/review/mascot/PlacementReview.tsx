import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import MascotPlacement from '../../src/features/mascot/MascotPlacement';
import poster from './mascot-left.png';
import './placement.css';
import LiveHomeMascot from '../../src/features/mascot/LiveHomeMascot';
import {
  initialFeedback,
  type FeedbackState,
} from '../../src/features/mascot/home-feedback';
import modelUrl from '../../../assets/mascot/export/gecko-22-web.glb?url';

/** Only the isolated /review entry can mount this overlay. */
export default function PlacementReview({
  live = false,
  feedback = initialFeedback,
}: {
  live?: boolean;
  feedback?: FeedbackState;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const find = () => {
      const next = document.querySelector<HTMLElement>('.capture-canvas');
      setHost((previous) => (previous === next ? previous : next));
    };
    const observer = new MutationObserver(find);
    observer.observe(document.getElementById('root')!, {
      childList: true,
      subtree: true,
    });
    find();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!host || !layer.current) return;
    const footer = host.querySelector<HTMLElement>('.canvas-search-bar');
    const update = () => {
      const searchHeight = footer?.getBoundingClientRect().height || 96;
      const room = Math.max(
        0,
        host.getBoundingClientRect().height - searchHeight - 24,
      );
      layer.current?.style.setProperty(
        '--mascot-search-height',
        searchHeight + 'px',
      );
      layer.current?.style.setProperty('--mascot-room', room + 'px');
      if (layer.current) layer.current.dataset.compact = String(room < 96);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, [host]);
  if (!host) return null;
  const state = new URLSearchParams(location.search).get('mascotState');
  const scenario = ['loading', 'error', 'empty'].includes(state || '')
    ? (state as 'loading' | 'error' | 'empty')
    : 'normal';
  return createPortal(
    <div className="mascot-review-layer" ref={layer}>
      {live ? (
        <LiveHomeMascot
          url={modelUrl}
          feedback={feedback}
          scenario={scenario}
        />
      ) : (
        <>
          <MascotPlacement src={poster} scenario={scenario} />
          <aside className="mascot-review-note" aria-label="캐릭터 시안 안내">
            <span>캐릭터 배치 시안</span>
            <small>
              실제 모델의 정지 렌더입니다.
              <br />
              자료 저장·AI 사용은 없습니다.
            </small>
            <a
              href="/review/mascot-model.html?asset=rig"
              target="_blank"
              rel="noopener noreferrer"
            >
              관절 움직임 확인 ↗
            </a>
          </aside>
        </>
      )}
    </div>,
    host,
  );
}
