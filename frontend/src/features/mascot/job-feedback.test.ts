import { expect, it } from 'vitest';
import { JobFeedbackBridge } from './job-feedback';
const event = (id: number, state: string) => ({
  id,
  kind: 'job.changed',
  data: { job_id: 'a', stage: 'SUMMARY', state },
});
it('스냅샷 이전 완료는 재생하지 않고 새 완료와 재접속 중 중복을 구분한다', async () => {
  const sent: unknown[] = [];
  let resolve!: (v: unknown) => void;
  const bridge = new JobFeedbackBridge(
    (e) => sent.push(e),
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const sync = bridge.synchronize();
  bridge.receive(event(4, 'READY'));
  bridge.receive(event(6, 'RUNNING'));
  resolve({
    enabled: true,
    event_cursor: 5,
    jobs: [{ id: 'a', state: 'PENDING' }],
  });
  await sync;
  expect(sent).toEqual([
    { kind: 'sync', jobs: { a: 'PENDING' } },
    { kind: 'job', id: 'a', state: 'RUNNING' },
  ]);
  bridge.receive(event(7, 'READY'));
  bridge.receive(event(7, 'READY'));
  expect(sent.filter((e: any) => e.state === 'READY')).toHaveLength(1);
  const reconnect = bridge.synchronize();
  bridge.receive(event(8, 'READY'));
  resolve({ enabled: true, event_cursor: 9, jobs: [] });
  await reconnect;
  expect(sent.filter((e: any) => e.state === 'READY')).toHaveLength(1);
});
it('연결 오류/해제 후 늦은 응답과 잘못된 알림은 성공 동작을 만들지 않는다', async () => {
  const sent: unknown[] = [];
  let resolve!: (v: unknown) => void;
  const b = new JobFeedbackBridge(
    (e) => sent.push(e),
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const sync = b.synchronize();
  b.dispose();
  resolve({ enabled: true, event_cursor: 4, jobs: [] });
  await sync;
  b.receive(event(5, 'READY'));
  expect(sent).toEqual([]);
  const f = new JobFeedbackBridge(
    (e) => sent.push(e),
    async () => {
      throw Error('offline');
    },
  );
  await f.synchronize();
  f.receive(event(8, 'READY'));
  expect(sent).toEqual([{ kind: 'sync', jobs: { connection: 'UNKNOWN' } }]);
});
it('서버 비활성은 처리 상태를 비우고 모든 후속 알림을 차단한다', async () => {
  const sent: unknown[] = [];
  const b = new JobFeedbackBridge(
    (e) => sent.push(e),
    async () => ({ enabled: false, event_cursor: 4, jobs: [] }),
  );
  await b.synchronize();
  b.receive(event(5, 'READY'));
  expect(sent).toEqual([{ kind: 'sync', jobs: {} }]);
});
