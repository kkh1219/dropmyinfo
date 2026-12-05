import React, { useEffect, useState } from 'react';
import { api, Row, key, go } from '../api';
import { useData, Notice, Heading, Button, useAction } from '../ui';
import { settingsNavigation } from '../screenRegistry';
export default function Settings() {
  const { data: s } = useData('/settings'),
    { data: health } = useData('/health'),
    { data: sessions } = useData('/sessions');
  const [dark, setDark] = useState(
    localStorage.getItem('dropmyinfo:dark') === 'true',
  );
  const a = useAction();
  useEffect(() => {
    document.body.classList.toggle('dark', dark);
    localStorage.setItem('dropmyinfo:dark', String(dark));
  }, [dark]);
  const update = (body: Row) =>
    a.run(() =>
      api('/settings', 'PATCH', { ...body, expected_version: s?.version }),
    );
  return (
    <>
      <Heading
        title="설정"
        description="한 사람, 하나의 자료함을 위한 운영 설정입니다."
      />
      <div className="settings-grid">
        <section className="panel">
          <h3>자료함</h3>
          <label className="setting-row">
            <span>기본 외부 AI 사용 허용</span>
            <input
              type="checkbox"
              checked={s?.allow_ai || false}
              onChange={(e) => update({ allow_ai: e.target.checked })}
            />
          </label>
          <label className="setting-row">
            <span>자동 처리 일시 정지</span>
            <input
              type="checkbox"
              checked={s?.paused || false}
              onChange={(e) => update({ paused: e.target.checked })}
            />
          </label>
          <label className="setting-row">
            <span>파일 제한 (MiB)</span>
            <input
              className="field small"
              type="number"
              min={1}
              max={200}
              value={s?.file_limit_mib || 200}
              onChange={(e) =>
                update({ file_limit_mib: Number(e.target.value) })
              }
            />
          </label>
          <label className="setting-row">
            <span>매일 백업 시각 (한국 시간)</span>
            <select
              className="field fit"
              value={s?.backup_hour ?? 3}
              onChange={(e) => update({ backup_hour: Number(e.target.value) })}
            >
              {Array.from({ length: 24 }, (_, i) => (
                <option key={i} value={i}>
                  {i}시
                </option>
              ))}
            </select>
          </label>
          <label className="setting-row">
            <span>백업 보관 개수</span>
            <select
              className="field fit"
              value={s?.backup_retention ?? 7}
              onChange={(e) =>
                update({ backup_retention: Number(e.target.value) })
              }
            >
              {[3, 7, 14, 30].map((i) => (
                <option key={i} value={i}>
                  {i}개
                </option>
              ))}
            </select>
          </label>
          <label className="setting-row">
            <span>이 기기의 어두운 화면</span>
            <input
              type="checkbox"
              checked={dark}
              onChange={(e) => setDark(e.target.checked)}
            />
          </label>
          <p className="micro muted">
            서버가 실행되어 있을 때 자동 백업합니다. Docker 볼륨과 같은 디스크의
            백업만으로는 디스크 고장에 대비할 수 없으므로 ZIP을 별도 기기로
            복사하세요.
          </p>
        </section>
        <section className="panel stack">
          <h3>서버 상태</h3>
          <a className="btn" href="/api/v1/exports/diagnostics">
            본문 없는 진단 정보 다운로드
          </a>
          <p>데이터베이스 · {health?.database}</p>
          <p>
            로컬 의미 검색 ·{' '}
            {health?.embedding?.ready
              ? '준비됨'
              : '모델 설치 필요 · 본문 검색 사용 중'}
          </p>
          <p>AI · {health?.ai?.state}</p>
          <h3>접속 기기</h3>
          {sessions?.items.map((s: Row) => (
            <div className="setting-row" key={s.id}>
              <div>
                <strong>{s.label}</strong>
                <p className="micro">만료 {s.expires_at.slice(0, 10)}</p>
              </div>
              <Button
                onClick={() => a.run(() => api('/sessions/' + s.id, 'DELETE'))}
              >
                접속 해제
              </Button>
            </div>
          ))}
          <Button onClick={() => go('/ai')}>ChatGPT 연결 관리</Button>
        </section>
        <section className="panel stack settings-tools" aria-label="관리 도구">
          <h3>관리 도구</h3>
          <p className="muted">필요할 때 확인하는 자료함 관리 기능입니다.</p>
          <div className="settings-tool-links">
            {settingsNavigation.map((tool) => (
              <button
                className="settings-tool-link"
                key={tool.id}
                onClick={() => go('/' + tool.id)}
              >
                <strong>{tool.title}</strong>
                <span>{tool.description}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      {a.error && <Notice error>{a.error}</Notice>}
    </>
  );
}
