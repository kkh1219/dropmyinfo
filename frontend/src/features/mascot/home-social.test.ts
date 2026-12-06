import { expect, it } from 'vitest';
import { HomeSocialMotion } from './home-social';
const idle = { enabled: true, editing: false, busy: false };
it('첫 진입과 복귀에 한 번만 인사하고 입력/저장 뒤 대기 중인 인사를 몰아서 하지 않는다', () => {
  const s = new HomeSocialMotion();
  expect(s.update(0, idle).wave).toBe(true);
  expect(s.update(1, idle).wave).toBe(false);
  s.requestGreeting();
  expect(s.update(0, { ...idle, busy: true }).wave).toBe(false);
  expect(s.update(0, idle).wave).toBe(true);
  s.requestGreeting();
  s.update(1, { ...idle, editing: true });
  expect(s.update(1, idle).wave).toBe(false);
  s.suspend();
  s.requestGreeting();
  expect(s.update(0, idle).wave).toBe(true);
  expect(s.update(0, idle).wave).toBe(false);
});
it('입력 시작 후 15초 간격으로 부드럽게 갸웃하고 입력 변경으로 타이머를 초기화하지 않는다', () => {
  const s = new HomeSocialMotion();
  const input = { ...idle, editing: true };
  s.update(0, input);
  expect(s.update(14.9, input).roll).toBe(0);
  expect(s.update(0.6, input).roll).toBeGreaterThan(0.05);
  expect(s.update(2, input).roll).toBe(0);
  expect(s.update(12.4, input).roll).toBe(0);
  expect(s.update(0.6, input).roll).toBeLessThan(-0.05);
});
it('숨김/비활성/입력 종료는 입력 시간을 초기화하고 바쁜 동안 놓친 갸웃을 재생하지 않는다', () => {
  const s = new HomeSocialMotion(),
    input = { ...idle, editing: true };
  s.update(14, input);
  expect(s.update(2, { ...input, busy: true }).roll).toBe(0);
  expect(s.update(0, input).roll).toBe(0);
  s.suspend();
  expect(s.update(14, input).roll).toBe(0);
  s.update(0, idle);
  expect(s.update(14, input).roll).toBe(0);
  expect(s.update(1, { ...input, enabled: false })).toEqual({
    wave: false,
    roll: 0,
  });
  expect(s.update(14, input).roll).toBe(0);
});

it('실제 처리 완료 인사가 진입/복귀 인사도 대신하면 연달아 두 번 흔들지 않는다', () => {
  const s = new HomeSocialMotion();
  s.update(1, { enabled: true, editing: false, busy: true });
  s.acknowledgeGreeting();
  expect(s.update(1, { enabled: true, editing: false, busy: false }).wave).toBe(
    false,
  );
});
