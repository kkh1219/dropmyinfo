import { expect, it } from 'vitest';
import * as THREE from 'three';
import { AmbientClock, GeckoAmbientLife } from './gecko-ambient';

it('호흡은 천천히 변하고 동작 중 잦아들며 비활성에서는 원래 값이다', () => {
  const clock = new AmbientClock();
  for (let i = 0; i < 60; i++) clock.update(1 / 60, true);
  expect(clock.breath).toBeGreaterThan(0.3);
  expect(clock.breath).toBeLessThanOrEqual(1);
  for (let i = 0; i < 60; i++) clock.update(1 / 60, true, true);
  expect(Math.abs(clock.breath)).toBeLessThan(0.001);
  clock.update(1 / 60, false);
  expect(clock.breath).toBe(0);
  expect(clock.blink).toBe(0);
});

it('몇 초 간격으로 눈이 완전히 닫혔다 열리며 비활성 시간은 밀리지 않는다', () => {
  const clock = new AmbientClock();
  let max = 0,
    closed = 0,
    previous = 0;
  for (let i = 0; i < 720; i++) {
    clock.update(1 / 60, true);
    max = Math.max(max, clock.blink);
    if (clock.blink > 0.95 && previous <= 0.95) closed++;
    previous = clock.blink;
  }
  expect(max).toBeGreaterThan(0.99);
  expect(closed).toBeGreaterThanOrEqual(2);
  expect(closed).toBeLessThan(6);
  clock.update(100, false);
  clock.update(0, true);
  expect(clock.blink).toBe(0);
});

it('호흡을 반복해도 원본 관절·발·루트에 누적 변형이 없다', () => {
  const root = new THREE.Group(),
    spine = new THREE.Bone(),
    foot = new THREE.Bone();
  spine.name = 'mixamorigSpine2';
  root.add(spine, foot);
  spine.scale.set(2, 2, 2);
  const rest = spine.scale.clone();
  const layer = new GeckoAmbientLife(root, new Map([[spine.name, spine]]));
  for (let i = 0; i < 100; i++) {
    layer.restore();
    layer.update(1, 0);
  }
  expect(spine.scale.z).toBeGreaterThan(rest.z);
  expect(spine.scale.z).toBeLessThan(rest.z * 1.02);
  expect(foot.position.length()).toBe(0);
  expect(root.position.length()).toBe(0);
  layer.restore();
  expect(spine.scale.toArray()).toEqual(rest.toArray());
  layer.dispose();
});

it('눈꺼풀은 눈알 회전과 분리되어 머리에 붙고 닫힘 뒤 원래 표면을 돌려준다', () => {
  const root = new THREE.Group(),
    head = new THREE.Bone(),
    eye = new THREE.Bone();
  head.name = 'mixamorigHead';
  eye.name = 'EyeL';
  head.add(eye);
  root.add(head);
  eye.position.set(0.15, 0.2, 0.1);
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(0.12),
    new THREE.MeshBasicMaterial(),
  );
  globe.name = 'EyeL_1';
  globe.position.copy(eye.position);
  root.add(globe);
  root.updateMatrixWorld(true);
  const original = Array.from(globe.geometry.attributes.position.array),
    q = eye.quaternion.clone();
  const layer = new GeckoAmbientLife(
    root,
    new Map([
      [head.name, head],
      [eye.name, eye],
    ]),
  );
  expect(layer.lidCount).toBe(2);
  layer.update(0, 1);
  const lids = head.getObjectByName('BlinkLidsL')!;
  layer.setSkinColor('#85CECD');
  for (const mesh of lids.children as THREE.Mesh[])
    expect(
      (mesh.material as THREE.MeshStandardMaterial).color.getHexString(),
    ).toBe('85cecd');
  expect(lids.children.every((o) => o.visible)).toBe(true);
  const before = lids.getWorldPosition(new THREE.Vector3());
  eye.rotateY(0.4);
  root.updateMatrixWorld(true);
  expect(
    lids.getWorldPosition(new THREE.Vector3()).distanceTo(before),
  ).toBeLessThan(0.00001);
  head.rotateY(0.3);
  root.updateMatrixWorld(true);
  expect(
    lids.getWorldPosition(new THREE.Vector3()).distanceTo(before),
  ).toBeGreaterThan(0.01);
  layer.restore();
  layer.update(0, 0);
  expect(lids.children.every((o) => !o.visible)).toBe(true);
  expect(Array.from(globe.geometry.attributes.position.array)).toEqual(
    original,
  );
  expect(eye.quaternion.angleTo(q)).toBeCloseTo(0.4);
  layer.dispose();
  expect(head.getObjectByName('BlinkLidsL')).toBeUndefined();
});
