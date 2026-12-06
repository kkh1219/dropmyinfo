import * as THREE from 'three';
import { facePointerTarget, type Target } from './gecko-motion';
type Rect = { left: number; top: number; width: number; height: number };
/** Project neutral eye landmarks, so our own head turn cannot chase the cursor. */
export class GeckoScreenGaze {
  private parent?: THREE.Object3D;
  private eyes: THREE.Vector3[] = [];
  private pointer: Target | null = null;
  constructor(
    root: THREE.Object3D,
    bones: Map<string, THREE.Bone>,
    private camera: THREE.Camera,
  ) {
    const head = bones.get('mixamorigHead'),
      left = bones.get('EyeL'),
      right = bones.get('EyeR');
    if (!head?.parent || !left || !right) return;
    root.updateMatrixWorld(true);
    this.parent = head.parent;
    this.eyes = [left, right].map((eye) =>
      this.parent!.worldToLocal(eye.getWorldPosition(new THREE.Vector3())),
    );
  }
  setPointer(x: number, y: number) {
    this.pointer = Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }
  clear() {
    this.pointer = null;
  }
  get hasPointer() {
    return this.pointer !== null;
  }
  sample(rect: Rect, viewport = { width: rect.width, height: rect.height }) {
    if (
      !this.parent ||
      ![rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) ||
      rect.width <= 0 ||
      rect.height <= 0
    )
      return {
        origin: { x: 0, y: 0 },
        radius: 48,
        target: { x: 0, y: 0 },
        headTarget: { x: 0, y: 0 },
      };
    this.parent.updateWorldMatrix(true, false);
    this.camera.updateMatrixWorld();
    const points = this.eyes.map((eye) => {
      const p = this.parent!.localToWorld(eye.clone()).project(this.camera);
      return {
        x: rect.left + ((p.x + 1) * rect.width) / 2,
        y: rect.top + ((1 - p.y) * rect.height) / 2,
      };
    });
    const origin = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
    const radius = Math.max(
      48,
      Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) * 2.5,
    );
    if (![origin.x, origin.y, radius].every(Number.isFinite))
      return {
        origin: { x: 0, y: 0 },
        radius: 48,
        target: { x: 0, y: 0 },
        headTarget: { x: 0, y: 0 },
      };
    const target = this.pointer
      ? facePointerTarget(this.pointer.x, this.pointer.y, origin, radius)
      : { x: 0, y: 0 };
    const headTarget = this.pointer
      ? {
          x: Math.tanh(
            (this.pointer.x - origin.x) /
              Math.max(radius * 2, viewport.width * 0.65),
          ),
          y: Math.tanh(
            (origin.y - this.pointer.y) /
              Math.max(radius * 2, viewport.height * 0.65),
          ),
        }
      : { x: 0, y: 0 };
    return { origin, radius, target, headTarget };
  }
}
