import { expect, it } from 'vitest';
import {
  ExpressionMotion,
  resolveExpressionMood,
  lidExpression,
} from './gecko-expression';
const advance = (m: ExpressionMotion, seconds: number, busy = false) => {
  for (let i = 0; i < seconds * 60; i++) m.update(1 / 60, true, busy);
};
it('수거 중에는 저장 확인 뒤에도 목표 도착을 기다리고 회수 때만 기뻐한다', () => {
  expect(
    resolveExpressionMood('saved', {
      state: 'saved',
      phase: 'extending',
      carry: false,
    }),
  ).toBe('saving');
  expect(
    resolveExpressionMood('processing', {
      state: 'saved',
      phase: 'returning',
      carry: true,
    }),
  ).toBe('saved');
  expect(
    resolveExpressionMood('error', {
      state: 'saved',
      phase: 'returning',
      carry: true,
    }),
  ).toBe('error');
});
it('성공은 한 번 짧게 반응하고 같은 상태 재알림으로 반복하지 않는다', () => {
  const m = new ExpressionMotion();
  m.setMood('saved');
  advance(m, 0.5);
  expect(m.face.lower).toBeGreaterThan(0.4);
  advance(m, 4);
  m.setMood('saved');
  advance(m, 0.5);
  expect(m.face.lower).toBeLessThan(0.01);
});
it('집중·생각·대기·곤란한 표정이 다르고 부드럽게 전환된다', () => {
  const m = new ExpressionMotion();
  const rows = [];
  for (const mood of ['saving', 'processing', 'waiting', 'error'] as const) {
    m.setMood(mood);
    advance(m, 0.7);
    rows.push({ ...m.face });
  }
  expect(new Set(rows.map((x) => JSON.stringify(x))).size).toBe(4);
  expect(rows[3].slant).toBeGreaterThan(0.12);
  const before = m.face.lower;
  m.setMood('saved');
  m.update(1 / 60, true);
  expect(Math.abs(m.face.lower - before)).toBeLessThan(0.15);
});
it('중단·동작 줄이기는 중립으로 돌아가며 재개 시 오래된 성공을 반복하지 않는다', () => {
  const m = new ExpressionMotion();
  m.setMood('saved');
  advance(m, 0.5);
  m.update(0, false);
  expect(Object.values(m.face).every((x) => x === 0)).toBe(true);
  advance(m, 0.3);
  expect(m.face.lower).toBeLessThan(0.01);
});
it('혀나 기존 포즈 중 표정이 고개 조준을 움직이지 않고 눈 표정은 유지한다', () => {
  const m = new ExpressionMotion();
  m.setMood('error');
  advance(m, 0.8, true);
  expect(m.face.headRoll).toBe(0);
  expect(m.face.headPitch).toBe(0);
  expect(m.face.slant).toBeGreaterThan(0.12);
});

it('어떤 표정에서도 완전한 깜빡임은 같은 경계에서 닫히고 좌우 기울기는 대칭이다', () => {
  const m = new ExpressionMotion();
  m.setMood('error');
  advance(m, 0.8);
  expect(lidExpression(1, m.face, 'L')).toEqual({
    upper: 1,
    lower: 1,
    curve: 0.1,
    slant: 0,
  });
  expect(lidExpression(0, m.face, 'L').slant).toBe(
    -lidExpression(0, m.face, 'R').slant,
  );
});
