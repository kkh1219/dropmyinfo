import { useContext } from 'react';
import MascotLayer from './MascotLayer';
import LiveHomeMascot from './LiveHomeMascot';
import { HomeFeedbackStateContext } from './HomeFeedbackProvider';
import modelUrl from '../../../../assets/mascot/export/gecko-22-web.glb?url';
/** Imported only after owner authentication and the server feature flag. */
export default function ProductionMascot() {
  const feedback = useContext(HomeFeedbackStateContext);
  return (
    <MascotLayer production>
      <LiveHomeMascot production url={modelUrl} feedback={feedback} />
    </MascotLayer>
  );
}
