import { expect, it } from 'vitest';
import {
  feedbackReducer as reduce,
  initialFeedback as start,
} from './home-feedback';
it('does not celebrate until storage confirms; a late response cannot replace a newer save', () => {
  const a = reduce(start, { kind: 'save', id: 'a', state: 'saving' });
  expect(a.mood).toBe('saving');
  expect(reduce(a, { kind: 'save', id: 'unknown', state: 'saved' })).toBe(a);
  const b = reduce(a, { kind: 'save', id: 'b', state: 'saving' });
  const late = reduce(b, { kind: 'save', id: 'a', state: 'saved' });
  expect(late.mood).toBe('saving');
  expect(reduce(late, { kind: 'save', id: 'b', state: 'error' }).mood).toBe(
    'error',
  );
});
it('tracks concurrent jobs and blocks unknown, waiting and failed states from success', () => {
  let s = reduce(start, { kind: 'job', id: 'a', state: 'RUNNING' });
  s = reduce(s, { kind: 'job', id: 'b', state: 'RUNNING' });
  expect(reduce(s, { kind: 'job', id: 'a', state: 'READY' }).mood).toBe(
    'processing',
  );
  expect(reduce(s, { kind: 'job', id: 'a', state: 'FAILED' }).mood).toBe(
    'error',
  );
  expect(
    reduce(start, { kind: 'job', id: 'x', state: 'COST_POLICY_UNVERIFIED' })
      .mood,
  ).toBe('waiting');
  expect(reduce(start, { kind: 'job', id: 'x', state: 'UNRECOGNIZED' })).toBe(
    start,
  );
  expect(reduce(start, { kind: 'job', id: '', state: 'READY' })).toBe(start);
});
it('처리 알림이 끼어도 드롭 목표를 유지하고 원본 저장 결과만 수거 상태에 연결한다', () => {
  const target = { kind: 'file' as const, x: 0.3, y: 0.4, count: 2 };
  const saving = reduce(start, {
    kind: 'save',
    id: 'a',
    state: 'saving',
    target,
    startedAt: 100,
  });
  const job = reduce(saving, { kind: 'job', id: 'job-a', state: 'RUNNING' });
  expect(job.capture).toBe(saving.capture);
  const done = reduce(job, { kind: 'save', id: 'a', state: 'saved' });
  expect(done.mood).toBe('processing');
  expect(done.capture).toEqual({
    id: 'a',
    state: 'saved',
    startedAt: 100,
    target,
  });
  const canceled = reduce(saving, { kind: 'save', id: 'a', state: 'canceled' });
  expect(canceled.capture?.state).toBe('canceled');
});

it('진행 상태 초기화는 완료 반응을 만들지 않고 같은 완료를 반복하지 않는다', () => {
  const s = reduce(start, { kind: 'sync', jobs: { a: 'RUNNING' } });
  expect(s.mood).toBe('processing');
  const done = reduce(s, { kind: 'job', id: 'a', state: 'READY' });
  expect(reduce(done, { kind: 'job', id: 'a', state: 'READY' })).toBe(done);
  expect(reduce(done, { kind: 'sync', jobs: {} }).mood).toBe('idle');
  expect(reduce(done, { kind: 'reset' })).toEqual(start);
});
