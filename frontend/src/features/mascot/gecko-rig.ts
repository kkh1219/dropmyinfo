import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { aimBlend, gazePose, smoothTowards, type Target } from './gecko-motion';

const Y = new THREE.Vector3(0, 1, 0),
  X = new THREE.Vector3(1, 0, 0);
export class GeckoRig {
  readonly mixer: THREE.AnimationMixer;
  readonly bones = new Map<string, THREE.Bone>();
  readonly clips: Map<string, THREE.AnimationClip>;
  private rests = new Map<THREE.Bone, THREE.Quaternion>();
  private tail?: THREE.AnimationAction;
  private gesture?: THREE.AnimationAction;
  private mouth?: THREE.AnimationAction;
  private target: Target = { x: 0, y: 0 };
  private look: Target = { x: 0, y: 0 };
  private shotTarget: Target = { x: 0, y: 0 };
  private releaseTail = 0;
  gaze = false;
  reduced = false;
  shooting = false;
  tailOn = false;
  constructor(
    readonly root: THREE.Group,
    gltf: GLTF,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    this.clips = new Map(gltf.animations.map((c) => [c.name, c]));
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const b = o as THREE.Bone;
        this.bones.set(b.name.replace(/[^a-zA-Z0-9_]/g, ''), b);
        this.rests.set(b, b.quaternion.clone());
      }
    });
    if (
      this.bones.size !== 39 ||
      !this.clips.has('Mouth_Tongue') ||
      !this.clips.has('Tail_Orbit_Loop')
    )
      throw new Error('승인한 최신 모델의 관절과 동작이 없습니다.');
    this.mixer.addEventListener('finished', (event) => {
      if (event.action === this.mouth) {
        this.shooting = false;
        this.mouth.stop();
        this.mouth = undefined;
      }
      if (event.action === this.gesture) {
        this.gesture.stop();
        this.gesture = undefined;
      }
    });
  }
  private action(name: string) {
    const clip = this.clips.get(name);
    if (!clip) throw new Error('동작을 찾지 못했습니다: ' + name);
    return this.mixer
      .clipAction(clip)
      .reset()
      .setEffectiveWeight(1)
      .setEffectiveTimeScale(1);
  }
  setTarget(target: Target) {
    this.target = { ...target };
  }
  setReduced(value: boolean) {
    this.stop();
    this.reduced = value;
  }
  stop() {
    this.mixer.stopAllAction();
    this.tail = this.gesture = this.mouth = undefined;
    this.releaseTail = 0;
    this.tailOn = this.shooting = this.gaze = false;
    this.look = this.target = { x: 0, y: 0 };
    for (const [b, q] of this.rests) b.quaternion.copy(q);
    this.root.updateMatrixWorld(true);
  }
  setTail(enabled: boolean) {
    this.tailOn = enabled;
    if (!enabled) {
      if (this.tail) {
        if (this.reduced) {
          this.tail.stop();
          this.tail = undefined;
        } else {
          this.tail.fadeOut(0.35);
          this.releaseTail = 0.35;
        }
      }
      return;
    }
    this.tail?.stop();
    this.releaseTail = 0;
    this.tail = this.action('Tail_Orbit_Loop')
      .setLoop(THREE.LoopRepeat, Infinity)
      .play();
    if (this.reduced) {
      this.tail.time = 0.75;
      this.tail.paused = true;
    } else this.tail.fadeIn(0.35);
    this.mixer.update(0);
  }
  play(name: string) {
    this.gesture?.stop();
    this.mouth?.stop();
    this.mouth = undefined;
    this.shooting = false;
    if (name === 'Fullbody_Review' || name === 'Tail_Circular_Sway') {
      this.stop();
    }
    this.gesture = this.action(name).setLoop(THREE.LoopOnce, 1);
    this.gesture.clampWhenFinished = true;
    this.gesture.play();
    if (this.reduced) {
      this.gesture.time =
        name === 'Fullbody_Review'
          ? 0.5
          : name === 'Tail_Circular_Sway'
            ? 2
            : 0.5;
      this.gesture.paused = true;
    }
    this.mixer.update(0);
  }
  shoot(target = this.target) {
    if (this.shooting) return false;
    this.gesture?.stop();
    this.gesture = undefined;
    this.shotTarget = { ...target };
    this.mouth?.stop();
    this.mouth = this.action('Mouth_Tongue').setLoop(THREE.LoopOnce, 1);
    this.mouth.clampWhenFinished = true;
    this.mouth.play();
    this.shooting = !this.reduced;
    if (this.reduced) {
      this.mouth.time = 0.3;
      this.mouth.paused = true;
    }
    this.update(0);
    return true;
  }
  private rotateWorld(name: string, yaw: number, pitch: number) {
    const b = this.bones.get(name);
    if (!b || !b.parent) return;
    b.parent.updateWorldMatrix(true, false);
    const parent = b.parent.getWorldQuaternion(new THREE.Quaternion());
    const delta = new THREE.Quaternion()
      .setFromAxisAngle(Y, yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(X, -pitch));
    b.quaternion.premultiply(
      parent.clone().invert().multiply(delta).multiply(parent),
    );
    b.updateWorldMatrix(false, true);
  }
  update(delta: number) {
    // The mixer owns clip channels. Reset only procedural controls before it
    // samples so a gaze offset never accumulates across frames.
    for (const name of ['mixamorigHead', 'EyeL', 'EyeR', 'TongueRoot']) {
      const b = this.bones.get(name);
      if (b) b.quaternion.copy(this.rests.get(b)!);
    }
    this.mixer.update(delta);
    if (this.releaseTail > 0) {
      this.releaseTail -= delta;
      if (this.releaseTail <= 0) {
        this.tail?.stop();
        this.tail = undefined;
      }
    }
    const target = this.shooting
      ? this.shotTarget
      : this.gaze
        ? this.target
        : { x: 0, y: 0 };
    for (const key of ['x', 'y'] as const)
      this.look[key] = this.reduced
        ? target[key]
        : smoothTowards(this.look[key], target[key], delta);
    if (!this.gesture) {
      const pose = gazePose(this.look);
      this.rotateWorld('mixamorigHead', pose.headYaw, pose.headPitch);
      for (const name of ['EyeL', 'EyeR'])
        this.rotateWorld(name, pose.eyeYaw, pose.eyePitch);
      if (this.mouth) {
        const jaw = this.bones.get('Jaw')!;
        // The imported bone basis differs from Blender. Measure its angular
        // distance from rest, rather than assuming a particular local axis.
        const amount =
          jaw.quaternion.angleTo(this.rests.get(jaw)!) /
          THREE.MathUtils.degToRad(20);
        const blend = aimBlend(amount);
        this.rotateWorld(
          'TongueRoot',
          this.shotTarget.x * 0.14 * blend,
          this.shotTarget.y * 0.09 * blend,
        );
      }
    }
    this.root.updateMatrixWorld(true);
  }
  get running() {
    const following =
      Math.abs(this.look.x - (this.gaze ? this.target.x : 0)) +
        Math.abs(this.look.y - (this.gaze ? this.target.y : 0)) >
      0.0005;
    return (
      !this.reduced &&
      (this.shooting ||
        !!this.gesture ||
        this.tailOn ||
        this.releaseTail > 0 ||
        following)
    );
  }
  inspect() {
    const quaternion = (name: string) =>
      this.bones.get(name)?.quaternion.toArray();
    return {
      boneCount: this.bones.size,
      clipNames: [...this.clips.keys()],
      gaze: this.gaze,
      tail: this.tailOn,
      shooting: this.shooting,
      reduced: this.reduced,
      look: { ...this.look },
      head: quaternion('mixamorigHead'),
      leftEye: quaternion('EyeL'),
      rightEye: quaternion('EyeR'),
      tongueRoot: quaternion('TongueRoot'),
      tailRoot: quaternion('Tail01'),
      jaw: quaternion('Jaw'),
      mouthTime: this.mouth?.time ?? 0,
    };
  }
  dispose() {
    this.stop();
    this.mixer.uncacheRoot(this.root);
  }
}
