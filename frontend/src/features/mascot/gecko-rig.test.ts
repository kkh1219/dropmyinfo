import { expect, it } from 'vitest';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GeckoRig } from './gecko-rig';

function fixture() {
  const root = new THREE.Group();
  const names = [
    'mixamorigHead',
    'EyeL',
    'EyeR',
    'TongueRoot',
    'Jaw',
    'Tail01',
    'mixamorigLeftArm',
  ];
  const bones = new Map<string, THREE.Bone>();
  for (let i = 0; i < 39; i++) {
    const b = new THREE.Bone();
    b.name = names[i] || `Unused${i}`;
    root.add(b);
    bones.set(b.name, b);
  }
  const q = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.25)
    .toArray();
  const held = new THREE.AnimationClip('Fullbody_Review', 1, [
    new THREE.QuaternionKeyframeTrack(
      'mixamorigHead.quaternion',
      [0, 0.25, 0.75, 1],
      [0, 0, 0, 1, ...q, ...q, 0, 0, 0, 1],
    ),
    new THREE.QuaternionKeyframeTrack(
      'EyeL.quaternion',
      [0, 0.25, 0.75, 1],
      [0, 0, 0, 1, ...q, ...q, 0, 0, 0, 1],
    ),
  ]);
  const wave = new THREE.AnimationClip('Wave_Left', 1, [
    new THREE.QuaternionKeyframeTrack(
      'mixamorigLeftArm.quaternion',
      [0, 0.5, 1],
      [0, 0, 0, 1, ...q, 0, 0, 0, 1],
    ),
  ]);
  const gltf = {
    animations: [
      held,
      wave,
      new THREE.AnimationClip('Mouth_Tongue', 1, []),
      new THREE.AnimationClip('Tail_Orbit_Loop', 3, []),
    ],
  } as unknown as GLTF;
  return {
    rig: new GeckoRig(root, gltf),
    bones,
    target: new THREE.Quaternion(...q),
  };
}

it('재생 중 유지 구간의 머리·눈 포즈를 매 프레임 초기화하지 않는다', () => {
  const { rig, bones, target } = fixture();
  rig.play('Fullbody_Review');
  rig.update(0.4);
  expect(bones.get('mixamorigHead')!.quaternion.angleTo(target)).toBeLessThan(
    0.0001,
  );
  rig.update(0.1);
  expect(bones.get('mixamorigHead')!.quaternion.angleTo(target)).toBeLessThan(
    0.0001,
  );
  expect(bones.get('EyeL')!.quaternion.angleTo(target)).toBeLessThan(0.0001);
});

it('동작 줄이기의 정지 포즈는 다시 그려도 유지되고 정지하면 복귀한다', () => {
  const { rig, bones, target } = fixture();
  rig.reduced = true;
  rig.play('Fullbody_Review');
  rig.update(0);
  rig.update(0);
  expect(bones.get('mixamorigHead')!.quaternion.angleTo(target)).toBeLessThan(
    0.0001,
  );
  expect(bones.get('EyeL')!.quaternion.angleTo(target)).toBeLessThan(0.0001);
  rig.stop();
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeLessThan(0.0001);
});

it('시선에서 포즈로 전환할 때 시선 회전을 원래 자세로 저장하지 않는다', () => {
  const { rig, bones } = fixture();
  rig.gaze = true;
  rig.setTarget({ x: 1, y: 0 });
  rig.update(0.5);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeGreaterThan(0.1);
  rig.play('Fullbody_Review');
  rig.update(0.5);
  rig.stop();
  rig.play('Wave_Left');
  rig.update(0.5);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeLessThan(0.0001);
});

it('꼬리 반복은 1초 동안 원래 클립의 1.5초 구간을 진행한다', () => {
  const { rig } = fixture();
  rig.setTail(true);
  rig.update(1);
  expect(
    rig.mixer.existingAction(rig.clips.get('Tail_Orbit_Loop')!)!.time,
  ).toBeCloseTo(1.5);
});

it('멈춘 대표 포즈가 일반 모드로 돌아와도 불필요한 연속 재생을 요구하지 않는다', () => {
  const { rig } = fixture();
  rig.reduced = true;
  rig.play('Fullbody_Review');
  rig.reduced = false;
  expect(rig.running).toBe(false);
});

it('갸웃은 시선에 더해지고 혀·감소 모션에서는 사라지며 누적되지 않는다', () => {
  const { rig, bones } = fixture();
  rig.setCuriousRoll(0.14);
  for (let i = 0; i < 40; i++) rig.update(1 / 60);
  const q = bones.get('mixamorigHead')!.quaternion.clone();
  expect(q.angleTo(new THREE.Quaternion())).toBeCloseTo(0.14);
  rig.shoot({ x: 0, y: 0 });
  rig.update(0.1);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeLessThan(0.001);
  rig.stop(true);
  rig.reduced = true;
  rig.setCuriousRoll(0.14);
  rig.update(0.1);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeLessThan(0.001);
});

it('마우스를 보다가 인사해도 머리와 눈이 첫 프레임에 튀지 않는다', () => {
  const { rig, bones } = fixture();
  rig.gaze = true;
  rig.setTarget({ x: 1, y: 0.6 });
  rig.update(1);
  const before = ['mixamorigHead', 'EyeL', 'EyeR'].map((name) =>
    bones.get(name)!.quaternion.clone(),
  );
  rig.play('Wave_Left');
  ['mixamorigHead', 'EyeL', 'EyeR'].forEach((name, i) => {
    expect(bones.get(name)!.quaternion.angleTo(before[i])).toBeLessThan(0.0001);
  });
  rig.update(1 / 60);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(before[0]),
  ).toBeLessThan(0.015);
  rig.update(0.3);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeLessThan(0.0001);
});

it('상태 변경의 정지·꼬리 재시작 사이에도 시선이 이어지고 즉시 정지는 바로 복귀한다', () => {
  const { rig, bones } = fixture();
  rig.gaze = true;
  rig.setTarget({ x: -1, y: 0.4 });
  rig.update(1);
  const before = bones.get('mixamorigHead')!.quaternion.clone();
  rig.stop();
  rig.setTail(true);
  rig.gaze = true;
  rig.setTarget({ x: -1, y: 0.4 });
  rig.update(0);
  expect(bones.get('mixamorigHead')!.quaternion.angleTo(before)).toBeLessThan(
    0.0001,
  );
  rig.update(1 / 60);
  expect(bones.get('mixamorigHead')!.quaternion.angleTo(before)).toBeLessThan(
    0.015,
  );
  rig.stop(true);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(new THREE.Quaternion()),
  ).toBeLessThan(0.0001);
});

it('인사 종료에서 마우스 시선으로 복귀할 때도 첫 프레임이 연속이다', () => {
  const { rig, bones } = fixture();
  rig.gaze = true;
  rig.setTarget({ x: 1, y: -0.4 });
  rig.play('Wave_Left');
  rig.update(0.99);
  const before = bones.get('mixamorigHead')!.quaternion.clone();
  rig.update(0.02);
  expect(rig.activeClip).toBeNull();
  expect(bones.get('mixamorigHead')!.quaternion.angleTo(before)).toBeLessThan(
    0.02,
  );
  rig.update(0.3);
  expect(
    bones.get('mixamorigHead')!.quaternion.angleTo(before),
  ).toBeGreaterThan(0.1);
});
