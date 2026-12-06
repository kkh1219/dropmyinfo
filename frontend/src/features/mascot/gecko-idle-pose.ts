import * as THREE from 'three';

/** A web-only arm layer: restore mixer inputs before writing a displayed pose. */
export class GeckoIdleArms {
  private rest = new Map<THREE.Bone, THREE.Quaternion>();
  private authored = new Map<THREE.Bone, THREE.Quaternion>();
  private displayed = new Map<THREE.Bone, THREE.Quaternion>();
  private from = new Map<THREE.Bone, THREE.Quaternion>();
  private active = false;
  private elapsed = 1;
  private duration = 0.38;

  constructor(root: THREE.Group, bones: Map<string, THREE.Bone>) {
    const names = ['Left', 'Right'].flatMap((side) =>
      ['Arm', 'ForeArm', 'Hand'].map((part) => `mixamorig${side}${part}`),
    );
    if (names.some((name) => !bones.has(name))) return;
    for (const name of names) {
      const b = bones.get(name)!;
      this.authored.set(b, b.quaternion.clone());
    }
    root.updateMatrixWorld(true);
    const point = (name: string) =>
      bones.get(name)!.getWorldPosition(new THREE.Vector3());
    const left = point('mixamorigLeftArm'),
      right = point('mixamorigRightArm');
    const center = left.clone().add(right).multiplyScalar(0.5);
    const width = left.distanceTo(right);
    const basis = root.getWorldQuaternion(new THREE.Quaternion());
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(basis);
    const y = new THREE.Vector3(0, 1, 0).applyQuaternion(basis);
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(basis);
    for (const [side, sign] of [
      ['Left', 1],
      ['Right', -1],
    ] as const) {
      const upper = bones.get(`mixamorig${side}Arm`)!;
      const fore = bones.get(`mixamorig${side}ForeArm`)!;
      const hand = bones.get(`mixamorig${side}Hand`)!;
      const start = upper.getWorldPosition(new THREE.Vector3());
      const oldElbow = fore.getWorldPosition(new THREE.Vector3());
      const oldHand = hand.getWorldPosition(new THREE.Vector3());
      const a = start.distanceTo(oldElbow),
        b = oldElbow.distanceTo(oldHand);
      const target = center
        .clone()
        .addScaledVector(x, sign * width * 0.16)
        .addScaledVector(y, -width * 0.39)
        .addScaledVector(z, width * 0.62);
      const pole = center
        .clone()
        .addScaledVector(x, sign * width * 0.78)
        .addScaledVector(y, -width * 0.72)
        .addScaledVector(z, width * 0.22);
      const direction = target.clone().sub(start).normalize();
      const distance = THREE.MathUtils.clamp(
        start.distanceTo(target),
        Math.abs(a - b) + 1e-6,
        a + b - 1e-6,
      );
      const along = (a * a - b * b + distance * distance) / (2 * distance);
      const bend = pole
        .sub(start)
        .addScaledVector(direction, -pole.dot(direction))
        .normalize();
      const elbow = start
        .clone()
        .addScaledVector(direction, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
      this.aim(upper, oldElbow.sub(start), elbow.clone().sub(start));
      const elbowNow = fore.getWorldPosition(new THREE.Vector3());
      this.aim(
        fore,
        hand.getWorldPosition(new THREE.Vector3()).sub(elbowNow),
        target.sub(elbowNow),
      );
      const handDirection = new THREE.Vector3(0, 1, 0).applyQuaternion(
        hand.getWorldQuaternion(new THREE.Quaternion()),
      );
      const inward = x
        .clone()
        .multiplyScalar(-sign)
        .addScaledVector(y, 0.1)
        .addScaledVector(z, 0.15);
      this.aim(hand, handDirection, inward);
    }
    for (const b of this.authored.keys()) {
      this.rest.set(b, b.quaternion.clone());
      this.displayed.set(b, b.quaternion.clone());
    }
    this.restore();
  }
  private aim(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) {
    const delta = new THREE.Quaternion().setFromUnitVectors(
      from.normalize(),
      to.normalize(),
    );
    const world = bone
      .getWorldQuaternion(new THREE.Quaternion())
      .premultiply(delta);
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parent.invert().multiply(world)).normalize();
    bone.updateWorldMatrix(true, true);
  }
  restore() {
    for (const [bone, q] of this.authored) bone.quaternion.copy(q);
  }
  begin() {
    this.active = false;
  }
  capture() {
    for (const [bone, q] of this.authored) q.copy(bone.quaternion);
  }
  update(delta: number, active: boolean, reduced: boolean) {
    if (active !== this.active) {
      this.active = active;
      this.elapsed = 0;
      this.duration = active ? 0.22 : 0.38;
      this.from = new Map([...this.displayed].map(([b, q]) => [b, q.clone()]));
    }
    this.elapsed = reduced
      ? this.duration
      : Math.min(this.duration, this.elapsed + Math.max(0, delta));
    const t = this.elapsed / this.duration,
      blend = t * t * (3 - 2 * t);
    for (const [bone, rest] of this.rest) {
      const target = active ? this.authored.get(bone)! : rest;
      const start = this.from.get(bone) ?? target;
      bone.quaternion.copy(start).slerp(target, blend);
      this.displayed.get(bone)!.copy(bone.quaternion);
    }
  }
  get running() {
    return this.rest.size > 0 && this.elapsed < this.duration;
  }
}
