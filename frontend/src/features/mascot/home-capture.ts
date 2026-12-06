import * as THREE from 'three';
import { CaptureFlight, type CaptureSignal } from './capture-motion';
import { createCaptureTongueView } from './capture-tongue-view';
import { GeckoScreenGaze } from './gecko-screen-gaze';
import type { GeckoRig } from './gecko-rig';
import { smoothTowards } from './gecko-motion';
export function createHomeCapture(
  root: THREE.Group,
  rig: GeckoRig,
  camera: THREE.Camera,
  modelHost: HTMLElement,
  overlayHost: HTMLElement,
  wake: () => void,
  onFinish: () => void,
) {
  const flight = new CaptureFlight(),
    gaze = new GeckoScreenGaze(root, rig.bones, camera);
  const nativeTongue = root.getObjectByName('Tongue'),
    wasVisible = nativeTongue?.visible ?? true;
  let view: ReturnType<typeof createCaptureTongueView> | undefined,
    activeId = '',
    broken = false;
  let locked = { target: { x: 0, y: 0 }, headTarget: { x: 0, y: 0 } };
  let displayTarget: { x: number; y: number } | undefined,
    currentFrame: ReturnType<CaptureFlight['snapshot']>,
    targetMoving = false;
  let deferred: { signal: CaptureSignal; left: number } | undefined;
  const finish = () => {
    rig.finishCaptureMouth();
    if (nativeTongue) nativeTongue.visible = wasVisible;
    activeId = '';
    displayTarget = undefined;
    currentFrame = undefined;
    view?.clear();
    modelHost.dataset.capturePhase = 'idle';
    onFinish();
  };
  const cancel = () => {
    deferred = undefined;
    flight.cancel();
    finish();
  };
  return {
    receive(signal: CaptureSignal, enabled: boolean) {
      if (broken) return;
      const current = flight.snapshot();
      if (
        signal.state === 'saved' &&
        signal.target.anchor === 'entry' &&
        current?.id === signal.id &&
        current.state === 'saving'
      ) {
        if (deferred?.signal.id !== signal.id) deferred = { signal, left: 0.3 };
      } else {
        if (deferred?.signal.id === signal.id) deferred = undefined;
        flight.receive(signal);
      }
      if (!enabled) cancel();
      wake();
    },
    before(delta: number) {
      if (deferred) {
        deferred.left -= delta;
        if (deferred.left <= 0) {
          flight.receive(deferred.signal);
          deferred = undefined;
        }
      }
      flight.advance(delta);
      const frame = flight.snapshot();
      if (!frame) {
        if (activeId) finish();
        return;
      }
      if (frame.id !== activeId) {
        if (!view)
          try {
            view = createCaptureTongueView(overlayHost, () => {
              broken = true;
              cancel();
            });
          } catch {
            broken = true;
            modelHost.dataset.captureError = 'true';
            cancel();
            return;
          }
        rig.finishCaptureMouth();
        rig.setTail(false);
        if (nativeTongue) nativeTongue.visible = false;
        activeId = frame.id;
        displayTarget = undefined;
      }
      let desired = { x: frame.target.x, y: frame.target.y };
      if (frame.target.anchor === 'entry') {
        const entry = document
          .querySelector('.canvas-entry')
          ?.getBoundingClientRect();
        if (entry && entry.width > 0 && entry.height > 0)
          desired = {
            x: (entry.left + entry.width / 2) / innerWidth,
            y: (entry.bottom - 6) / innerHeight,
          };
      }
      if (!displayTarget) displayTarget = { ...desired };
      else {
        displayTarget.x = smoothTowards(displayTarget.x, desired.x, delta, 18);
        displayTarget.y = smoothTowards(displayTarget.y, desired.y, delta, 18);
      }
      targetMoving =
        Math.abs(displayTarget.x - desired.x) +
          Math.abs(displayTarget.y - desired.y) >
        0.0005;
      currentFrame = {
        ...frame,
        target: { ...frame.target, ...displayTarget },
      };
      gaze.setPointer(
        displayTarget.x * innerWidth,
        displayTarget.y * innerHeight,
      );
      locked = gaze.sample(modelHost.getBoundingClientRect(), {
        width: innerWidth,
        height: innerHeight,
      });
      rig.holdCaptureMouth(frame.mouthTime, locked.target, locked.headTarget);
      modelHost.dataset.capturePhase = frame.phase;
    },
    after() {
      const frame = currentFrame;
      if (!frame || !view) return;
      const bone = rig.bones.get('TongueRoot');
      if (!bone) return;
      const p = bone.getWorldPosition(new THREE.Vector3()).project(camera),
        rect = modelHost.getBoundingClientRect();
      const origin = {
        x: rect.left + ((p.x + 1) * rect.width) / 2,
        y: rect.top + ((1 - p.y) * rect.height) / 2,
      };
      const sample = gaze.sample(rect, {
        width: innerWidth,
        height: innerHeight,
      });
      const floor =
        document.querySelector('.canvas-search-bar')?.getBoundingClientRect()
          .top ?? innerHeight;
      view.draw(
        frame,
        origin,
        Math.max(6, (sample.radius / 2.5) * 0.34),
        floor,
      );
    },
    get active() {
      return flight.active || !!activeId;
    },
    get expression() {
      return currentFrame;
    },
    get waiting() {
      const f = flight.snapshot();
      return (
        f?.phase === 'waiting' &&
        f.state === 'saving' &&
        !deferred &&
        !targetMoving &&
        Math.abs(rig.currentHeadLook.x - locked.headTarget.x) +
          Math.abs(rig.currentHeadLook.y - locked.headTarget.y) <
          0.002 &&
        Math.abs(rig.currentLook.x - locked.target.x) +
          Math.abs(rig.currentLook.y - locked.target.y) <
          0.002
      );
    },
    cancel,
    hide() {
      view?.clear();
    },
    dispose() {
      flight.cancel();
      rig.finishCaptureMouth();
      if (nativeTongue) nativeTongue.visible = wasVisible;
      view?.dispose();
    },
  };
}
