import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { api, setCSRF } from '../api';
import { Notice, useAction } from '../ui';
export default function Login({
  configured,
  done,
}: {
  configured: boolean;
  done: () => void;
}) {
  const [password, setPassword] = useState(''),
    [confirmation, setConfirmation] = useState(''),
    [bootstrap, setBootstrap] = useState('');
  const a = useAction();
  return (
    <form
      className="panel setup-card stack"
      onSubmit={(e) => {
        e.preventDefault();
        a.run(() =>
          api(configured ? '/session/login' : '/owner/setup', 'POST', {
            password,
            confirmation,
            bootstrap,
            label: navigator.platform,
          }),
        ).then((r) => {
          if (r) {
            setCSRF(r.csrf_token);
            done();
          }
        });
      }}
    >
      <div className="big-icon">
        <ShieldCheck />
      </div>
      <h1>{configured ? '나의 자료함 열기' : '나만의 자료함 시작하기'}</h1>
      <p className="muted">
        {configured
          ? '처음 등록한 소유자 비밀번호로 접속하세요. 모든 기기에서 같은 자료함을 사용합니다.'
          : '맥북에서 최초 설정 코드를 확인하고 비밀번호를 직접 등록하세요.'}
      </p>
      {!configured && (
        <label className="form-field">
          최초 설정 코드
          <input
            value={bootstrap}
            onChange={(e) => setBootstrap(e.target.value)}
            type="password"
            autoComplete="off"
            required
          />
        </label>
      )}
      <label className="form-field">
        비밀번호
        <input
          type="password"
          autoComplete={configured ? 'current-password' : 'new-password'}
          minLength={12}
          maxLength={128}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {!configured && (
        <label className="form-field">
          비밀번호 확인
          <input
            type="password"
            autoComplete="new-password"
            required
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
        </label>
      )}
      {a.error && <Notice error>{a.error}</Notice>}
      <button className="btn primary" disabled={a.busy}>
        {configured ? '자료함 열기' : '자료함 만들기'}
      </button>
    </form>
  );
}
