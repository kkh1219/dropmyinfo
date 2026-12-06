import { describe, expect, it } from 'vitest';
import {
  aimBlend,
  gazePose,
  pointerTarget,
  smoothTowards,
} from './gecko-motion';

describe('승인한 눈알을 사용하는 웹 시선과 혀 조준', () => {
  it('캔버스 중심과 모서리를 기기 크기에 관계없이 같은 목표로 변환한다', () => {
    expect(
      pointerTarget(210, 120, { left: 10, top: 20, width: 400, height: 200 }),
    ).toEqual({ x: 0, y: 0 });
    expect(
      pointerTarget(10, 20, { left: 10, top: 20, width: 400, height: 200 }),
    ).toEqual({ x: -1, y: 1 });
    expect(
      pointerTarget(Infinity, NaN, { left: 0, top: 0, width: 0, height: 0 }),
    ).toEqual({ x: 0, y: 0 });
  });
  it('눈은 기존 0.1라디안보다 넓게 움직이고 고개는 작게 따라간다', () => {
    const right = gazePose({ x: 1, y: 1 });
    const left = gazePose({ x: -1, y: -1 });
    expect(right.eyeYaw).toBeGreaterThan(0.2);
    expect(right.headYaw).toBeGreaterThan(0);
    expect(right.headYaw).toBeLessThan(0.22);
    expect(right.headPitch).toBeLessThan(0.15);
    expect(left.eyeYaw).toBeCloseTo(-right.eyeYaw);
    expect(gazePose({ x: 100, y: -100 })).toEqual(gazePose({ x: 1, y: -1 }));
    expect(gazePose({ x: NaN, y: Infinity })).toEqual(gazePose({ x: 0, y: 0 }));
  });
  it('화면 재생률이 달라도 따라오는 속도와 복귀가 같다', () => {
    let sixty = 0,
      thirty = 0;
    for (let i = 0; i < 60; i++) sixty = smoothTowards(sixty, 1, 1 / 60);
    for (let i = 0; i < 30; i++) thirty = smoothTowards(thirty, 1, 1 / 30);
    expect(sixty).toBeCloseTo(thirty, 8);
    expect(sixty).toBeGreaterThan(0.99);
    expect(smoothTowards(sixty, 0, 0.2)).toBeLessThan(sixty);
    expect(smoothTowards(0, 1, NaN)).toBe(0);
  });
  it('입 절반 전에는 혀의 방향을 꺾지 않고 열리는 동안 부드럽게 조준한다', () => {
    expect(aimBlend(0)).toBe(0);
    expect(aimBlend(0.48)).toBe(0);
    expect(aimBlend(0.49)).toBeLessThan(0.001);
    expect(aimBlend(0.7)).toBeGreaterThan(0.4);
    expect(aimBlend(0.85)).toBe(1);
  });
});
