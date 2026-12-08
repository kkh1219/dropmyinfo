import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { api, Row, key } from '../api';
import { useData, Notice, Empty, Heading, Button, useAction } from '../ui';
export default function Backups() {
  const { data, error } = useData('/backups');
  const [restore, setRestore] = useState<Row | null>(null),
    [password, setPassword] = useState('');
  const a = useAction();
  return (
    <>
      <Heading
        title="백업과 복원"
        description="원본·메모·검색 데이터·관계를 하나의 검증된 ZIP으로 보관합니다."
        action={
          <Button
            primary
            disabled={a.busy}
            onClick={() =>
              a.run(
                () => api('/backups', 'POST', {}),
                '백업 작업을 시작했습니다.',
              )
            }
          >
            전체 백업 만들기
          </Button>
        }
      />
      <div className="settings-grid">
        <section className="panel stack">
          <h3>전체 백업</h3>
          <a className="btn" href="/api/v1/exports/metadata">
            메타데이터 JSON 내보내기 · 원본 제외
          </a>
          {!data && !error && (
            <Notice>
              <span role="status">백업 목록을 불러오고 있습니다.</span>
            </Notice>
          )}
          {error && <Notice error>{error}</Notice>}
          {data?.items.map((b: Row) => (
            <div className="setting-row" key={b.id}>
              <div>
                <strong>{b.created_at.slice(0, 16).replace('T', ' ')}</strong>
                <p>
                  {b.state} · {b.document_count ?? '—'}개 자료 ·{' '}
                  {b.size
                    ? (b.size / 1024 / 1024).toFixed(1) + ' MB'
                    : '준비 중'}
                </p>
              </div>
              {b.state === 'READY' && (
                <a
                  href={'/api/v1/backups/' + b.id + '/download'}
                  className="btn"
                >
                  <Download />
                  다운로드
                </a>
              )}
            </div>
          ))}
          {data && !error && !data.items.length && (
            <Empty>아직 생성된 백업이 없습니다.</Empty>
          )}
        </section>
        <section className="panel stack">
          <h3>백업에서 복원</h3>
          <p className="muted">
            전체 ZIP 파일의 해시·원본·참조 관계를 검사한 뒤 복원합니다. 현재
            자료함의 복구용 백업을 먼저 생성합니다. 복원 완료 후 모든 기기에서
            다시 로그인합니다.
          </p>
          <input
            type="file"
            accept=".zip"
            aria-label="전체 백업 파일"
            disabled={a.busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setRestore(null);
                setPassword('');
                const fd = new FormData();
                fd.set('file', f);
                a.run(() => api('/restores/validate', 'POST', fd)).then((r) => {
                  if (r) setRestore(r);
                });
              }
            }}
          />
          {restore && (
            <>
              <Notice>
                검증 완료 · 자료 {restore.document_count}개 · 메모{' '}
                {restore.annotation_count}개
              </Notice>
              <label className="form-field">
                현재 비밀번호
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <Button
                disabled={a.busy || !password}
                onClick={() => {
                  if (
                    confirm(
                      '같은 자료함을 사용하는 모든 기기에 반영됩니다. 검증한 백업으로 복원할까요?',
                    )
                  )
                    a.run(() =>
                      api('/restores/' + restore.id + '/intent', 'POST', {
                        nonce: restore.nonce,
                        password,
                      }),
                    ).then((r) => {
                      if (r)
                        window.open(r.url, '_blank', 'noopener,noreferrer');
                    });
                }}
              >
                맥북에서 복원 최종 확인
              </Button>
            </>
          )}
          <p className="micro muted">
            계정 비밀번호·세션·ChatGPT 인증 정보는 백업에 포함하지 않습니다.
          </p>
        </section>
      </div>
      {a.error && <Notice error>{a.error}</Notice>}
    </>
  );
}
