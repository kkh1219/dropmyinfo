import { expect, it } from 'vitest';
import * as THREE from 'three';
import { GeckoScreenGaze } from './gecko-screen-gaze';
import { gazePose } from './gecko-motion';
function fixture() {
  const root = new THREE.Group(),
    head = new THREE.Bone(),
    left = new THREE.Bone(),
    right = new THREE.Bone();
  root.position.set(0.6, -0.4, 0);
  root.add(head);
  head.add(left, right);
  left.position.set(-0.1, 0.15, 0);
  right.position.set(0.1, 0.15, 0);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  camera.position.z = 3;
  camera.lookAt(0, 0, 0);
  const gaze = new GeckoScreenGaze(
    root,
    new Map([
      ['mixamorigHead', head],
      ['EyeL', left],
      ['EyeR', right],
    ]),
    camera,
  );
  return {
    root,
    head,
    gaze,
    rect: { left: 100, top: 50, width: 1000, height: 800 },
  };
}
it('화면 중앙이 아니라 실제 눈 사이의 화면 위치가 정면 기준이다', () => {
  const { gaze, rect } = fixture();
  const { origin } = gaze.sample(rect);
  expect(origin.x).toBeCloseTo(900);
  expect(origin.y).toBeCloseTo(550);
  gaze.setPointer(origin.x, origin.y);
  expect(gaze.sample(rect).target).toEqual({ x: 0, y: 0 });
  gaze.setPointer(rect.left + rect.width / 2, rect.top + rect.height / 2);
  expect(gaze.sample(rect).target.x).toBeLessThan(-0.5);
});
it('기준점 양쪽·위아래를 대칭으로 추적하고 먼 포인터는 안전 범위로 제한한다', () => {
  const { gaze, rect } = fixture();
  const { origin, radius } = gaze.sample(rect);
  gaze.setPointer(origin.x + radius * 0.4, origin.y - radius * 0.25);
  const a = gaze.sample(rect).target;
  gaze.setPointer(origin.x - radius * 0.4, origin.y + radius * 0.25);
  const b = gaze.sample(rect).target;
  expect(a.x).toBeGreaterThan(0.35);
  expect(a.x).toBeLessThan(0.4);
  expect(a.y).toBeGreaterThan(0.23);
  expect(a.y).toBeLessThan(0.25);
  expect(b.x).toBeCloseTo(-a.x);
  expect(b.y).toBeCloseTo(-a.y);
  gaze.setPointer(origin.x + 1e6, origin.y + 1e6);
  expect(gaze.sample(rect).target).toEqual({ x: 1, y: -1 });
});
it('고개 자체의 시선 회전은 기준점을 흔들지 않고 몸 이동·레이아웃 변화는 반영한다', () => {
  const { root, head, gaze, rect } = fixture();
  const { origin } = gaze.sample(rect);
  gaze.setPointer(origin.x, origin.y);
  head.rotation.y = 0.3;
  expect(gaze.sample(rect).origin).toEqual(origin);
  root.position.x += 0.2;
  expect(gaze.sample(rect).origin.x).toBeCloseTo(origin.x + 100);
  expect(gaze.sample(rect).target.x).toBeLessThan(0);
  expect(gaze.sample({ ...rect, left: 200 }).origin.x).toBeCloseTo(
    origin.x + 200,
  );
});
it('리사이즈 후 새 얼굴 위치를 사용하고 포인터 해제·잘못된 크기는 중립이다', () => {
  const { gaze, rect } = fixture();
  const resized = { ...rect, width: 400, height: 300 };
  const { origin, radius } = gaze.sample(resized);
  gaze.setPointer(origin.x + radius * 0.5, origin.y);
  expect(gaze.sample(resized).target.x).toBeGreaterThan(0.45);
  expect(gaze.sample(resized).target.x).toBeLessThan(0.5);
  gaze.clear();
  expect(gaze.sample(resized).target).toEqual({ x: 0, y: 0 });
  gaze.setPointer(NaN, 1);
  expect(gaze.hasPointer).toBe(false);
  expect(gaze.sample({ ...rect, width: 0 }).target).toEqual({ x: 0, y: 0 });
});
it('페이지 중앙부터 먼 왼쪽까지 고개가 같은 각도로 고정되지 않는다', () => {
  const { gaze, rect } = fixture();
  const { origin } = gaze.sample(rect);
  gaze.setPointer(600, origin.y);
  const center = gaze.sample(rect);
  gaze.setPointer(110, origin.y);
  const far = gaze.sample(rect);
  const a = gazePose(center.target, center.headTarget),
    b = gazePose(far.target, far.headTarget);
  expect(b.headYaw).toBeLessThan(a.headYaw - 0.1);
  expect(Math.abs(b.headYaw)).toBeLessThan(0.53);
});
