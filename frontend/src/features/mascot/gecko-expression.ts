import type { HomeMood } from './home-feedback';

export type FacePose = {
  upper: number;
  lower: number;
  curve: number;
  slant: number;
  headRoll: number;
  headPitch: number;
};
export const NEUTRAL_FACE: FacePose = {
  upper: 0,
  lower: 0,
  curve: 0,
  slant: 0,
  headRoll: 0,
  headPitch: 0,
};
const profiles: Record<HomeMood, FacePose> = {
  idle: NEUTRAL_FACE,
  saving: {
    upper: 0.07,
    lower: 0.04,
    curve: 0.02,
    slant: 0,
    headRoll: 0,
    headPitch: 0.018,
  },
  processing: {
    upper: 0.2,
    lower: 0.06,
    curve: 0.03,
    slant: 0.035,
    headRoll: 0.04,
    headPitch: 0.008,
  },
  waiting: {
    upper: 0.14,
    lower: 0.11,
    curve: -0.025,
    slant: 0.065,
    headRoll: -0.035,
    headPitch: -0.012,
  },
  saved: {
    upper: 0.4,
    lower: 1.18,
    curve: -0.28,
    slant: 0,
    headRoll: 0.025,
    headPitch: 0.025,
  },
  error: {
    upper: 0.36,
    lower: 0.035,
    curve: 0.035,
    slant: 0.26,
    headRoll: -0.065,
    headPitch: -0.02,
  },
};
export function resolveExpressionMood(
  mood: HomeMood,
  capture?: { state: string; phase: string; carry: boolean },
): HomeMood {
  if (mood === 'error' || capture?.state === 'error') return 'error';
  if (!capture || capture.state === 'canceled') return mood;
  if (
    capture.state === 'saved' &&
    capture.phase === 'returning' &&
    capture.carry
  )
    return 'saved';
  return capture.phase === 'closing' ? mood : 'saving';
}
/** Same mood notifications do not restart a terminal reaction. */
export class ExpressionMotion {
  mood: HomeMood = 'idle';
  face = { ...NEUTRAL_FACE };
  private elapsed = 0;
  setMood(mood: HomeMood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.elapsed = 0;
  }
  update(delta: number, enabled: boolean, busy = false) {
    if (!enabled) {
      this.face = { ...NEUTRAL_FACE };
      this.elapsed = 10;
      return;
    }
    const dt = Number.isFinite(delta) ? Math.max(0, Math.min(0.1, delta)) : 0;
    this.elapsed += dt;
    const strength =
      this.mood === 'saved'
        ? Math.sin(Math.PI * Math.min(1, this.elapsed / 1.8))
        : 1;
    const profile = profiles[this.mood];
    const blend = 1 - Math.exp(-dt * 10);
    for (const key of Object.keys(this.face) as (keyof FacePose)[]) {
      const target = profile[key] * strength;
      this.face[key] += (target - this.face[key]) * blend;
    }
    if (busy) this.face.headRoll = this.face.headPitch = 0;
  }
}
/** A complete blink always closes at the same seam, regardless of expression. */
export function lidExpression(blink: number, face: FacePose, side: 'L' | 'R') {
  const t = Math.max(0, Math.min(1, blink));
  return {
    upper: face.upper * (1 - t) + t,
    lower: face.lower * (1 - t) + t,
    curve: face.curve * (1 - t) + 0.1 * t,
    slant: face.slant * (side === 'L' ? -1 : 1) * (1 - t) || 0,
  };
}
