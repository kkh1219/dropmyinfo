import React from 'react';
import { api, Row, key, go } from '../api';
import { useData, Notice, Empty, Heading, Button, useAction } from '../ui';
export default function Processing() {
  const { data, error } = useData('/jobs'),
    { data: settings } = useData('/settings');
  const a = useAction();
  return (
    <>
      <Heading
        title="처리 현황"
        description="원본 저장 이후 추출·검색 준비·요약의 상태를 구분해 확인합니다."
        action={
          <Button
            disabled={!settings}
            onClick={() =>
              a.run(() =>
                api('/settings', 'PATCH', {
                  expected_version: settings?.version,
                  paused: !settings?.paused,
                }),
              )
            }
          >
            {settings?.paused ? '처리 재개' : '자동 처리 일시 정지'}
          </Button>
        }
      />
      {(error || a.error) && <Notice error>{error || a.error}</Notice>}
      <p className="field-help responsive-table-help">
        표는 좌우로 밀거나, 표 영역에 초점을 맞춘 뒤 방향키로 확인할 수
        있습니다.
      </p>
      <div
        className="panel table-scroll"
        role="region"
        aria-label="처리 작업 목록"
        tabIndex={0}
      >
        <table className="data-table">
          <thead>
            <tr>
              <th>작업</th>
              <th>단계</th>
              <th>상태</th>
              <th>오류·안내</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.map((j: Row) => (
              <tr key={j.id}>
                <td>
                  <button
                    onClick={() =>
                      j.document_id && go('/reader/' + j.document_id)
                    }
                  >
                    {j.document_id
                      ? j.document_id.slice(0, 8)
                      : j.id.slice(0, 8)}
                  </button>
                </td>
                <td>{j.stage}</td>
                <td>
                  <span className="tag">{j.state}</span>
                </td>
                <td>{j.error_code || '—'}</td>
                <td>
                  {!['READY', 'RUNNING', 'PENDING'].includes(j.state) && (
                    <Button
                      disabled={a.busy}
                      onClick={() =>
                        a.run(() =>
                          api('/jobs/' + j.id + '/retry', 'POST', {
                            expected_version: j.version,
                          }),
                        )
                      }
                    >
                      다시 시도
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data?.items.length && <Empty>처리할 자료가 없습니다.</Empty>}
      </div>
    </>
  );
}
