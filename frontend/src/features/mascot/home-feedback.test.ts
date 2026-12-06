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
