import { expect, it } from 'vitest';
import { tongueMotion, gazeAngles } from './motion';
it('혀는 준비 후 빠르게 뻗었다가 회수하고 완료되면 사라진다', () => {
  expect(tongueMotion(0).extension).toBe(0);
  expect(tongueMotion(0.08).extension).toBe(0);
  expect(tongueMotion(0.16).extension).toBeCloseTo(1);
  expect(tongueMotion(0.22).extension).toBeLessThan(1);
  expect(tongueMotion(0.3).extension).toBe(0);
  expect(tongueMotion(0.5).done).toBe(true);
  expect(tongueMotion(0.16).jaw).toBeGreaterThan(0.2);
  expect(tongueMotion(0.5).jaw).toBe(0);
});
it('불완전한 좌표와 화면 밖 좌표가 눈을 과하게 회전시키지 않는다', () => {
  expect(gazeAngles(NaN, Infinity)).toEqual({ yaw: 0, pitch: 0 });
  const v = gazeAngles(100, -100);
  expect(Math.abs(v.yaw)).toBeLessThanOrEqual(0.1);
  expect(Math.abs(v.pitch)).toBeLessThanOrEqual(0.07);
});
