import type { HomeWorkspace } from './useHomeWorkspace';
import './save-recovery.css';
export default function SaveRecovery({
  workspace: w,
}: {
  workspace: HomeWorkspace;
}) {
  const pending = w.pendingSaves.filter(
    (r) => r.status === 'unknown' || !w.a.busy,
  );
  if (!pending.length) return null;
  return (
    <section
      className="save-recovery"
      aria-label="저장 결과 확인"
      aria-busy={w.a.busy}
    >
      <p role="status">
        {w.a.busy
          ? '저장 요청을 처리하고 있어요. 완료 응답을 기다려 주세요.'
          : '완료 응답을 받지 못했어요. 같은 요청으로 다시 확인하면 중복 저장을 막을 수 있어요.'}
      </p>
      <ul>
        {pending.map((r) => (
          <li key={r.id}>
            <p className="save-recovery-preview">
              {r.kind === 'file'
                ? r.name
                : Array.from(r.content).slice(0, 120).join('') +
                  (r.content.length > 120 ? '…' : '')}
            </p>
            <span>이 요청의 AI 사용: {r.allowed ? '허용' : '제외'}</span>
            {r.kind === 'file' && (
              <span>새로고침했다면 같은 파일 한 개를 다시 선택해 주세요.</span>
            )}
            <button
              type="button"
              className="btn"
              disabled={w.a.busy}
              onClick={() => w.retrySave(r.id)}
            >
              {r.kind === 'file'
                ? '파일 저장 결과 다시 확인'
                : '저장 결과 다시 확인'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
