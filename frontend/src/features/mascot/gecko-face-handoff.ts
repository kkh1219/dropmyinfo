import * as THREE from 'three';

/** Blend displayed gaze into/out of a clip without contaminating mixer caches. */
export class GeckoFaceHandoff {
  private poses: {
    bone: THREE.Bone;
    authored: THREE.Quaternion;
    displayed: THREE.Quaternion;
    from: THREE.Quaternion;
  }[];
  private elapsed = 0.28;
  private applied = false;

  constructor(bones: Map<string, THREE.Bone>) {
    this.poses = ['mixamorigHead', 'EyeL', 'EyeR'].flatMap((name) => {
      const bone = bones.get(name);
      return bone
        ? [
            {
              bone,
              authored: bone.quaternion.clone(),
              displayed: bone.quaternion.clone(),
              from: bone.quaternion.clone(),
            },
          ]
        : [];
    });
  }
  begin() {
    for (const p of this.poses) p.from.copy(p.displayed);
    this.elapsed = 0;
  }
  restore() {
    if (this.applied)
      for (const p of this.poses) p.bone.quaternion.copy(p.authored);
    this.applied = false;
  }
  update(delta: number, immediate: boolean) {
    this.elapsed = immediate
      ? 0.28
      : Math.min(0.28, this.elapsed + Math.max(0, delta));
    const t = this.elapsed / 0.28;
    const weight = t * t * (3 - 2 * t);
    for (const p of this.poses) {
      p.authored.copy(p.bone.quaternion);
      if (weight < 1) p.bone.quaternion.copy(p.from).slerp(p.authored, weight);
      p.displayed.copy(p.bone.quaternion);
    }
    this.applied = weight < 1;
  }
  get running() {
    return this.elapsed < 0.28;
  }
}
