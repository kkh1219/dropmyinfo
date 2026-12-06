import MascotLayer from '../../src/features/mascot/MascotLayer';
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
  const state = new URLSearchParams(location.search).get('mascotState');
  const scenario = ['loading', 'error', 'empty'].includes(state || '')
    ? (state as 'loading' | 'error' | 'empty')
    : 'normal';
  return (
    <MascotLayer>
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
    </MascotLayer>
  );
}
