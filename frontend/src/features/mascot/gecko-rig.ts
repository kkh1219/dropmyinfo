import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { aimBlend, gazePose, smoothTowards, type Target } from './gecko-motion';
import { GeckoIdleArms } from './gecko-idle-pose';
import { GeckoFaceHandoff } from './gecko-face-handoff';
import { AmbientClock, GeckoAmbientLife } from './gecko-ambient';
import { ExpressionMotion } from './gecko-expression';
import type { HomeMood } from './home-feedback';

const Y = new THREE.Vector3(0, 1, 0),
  X = new THREE.Vector3(1, 0, 0);
export class GeckoRig {
  readonly mixer: THREE.AnimationMixer;
  readonly bones = new Map<string, THREE.Bone>();
  readonly clips: Map<string, THREE.AnimationClip>;
  private rests = new Map<THREE.Bone, THREE.Quaternion>();
  private idle: GeckoIdleArms;
  private faceHandoff: GeckoFaceHandoff;
  private ambient?: GeckoAmbientLife;
  private skinColor?: THREE.ColorRepresentation;
  setSkinColor(color: THREE.ColorRepresentation) {
    this.skinColor = color;
    this.ambient?.setSkinColor(color);
  }
  private ambientClock = new AmbientClock();
  private ambientEnabled = false;
  private expression = new ExpressionMotion();
  private tail?: THREE.AnimationAction;
  private gesture?: THREE.AnimationAction;
  private mouth?: THREE.AnimationAction;
  private target: Target = { x: 0, y: 0 };
  private look: Target = { x: 0, y: 0 };
  private headTarget: Target = { x: 0, y: 0 };
  private headLook: Target = { x: 0, y: 0 };
  private shotTarget: Target = { x: 0, y: 0 };
  private shotHeadTarget: Target = { x: 0, y: 0 };
  private releaseTail = 0;
  private curiousRoll = 0;
  setCuriousRoll(value: number) {
    this.curiousRoll = Number.isFinite(value)
      ? THREE.MathUtils.clamp(value, -0.14, 0.14)
      : 0;
  }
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
    this.idle = new GeckoIdleArms(root, this.bones);
    this.faceHandoff = new GeckoFaceHandoff(this.bones);
    this.idle.update(0, false, false);
    root.updateMatrixWorld(true);
    this.mixer.addEventListener('finished', (event) => {
      if (event.action === this.mouth) {
        this.shooting = false;
        this.mouth.stop();
        this.mouth = undefined;
      }
      if (event.action === this.gesture) {
        this.faceHandoff.begin();
        this.gesture.stop();
        this.gesture = undefined;
      }
    });
  }
  private action(name: string) {
    this.faceHandoff.restore();
    this.ambient?.restore();
    this.idle.restore();
    const clip = this.clips.get(name);
    if (!clip) throw new Error('동작을 찾지 못했습니다: ' + name);
    return this.mixer
      .clipAction(clip)
      .reset()
      .setEffectiveWeight(1)
      .setEffectiveTimeScale(1);
  }
  private resetProcedural() {
    for (const name of ['mixamorigHead', 'EyeL', 'EyeR', 'TongueRoot']) {
      const b = this.bones.get(name);
      if (b) b.quaternion.copy(this.rests.get(b)!);
    }
  }
  setTarget(target: Target, head: Target = target) {
    this.target = { ...target };
    this.headTarget = { ...head };
  }
  setReduced(value: boolean) {
    this.stop(value);
    this.reduced = value;
  }
  setAmbient(enabled: boolean) {
    this.ambientEnabled = enabled;
    if (enabled && !this.ambient)
      this.ambient = new GeckoAmbientLife(this.root, this.bones);
    if (this.skinColor !== undefined)
      this.ambient?.setSkinColor(this.skinColor);
    if (!enabled) {
      this.ambient?.restore();
      this.ambientClock.update(0, false);
      this.ambient?.update(0, 0);
    }
  }
  setExpressionMood(mood: HomeMood, suppress = false) {
    this.expression.setMood(mood);
    if (suppress) this.expression.update(0, false);
  }
  stop(immediate = false) {
    this.faceHandoff.begin();
    this.faceHandoff.restore();
    this.curiousRoll = 0;
    this.ambient?.restore();
    this.idle.restore();
    this.mixer.stopAllAction();
    this.tail = this.gesture = this.mouth = undefined;
    this.releaseTail = 0;
    this.tailOn = this.shooting = this.gaze = false;
    this.target = { x: 0, y: 0 };
    this.headTarget = { x: 0, y: 0 };
    if (immediate || this.reduced) {
      this.look = { x: 0, y: 0 };
      this.headLook = { x: 0, y: 0 };
    }
    for (const [b, q] of this.rests) b.quaternion.copy(q);
    this.idle.capture();
    this.idle.update(0, false, this.reduced || immediate);
    this.faceHandoff.update(0, this.reduced || immediate);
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
      .setEffectiveTimeScale(1.5)
      .setLoop(THREE.LoopRepeat, Infinity)
      .play();
    if (this.reduced) {
      this.tail.time = 0.75;
      this.tail.paused = true;
    } else this.tail.fadeIn(0.35);
    this.mixer.update(0);
    this.idle.capture();
    this.idle.update(0, true, this.reduced);
    this.faceHandoff.update(0, this.reduced);
  }
  play(name: string) {
    this.faceHandoff.begin();
    this.faceHandoff.restore();
    this.idle.restore();
    this.gesture?.stop();
    this.mouth?.stop();
    this.mouth = undefined;
    this.shooting = false;
    this.idle.capture();
    if (
      ['Fullbody_Review', 'Tail_Circular_Sway', 'Body_Combined'].includes(name)
    ) {
      this.stop();
    }
    this.resetProcedural();
    this.idle.begin();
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
    this.idle.capture();
    this.idle.update(0, true, this.reduced);
    this.faceHandoff.update(0, this.reduced);
  }
  shoot(target = this.target, headTarget = target) {
    if (this.shooting) return false;
    if (this.gesture) this.faceHandoff.begin();
    this.faceHandoff.restore();
    this.idle.restore();
    this.gesture?.stop();
    this.gesture = undefined;
    this.shotTarget = { ...target };
    this.shotHeadTarget = { ...headTarget };
    this.mouth?.stop();
    this.idle.capture();
    this.idle.begin();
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
  holdCaptureMouth(time: number, target: Target, head: Target) {
    if (!this.mouth) this.shoot(target, head);
    this.shotTarget = { ...target };
    this.shotHeadTarget = { ...head };
    if (this.mouth) {
      this.mouth.paused = true;
      this.mouth.time = THREE.MathUtils.clamp(
        time,
        0,
        this.mouth.getClip().duration,
      );
      this.shooting = true;
    }
  }
  finishCaptureMouth() {
    this.mouth?.stop();
    this.mouth = undefined;
    this.shooting = false;
  }
  private rotateWorld(name: string, yaw: number, pitch: number, roll = 0) {
    const b = this.bones.get(name);
    if (!b || !b.parent) return;
    b.parent.updateWorldMatrix(true, false);
    const parent = b.parent.getWorldQuaternion(new THREE.Quaternion());
    const delta = new THREE.Quaternion()
      .setFromAxisAngle(Y, yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(X, -pitch))
      .multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 0, 1),
          roll,
        ),
      );
    b.quaternion.premultiply(
      parent.clone().invert().multiply(delta).multiply(parent),
    );
    b.updateWorldMatrix(false, true);
  }
  update(delta: number) {
    this.faceHandoff.restore();
    this.ambient?.restore();
    this.idle.restore();
    // Three's mixer skips writing unchanged cached values. While a clip owns
    // these bones, clearing them here would erase held or paused keyframes.
    // Only procedural gaze/aim needs its previous offset cleared each frame.
    if (!this.gesture) this.resetProcedural();
    this.mixer.update(delta);
    if (this.releaseTail > 0) {
      this.releaseTail -= delta;
      if (this.releaseTail <= 0) {
        this.tail?.stop();
        this.tail = undefined;
      }
    }
    this.idle.capture();
    this.idle.update(
      delta,
      !!(this.gesture || this.mouth || this.tail),
      this.reduced,
    );
    const target = this.shooting
      ? this.shotTarget
      : this.gaze
        ? this.target
        : { x: 0, y: 0 };
    for (const key of ['x', 'y'] as const)
      this.look[key] = this.reduced
        ? target[key]
        : smoothTowards(this.look[key], target[key], delta);
    for (const key of ['x', 'y'] as const) {
      const value = this.shooting
        ? this.shotHeadTarget[key]
        : this.gaze
          ? this.headTarget[key]
          : 0;
      this.headLook[key] = this.reduced
        ? value
        : smoothTowards(this.headLook[key], value, delta, 6);
    }
    this.expression.update(
      delta,
      this.ambientEnabled && !this.reduced,
      !!(this.gesture || this.mouth),
    );
    const face = this.expression.face;
    if (!this.gesture) {
      const pose = gazePose(this.look, this.headLook);
      this.rotateWorld(
        'mixamorigHead',
        pose.headYaw,
        pose.headPitch + face.headPitch,
        face.headRoll + (this.mouth || this.reduced ? 0 : this.curiousRoll),
      );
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
    this.ambientClock.update(
      delta,
      this.ambientEnabled && !this.reduced,
      !!(this.gesture || this.mouth),
    );
    this.ambient?.update(
      this.ambientClock.breath,
      this.ambientClock.blink,
      face,
    );
    this.faceHandoff.update(delta, this.reduced);
    this.root.updateMatrixWorld(true);
  }
  get ambientActive() {
    return this.ambientEnabled && !this.reduced;
  }
  get expressionState() {
    return { mood: this.expression.mood, ...this.expression.face };
  }
  get ambientState() {
    return {
      enabled: this.ambientActive,
      breath: this.ambientClock.breath,
      blink: this.ambientClock.blink,
      lids: this.ambient?.lidCount ?? 0,
    };
  }
  get running() {
    const following =
      Math.abs(this.look.x - (this.gaze ? this.target.x : 0)) +
        Math.abs(this.look.y - (this.gaze ? this.target.y : 0)) >
      0.0005;
    const headFollowing =
      Math.abs(this.headLook.x - (this.gaze ? this.headTarget.x : 0)) +
        Math.abs(this.headLook.y - (this.gaze ? this.headTarget.y : 0)) >
      0.0005;
    return (
      !this.reduced &&
      (this.shooting ||
        this.faceHandoff.running ||
        this.idle.running ||
        (!!this.gesture && !this.gesture.paused) ||
        (this.tailOn && !!this.tail && !this.tail.paused) ||
        this.releaseTail > 0 ||
        following ||
        headFollowing)
    );
  }
  get activeClip() {
    return this.gesture?.getClip().name ?? null;
  }
  get currentLook() {
    return { ...this.look };
  }
  get currentHeadLook() {
    return { ...this.headLook };
  }
  get mouthActive() {
    return !!this.mouth;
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
      restingPose: 'hands-gathered',
      ambient: this.ambientState,
      expression: this.expressionState,
      poseSettling: this.idle.running,
      wrists: Object.fromEntries(
        ['Left', 'Right'].map((side) => [
          side,
          this.bones
            .get(`mixamorig${side}Hand`)
            ?.getWorldPosition(new THREE.Vector3())
            .toArray(),
        ]),
      ),
      look: { ...this.look },
      headLook: { ...this.headLook },
      head: quaternion('mixamorigHead'),
      leftEye: quaternion('EyeL'),
      rightEye: quaternion('EyeR'),
      tongueRoot: quaternion('TongueRoot'),
      tailRoot: quaternion('Tail01'),
      jaw: quaternion('Jaw'),
      mouthTime: this.mouth?.time ?? 0,
      tailTime: this.tail?.time ?? 0,
      tailSpeed: this.tail?.getEffectiveTimeScale() ?? 0,
      activeClip: this.activeClip,
      clipTime: this.gesture?.time ?? 0,
      poses: Object.fromEntries(
        [
          'mixamorigLeftArm',
          'mixamorigRightArm',
          'mixamorigSpine',
          'Tail03',
          'Tail04',
        ].map((n) => [n, quaternion(n)]),
      ),
    };
  }
  dispose() {
    this.setAmbient(false);
    this.stop(true);
    this.ambient?.dispose();
    this.mixer.uncacheRoot(this.root);
  }
}
