import { createContext } from 'react';
import type { CaptureTarget, CaptureSignal } from './capture-motion';

export type HomeFeedback =
  | {
      kind: 'save';
      id: string;
      state: 'saving' | 'saved' | 'error' | 'canceled';
      target?: CaptureTarget;
      startedAt?: number;
    }
  | { kind: 'job'; id: string; state: string }
  | { kind: 'sync'; jobs: Record<string, string> }
  | { kind: 'reset' };
export type HomeMood =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'processing'
  | 'waiting'
  | 'error';
export type FeedbackState = {
  saves: Record<string, string>;
  jobs: Record<string, string>;
  mood: HomeMood;
  revision: number;
  source: 'save' | 'job';
  capture?: CaptureSignal;
};
export const initialFeedback: FeedbackState = {
  saves: {},
  jobs: {},
  mood: 'idle',
  revision: 0,
  source: 'save',
};
/** The default remains inert; authenticated, server-enabled hosts opt in. */
export const HomeFeedbackContext = createContext<(event: HomeFeedback) => void>(
  () => {},
);
export function feedbackReducer(
  state: FeedbackState,
  event: HomeFeedback,
): FeedbackState {
  if (event.kind === 'reset') return initialFeedback;
  if (event.kind === 'sync') {
    const next = {
      ...state,
      jobs: {},
      mood: (Object.keys(state.saves).length ? 'saving' : 'idle') as HomeMood,
      source: 'job' as const,
    };
    let result: FeedbackState = next;
    for (const [id, value] of Object.entries(event.jobs))
      if (!['READY', 'CANCELED', 'CANCELLED'].includes(value))
        result = feedbackReducer(result, { kind: 'job', id, state: value });
    return { ...result, revision: state.revision + 1 };
  }
  if (!event.id) return state;
  if (event.kind === 'job' && state.jobs[event.id] === event.state)
    return state;
  const saves = { ...state.saves },
    jobs = { ...state.jobs };
  let mood: HomeMood;
  let capture = state.capture;
  if (event.kind === 'save') {
    if (event.state !== 'saving' && !saves[event.id]) return state;
    if (event.state === 'saving') saves[event.id] = 'saving';
    else delete saves[event.id];
    mood = event.state === 'canceled' ? 'idle' : event.state;
    if (event.state === 'saving' && event.target)
      capture = {
        id: event.id,
        target: event.target,
        state: 'saving',
        startedAt: event.startedAt ?? 0,
      };
    else if (capture?.id === event.id)
      capture = { ...capture, state: event.state };
  } else {
    if (
      ![
        'PENDING',
        'RUNNING',
        'READY',
        'FAILED',
        'UNKNOWN',
        'WAITING_AUTH',
        'WAITING_LIMIT',
        'COST_POLICY_UNVERIFIED',
        'CANCELED',
      ].includes(event.state)
    )
      return state;
    jobs[event.id] = event.state;
    mood =
      event.state === 'READY'
        ? 'saved'
        : event.state === 'CANCELED'
          ? 'idle'
          : 'processing';
  }
  const values = Object.values(jobs);
  if (values.some((v) => ['FAILED', 'UNKNOWN'].includes(v))) mood = 'error';
  else if (
    values.some((v) =>
      ['WAITING_AUTH', 'WAITING_LIMIT', 'COST_POLICY_UNVERIFIED'].includes(v),
    )
  )
    mood = 'waiting';
  else if (values.some((v) => ['RUNNING', 'PENDING'].includes(v)))
    mood = 'processing';
  if (Object.keys(saves).length) mood = 'saving';
  else if (event.kind === 'save' && event.state === 'error') mood = 'error';
  return {
    saves,
    jobs,
    mood,
    revision: state.revision + 1,
    source: event.kind,
    capture,
  };
}
