import { useState } from 'react';
import { useMotionEnabled, writeMotionEnabled } from './motion-settings';
export default function MascotMotionSettings() {
  const enabled = useMotionEnabled();
  const [error, setError] = useState('');
  return (
    <section className="panel stack" aria-label="캐릭터 설정">
      <h3>캐릭터</h3>
      <div className="setting-row">
        <span>캐릭터 동작</span>
        <button
          type="button"
          className="theme-switch"
          role="switch"
          aria-label="캐릭터 동작"
          aria-checked={enabled}
          onClick={() => {
            try {
              writeMotionEnabled(!enabled);
              setError('');
            } catch {
              setError(
                '캐릭터 설정을 저장하지 못했어요. 브라우저 저장 공간과 설정을 확인해 주세요.',
              );
            }
          }}
        >
          <span aria-hidden="true" />
          <span>{enabled ? '켜짐' : '꺼짐'}</span>
        </button>
      </div>
      <p className="muted">
        끄면 캐릭터를 정지 자세로 표시합니다. 자료 저장과 검색은 계속 사용할 수
        있어요.
      </p>
      <p className="micro muted">
        이 브라우저에 저장되며 다음에 접속해도 유지됩니다.
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
