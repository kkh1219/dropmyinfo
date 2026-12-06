import { expect, it } from 'vitest';
import * as THREE from 'three';
import { WalkCycle, GeckoGait, GeckoGroundContact } from './gecko-walk';
const advance = (w: WalkCycle, t: number, allow = true) => {
  for (let i = 0; i < t * 60; i++) w.update(1 / 60, allow);
};
it('잠시 쉰 뒤 짧은 거리를 걷고 양방향 모두 한계를 넘지 않는다', () => {
  const w = new WalkCycle(() => 0.2);
  w.configure(100, 28);
  advance(w, 3);
  expect(w.pose.x).toBe(0);
  let min = 0,
    maxStep = 0,
    last = 0;
  for (let i = 0; i < 60 * 45; i++) {
    w.update(1 / 60, true);
    expect(w.pose.x).toBeGreaterThanOrEqual(-100);
    expect(w.pose.x).toBeLessThanOrEqual(0);
    expect(Math.abs(w.pose.yaw)).toBeLessThanOrEqual(Math.PI / 2 + 0.001);
    min = Math.min(min, w.pose.x);
    maxStep = Math.max(maxStep, Math.abs(w.pose.x - last));
    last = w.pose.x;
  }
  expect(min).toBeLessThan(-40);
  expect(maxStep).toBeLessThan(0.6);
});
it('입력 중에는 현재 위치에서 멈추고 쉬었다가 새 걸음을 시작한다', () => {
  const w = new WalkCycle(() => 0.2);
  w.configure(80, 24);
  advance(w, 9);
  const x = w.pose.x;
  expect(x).toBeLessThan(-1);
  w.interrupt();
  advance(w, 0.5, false);
  expect(w.pose.x).toBeCloseTo(x);
  expect(w.pose.weight).toBe(0);
  expect(w.pose.yaw).toBe(0);
  advance(w, 2);
  expect(w.pose.x).toBeCloseTo(x);
  w.interrupt(true);
  expect(w.pose.state).toBe('waiting');
});
it('화면 축소는 새 이동 한계에 맞추고 공간이 없으면 걷지 않는다', () => {
  const w = new WalkCycle(() => 0.2);
  w.configure(100, 28);
  advance(w, 9);
  w.configure(12, 14);
  expect(w.pose.x).toBeGreaterThanOrEqual(-12);
  w.configure(0, 14);
  advance(w, 20);
  expect(w.pose.x).toBe(0);
  expect(w.pose.weight).toBe(0);
});
function legs() {
  const root = new THREE.Group(),
    hips = new THREE.Bone();
  hips.name = 'mixamorigHips';
  hips.position.y = 0.28;
  root.add(hips);
  const bones = new Map<string, THREE.Bone>([[hips.name, hips]]);
  for (const [side, sign] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    const a = new THREE.Bone(),
      b = new THREE.Bone(),
      c = new THREE.Bone();
    a.name = 'mixamorig' + side + 'UpLeg';
    b.name = 'mixamorig' + side + 'Leg';
    c.name = 'mixamorig' + side + 'Foot';
    a.position.set(sign * 0.09, -0.025, 0);
    b.position.set(0, -0.1, 0.045);
    c.position.set(0, -0.1, -0.045);
    hips.add(a);
    a.add(b);
    b.add(c);
    for (const x of [a, b, c]) bones.set(x.name, x);
  }
  root.updateMatrixWorld(true);
  return { root, bones };
}
it('양발을 번갈아 들고 디딘 발은 바닥 높이에 유지한다', () => {
  const { root, bones } = legs(),
    g = new GeckoGait(root, bones);
  const base = bones
    .get('mixamorigLeftFoot')!
    .getWorldPosition(new THREE.Vector3()).y;
  let left = 0,
    right = 0;
  for (let i = 0; i < 60; i++) {
    g.restore();
    g.update(i / 60, 1, 0.16);
    root.updateMatrixWorld(true);
    const a =
        bones.get('mixamorigLeftFoot')!.getWorldPosition(new THREE.Vector3())
          .y - base,
      b =
        bones.get('mixamorigRightFoot')!.getWorldPosition(new THREE.Vector3())
          .y - base;
    expect(Math.min(a, b)).toBeGreaterThan(-0.001);
    expect(Math.min(a, b)).toBeLessThan(0.003);
    left = Math.max(left, a);
    right = Math.max(right, b);
  }
  expect(left).toBeGreaterThan(0.02);
  expect(right).toBeGreaterThan(0.02);
});
it('일정한 속도로 걸을 때 디딘 발은 가상 바닥에서 미끄러지지 않는다', () => {
  const { root, bones } = legs(),
    g = new GeckoGait(root, bones);
  const x = [];
  for (const phase of [0.1, 0.2, 0.3]) {
    g.restore();
    g.update(phase, 1, 0.16);
    root.updateMatrixWorld(true);
    x.push(
      bones.get('mixamorigLeftFoot')!.getWorldPosition(new THREE.Vector3()).x +
        phase * 1.1 * 0.16,
    );
  }
  expect(Math.max(...x) - Math.min(...x)).toBeLessThan(0.001);
});
it('보행 레이어를 해제하면 원래 관절 값으로 돌아가고 누적 변형이 없다', () => {
  const { root, bones } = legs(),
    before = [...bones.values()].map((b) => ({
      p: b.position.toArray(),
      q: b.quaternion.toArray(),
    })),
    g = new GeckoGait(root, bones);
  for (let i = 0; i < 100; i++) {
    g.restore();
    g.update(0.7, 1, 0.16);
  }
  g.restore();
  [...bones.values()].forEach((b, i) => {
    expect(b.position.toArray()).toEqual(before[i].p);
    expect(b.quaternion.toArray()).toEqual(before[i].q);
  });
});

it('발바닥 표면이 내려가면 원본을 바꾸지 않고 바닥 높이로 보정한다', () => {
  const root = new THREE.Group(),
    mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.02, 0.1),
      new THREE.MeshBasicMaterial(),
    );
  mesh.name = 'char1';
  mesh.position.set(0, 0.01, 0.22);
  root.add(mesh);
  const contact = new GeckoGroundContact(root);
  mesh.position.y -= 0.006;
  root.updateMatrixWorld(true);
  expect(contact.update()).toBeGreaterThan(0.005);
  expect(new THREE.Box3().setFromObject(mesh).min.y).toBeCloseTo(0);
  contact.restore();
  expect(root.position.y).toBe(0);
});

it('무작위 목적지가 중앙~오른쪽 범위 전체에 분포하고 매번 이동 거리가 다르다', () => {
  const stops: number[] = [];
  for (const sample of [0.05, 0.25, 0.6, 1]) {
    const w = new WalkCycle(() => sample);
    w.configure(600, 34);
    advance(w, 6.8);
    for (let i = 0; i < 60 * 25 && w.pose.state !== 'waiting'; i++)
      w.update(1 / 60, true);
    stops.push(w.pose.x);
    expect(w.pose.x).toBeGreaterThanOrEqual(-600);
    expect(w.pose.x).toBeLessThanOrEqual(0);
  }
  expect(new Set(stops.map((x) => Math.round(x))).size).toBe(4);
  expect(Math.min(...stops)).toBeLessThan(-500);
  expect(Math.max(...stops)).toBeGreaterThan(-100);
});
