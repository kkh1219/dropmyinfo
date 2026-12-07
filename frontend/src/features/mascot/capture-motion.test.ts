import { expect, it } from 'vitest';
import {
  CaptureFlight,
  captureTarget,
  type CaptureSignal,
} from './capture-motion';
const signal = (
  id = 'a',
  state: CaptureSignal['state'] = 'saving',
): CaptureSignal => ({
  id,
  state,
  startedAt: 1,
  target: captureTarget('file', 300, 200, 1000, 800, 2)!,
});
it('드롭한 좌표와 수량을 정규화하며 잘못된 표시 크기에서는 동작을 만들지 않는다', () => {
  expect(captureTarget('file', 300, 200, 1000, 800, 2)).toEqual({
    kind: 'file',
    x: 0.3,
    y: 0.25,
    count: 2,
  });
  expect(captureTarget('text', NaN, 0, 100, 100)).toBeUndefined();
});
it('저장 확정 전에는 목표 지점에서 기다리고 자료를 가져오지 않는다', () => {
  const f = new CaptureFlight();
  f.receive(signal());
  f.advance(2);
  const wait = f.snapshot()!;
  expect(wait.phase).toBe('waiting');
  expect(wait.extension).toBe(1);
  expect(wait.carry).toBe(false);
  f.receive(signal('a', 'saved'));
  f.advance(0.2);
  expect(f.snapshot()!.carry).toBe(true);
  expect(f.snapshot()!.extension).toBeLessThan(1);
  f.advance(2);
  expect(f.active).toBe(false);
});
it('빠른 저장 응답도 먼저 목표까지 뻗고 실패·취소는 자료를 가져오지 않는다', () => {
  const f = new CaptureFlight();
  f.receive(signal('a', 'saved'));
  f.advance(0.28);
  expect(f.snapshot()!.phase).toBe('extending');
  expect(f.snapshot()!.carry).toBe(false);
  f.receive(signal('a', 'error'));
  f.advance(0.1);
  expect(f.snapshot()!.carry).toBe(false);
  f.cancel();
  expect(f.active).toBe(false);
});
it('중복 응답은 재시작하지 않고 다음 자료는 별도의 좌표를 유지한다', () => {
  const f = new CaptureFlight();
  f.receive(signal('a', 'saved'));
  f.advance(0.6);
  const amount = f.snapshot()!.extension;
  f.receive(signal('a', 'saved'));
  expect(f.snapshot()!.extension).toBe(amount);
  f.receive({
    ...signal('b', 'saved'),
    target: captureTarget('text', 500, 100, 1000, 800)!,
  });
  f.advance(3);
  expect(f.snapshot()!.id).toBe('b');
  expect(f.snapshot()!.target.x).toBe(0.5);
});
it('혀가 입 절반부터 나오고 입 닫기로 전환할 때 타이밍이 튀지 않는다', () => {
  const f = new CaptureFlight();
  f.receive(signal('a', 'saved'));
  let previous = 0,
    maxStep = 0;
  for (let i = 0; i < 150; i++) {
    f.advance(1 / 60);
    const s = f.snapshot();
    if (!s) break;
    maxStep = Math.max(maxStep, Math.abs(s.mouthTime - previous));
    previous = s.mouthTime;
    if (i < 12) expect(s.extension).toBe(0);
  }
  expect(maxStep).toBeLessThan(0.04);
  expect(f.active).toBe(false);
});
it('파일 수거는 입이 열린 뒤 예전 발사 속도로 목표에 닿고 저장 확정까지 기다린다', () => {
  const f = new CaptureFlight();
  f.receive(signal());
  f.advance(0.24);
  expect(f.snapshot()!.extension).toBe(0);
  f.advance(0.07);
  expect(f.snapshot()!.phase).toBe('waiting');
  expect(f.snapshot()!.extension).toBe(1);
  expect(f.snapshot()!.carry).toBe(false);
});
it('텍스트 수거는 기존의 부드러운 발사 속도를 유지한다', () => {
  const f = new CaptureFlight();
  f.receive({
    ...signal(),
    target: captureTarget('text', 500, 100, 1000, 800)!,
  });
  f.advance(0.31);
  expect(f.snapshot()!.phase).toBe('extending');
  expect(f.snapshot()!.extension).toBeLessThan(0.1);
  f.advance(0.65);
  expect(f.snapshot()!.extension).toBe(1);
});
