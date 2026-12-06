import type { HomeFeedback } from './home-feedback';
type JobEvent = { id: number; kind?: string; data?: Record<string, unknown> };
/** Snapshot before event replay, including every reconnect. Never persists content. */
export class JobFeedbackBridge {
  private cursor = 0;
  private generation = 0;
  private ready = false;
  private disposed = false;
  private pending: JobEvent[] = [];
  constructor(
    private send: (e: HomeFeedback) => void,
    private load: () => Promise<unknown>,
  ) {}
  async synchronize() {
    const generation = ++this.generation;
    this.ready = false;
    this.pending = [];
    try {
      const s = (await this.load()) as {
        enabled?: boolean;
        event_cursor?: number;
        jobs?: { id: string; state: string }[];
      };
      if (this.disposed || generation !== this.generation) return;
      if (s.enabled !== true) {
        this.send({ kind: 'sync', jobs: {} });
        return;
      }
      if (!Number.isSafeInteger(s.event_cursor) || !Array.isArray(s.jobs))
        throw Error('Invalid mascot snapshot');
      this.cursor = s.event_cursor!;
      this.send({
        kind: 'sync',
        jobs: Object.fromEntries(
          s.jobs
            .filter(
              (j) => typeof j.id === 'string' && typeof j.state === 'string',
            )
            .map((j) => [j.id, j.state]),
        ),
      });
      this.ready = true;
      const pending = this.pending;
      this.pending = [];
      for (const e of pending) this.receive(e);
    } catch {
      if (!this.disposed && generation === this.generation)
        this.send({ kind: 'sync', jobs: { connection: 'UNKNOWN' } });
    }
  }
  disconnected() {
    ++this.generation;
    this.ready = false;
    this.pending = [];
    if (!this.disposed)
      this.send({ kind: 'sync', jobs: { connection: 'UNKNOWN' } });
  }
  receive(e: JobEvent) {
    if (this.disposed || !Number.isSafeInteger(e.id) || e.id <= this.cursor)
      return;
    if (!this.ready) {
      if (this.pending.length < 1000) this.pending.push(e);
      return;
    }
    this.cursor = e.id;
    if (
      e.kind !== 'job.changed' ||
      !['SUMMARY', 'ANSWER', 'EDIT'].includes(String(e.data?.stage)) ||
      typeof e.data?.job_id !== 'string' ||
      typeof e.data.state !== 'string'
    )
      return;
    const state = e.data.state === 'CANCELLED' ? 'CANCELED' : e.data.state;
    this.send({ kind: 'job', id: e.data.job_id, state });
  }
  dispose() {
    this.disposed = true;
    this.pending = [];
    ++this.generation;
  }
}
