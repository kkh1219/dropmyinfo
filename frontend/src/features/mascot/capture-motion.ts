export type CaptureTarget = {
  kind: 'file' | 'text';
  x: number;
  y: number;
  count: number;
  anchor?: 'entry';
};
export type CaptureSignal = {
  id: string;
  target: CaptureTarget;
  state: 'saving' | 'saved' | 'error' | 'canceled';
  startedAt: number;
};
export function captureTarget(
  kind: CaptureTarget['kind'],
  x: number,
  y: number,
  width: number,
  height: number,
  count = 1,
): CaptureTarget | undefined {
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  )
    return;
  return {
    kind,
    x: Math.max(0, Math.min(1, x / width)),
    y: Math.max(0, Math.min(1, y / height)),
    count: Math.max(1, Math.floor(count)),
  };
}
const OPEN = 0.24,
  REACH = 0.96,
  CONTACT = 0.12,
  CLOSE = 0.3;
const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
type Flight = {
  signal: CaptureSignal;
  elapsed: number;
  returnAt?: number;
  returnFrom: number;
  returnDuration: number;
};
export class CaptureFlight {
  private current?: Flight;
  private queue: CaptureSignal[] = [];
  private finished = new Set<string>();
  private get reachAt() {
    // Restore the original two-frame launch for files; keep text collection gentle.
    return this.current?.signal.target.kind === 'file' ? OPEN + 2 / 30 : REACH;
  }
  receive(signal: CaptureSignal) {
    if (!signal.id || this.finished.has(signal.id)) return;
    if (this.current?.signal.id === signal.id) {
      this.current.signal = signal;
      this.scheduleReturn();
      return;
    }
    const queued = this.queue.findIndex((s) => s.id === signal.id);
    if (queued >= 0) {
      this.queue[queued] = signal;
      return;
    }
    if (signal.state === 'canceled') return;
    if (this.current) {
      this.queue.push(signal);
      return;
    }
    this.current = { signal, elapsed: 0, returnFrom: 1, returnDuration: 0.7 };
    this.scheduleReturn();
  }
  private extensionAt(time: number) {
    return smooth((time - OPEN) / (this.reachAt - OPEN));
  }
  private scheduleReturn() {
    const f = this.current;
    if (!f || f.signal.state === 'saving') return;
    if (f.signal.state === 'canceled') {
      this.cancel();
      return;
    }
    if (f.returnAt !== undefined) {
      if (f.signal.state === 'error')
        f.returnFrom = Math.min(f.returnFrom, this.snapshot()?.extension ?? 0);
      return;
    }
    f.returnAt =
      f.signal.state === 'saved'
        ? Math.max(f.elapsed, this.reachAt + CONTACT)
        : Math.max(OPEN, f.elapsed);
    f.returnFrom = this.extensionAt(f.returnAt);
    f.returnDuration = 0.35 + 0.35 * f.returnFrom;
  }
  advance(delta: number) {
    const f = this.current;
    if (!f || !Number.isFinite(delta) || delta < 0) return;
    f.elapsed += delta;
    if (
      f.returnAt !== undefined &&
      f.elapsed >= f.returnAt + f.returnDuration + CLOSE
    ) {
      this.finished.add(f.signal.id);
      if (this.finished.size > 64)
        this.finished.delete(this.finished.values().next().value!);
      this.current = undefined;
      const next = this.queue.shift();
      if (next) this.receive(next);
    }
  }
  cancel() {
    if (this.current) this.finished.add(this.current.signal.id);
    for (const s of this.queue) this.finished.add(s.id);
    this.current = undefined;
    this.queue = [];
  }
  get active() {
    return !!this.current;
  }
  snapshot() {
    const f = this.current;
    if (!f) return;
    const t = f.elapsed,
      returning = f.returnAt !== undefined && t >= f.returnAt;
    let phase = 'opening',
      extension = 0,
      mouthTime = 0.18 * smooth(t / OPEN),
      carry = false;
    if (returning) {
      const progress = (t - f.returnAt!) / f.returnDuration;
      phase = progress < 1 ? 'returning' : 'closing';
      extension = f.returnFrom * (1 - smooth(progress));
      carry = f.signal.state === 'saved' && phase === 'returning';
      const held = 0.18 + 0.12 * smooth((f.returnAt! - OPEN) / 0.2);
      mouthTime =
        phase === 'closing'
          ? held * (1 - smooth((t - f.returnAt! - f.returnDuration) / CLOSE))
          : held;
    } else if (t >= OPEN) {
      extension = this.extensionAt(t);
      phase = t < this.reachAt ? 'extending' : 'waiting';
      mouthTime = 0.18 + 0.12 * smooth((t - OPEN) / 0.2);
    }
    return {
      id: f.signal.id,
      target: f.signal.target,
      state: f.signal.state,
      phase,
      extension,
      mouthTime,
      carry,
    };
  }
}
export type Point = { x: number; y: number };
export function tonguePoint(
  origin: Point,
  target: Point,
  t: number,
  floor: number,
): Point {
  const dx = target.x - origin.x,
    dy = target.y - origin.y,
    length = Math.hypot(dx, dy);
  const a = {
    x: origin.x + dx * 0.16,
    y: Math.min(floor - 6, origin.y + Math.min(38, length * 0.12)),
  };
  const b = {
    x: target.x - dx * 0.12,
    y: Math.min(floor - 6, target.y + Math.min(60, length * 0.08)),
  };
  const v = 1 - t;
  return {
    x:
      v * v * v * origin.x +
      3 * v * v * t * a.x +
      3 * v * t * t * b.x +
      t * t * t * target.x,
    y:
      v * v * v * origin.y +
      3 * v * v * t * a.y +
      3 * v * t * t * b.y +
      t * t * t * target.y,
  };
}
