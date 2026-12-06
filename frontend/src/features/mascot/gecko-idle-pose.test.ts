import { expect, it } from 'vitest';
import * as THREE from 'three';
import { GeckoIdleArms } from './gecko-idle-pose';
function fixture() {
  const root = new THREE.Group(),
    bones = new Map<string, THREE.Bone>();
  for (const [side, sign] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    const arm = new THREE.Bone(),
      fore = new THREE.Bone(),
      hand = new THREE.Bone();
    arm.name = `mixamorig${side}Arm`;
    fore.name = `mixamorig${side}ForeArm`;
    hand.name = `mixamorig${side}Hand`;
    arm.position.set(sign * 0.159, 0.513, 0.156);
    fore.position.set(sign * 0.183, -0.104, 0);
    hand.position.set(sign * 0.081, -0.05, 0.006);
    root.add(arm);
    arm.add(fore);
    fore.add(hand);
    for (const b of [arm, fore, hand]) bones.set(b.name, b);
  }
  root.updateMatrixWorld(true);
  return { root, bones, idle: new GeckoIdleArms(root, bones) };
}
it('대기 손목은 몸통 앞에 모이고 상완·전완의 길이는 유지된다', () => {
  const { root, bones, idle } = fixture();
  idle.update(0, false, false);
  root.updateMatrixWorld(true);
  const hands = ['Left', 'Right'].map((s) =>
    bones.get(`mixamorig${s}Hand`)!.getWorldPosition(new THREE.Vector3()),
  );
  expect(hands[0].distanceTo(hands[1])).toBeLessThan(0.14);
  for (const h of hands) {
    expect(h.y).toBeGreaterThan(0.36);
    expect(h.y).toBeLessThan(0.43);
    expect(h.z).toBeGreaterThan(0.33);
  }
  for (const side of ['Left', 'Right'])
    expect(bones.get(`mixamorig${side}ForeArm`)!.position.length()).toBeCloseTo(
      Math.hypot(0.183, 0.104),
      5,
    );
});
it('동작 원본을 복원하고 정지 후에는 튀지 않고 새 대기 자세로 돌아온다', () => {
  const { bones, idle } = fixture();
  idle.update(0, false, false);
  const arm = bones.get('mixamorigLeftArm')!,
    rest = arm.quaternion.clone();
  idle.restore();
  expect(arm.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
  const authored = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    0.4,
  );
  arm.quaternion.copy(authored);
  idle.capture();
  idle.update(0.3, true, false);
  expect(arm.quaternion.angleTo(authored)).toBeLessThan(1e-6);
  idle.restore();
  arm.quaternion.identity();
  idle.capture();
  idle.update(0, false, false);
  expect(arm.quaternion.angleTo(authored)).toBeLessThan(1e-6);
  expect(idle.running).toBe(true);
  idle.update(0.5, false, false);
  expect(arm.quaternion.angleTo(rest)).toBeLessThan(1e-6);
  expect(idle.running).toBe(false);
  idle.restore();
  expect(arm.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
});
it('동작 줄이기에서는 보간 없이 자세를 적용하고 반복 렌더를 요구하지 않는다', () => {
  const { idle } = fixture();
  idle.update(0, false, true);
  expect(idle.running).toBe(false);
  idle.update(0, true, true);
  expect(idle.running).toBe(false);
});
it('인사 도중 다른 동작을 시작해도 마지막 보이는 팔에서 부드럽게 연결한다', () => {
  const { bones, idle } = fixture();
  const arm = bones.get('mixamorigLeftArm')!;
  idle.restore();
  arm.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4);
  idle.capture();
  idle.update(0.3, true, false);
  const before = arm.quaternion.clone();
  idle.restore();
  arm.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.3);
  idle.capture();
  idle.begin();
  idle.update(0, true, false);
  expect(arm.quaternion.angleTo(before)).toBeLessThan(1e-6);
  idle.update(0.3, true, false);
  expect(
    arm.quaternion.angleTo(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.3),
    ),
  ).toBeLessThan(1e-6);
});
