import React from 'react';
import { api, Row, key } from '../api';
import { useData, Notice, Empty, Heading, Button, useAction } from '../ui';
export default function Trash() {
  const { data } = useData('/documents?trash=true&limit=200');
  const a = useAction();
  return (
    <>
      <Heading
        title="휴지통"
        description="휴지통의 자료는 검색과 AI 질문에서 제외됩니다."
      />
      {a.error && <Notice error>{a.error}</Notice>}
      <div className="panel stack">
        {data?.items.map((d: Row) => (
          <div className="setting-row" key={d.id}>
            <div className="grow">
              <strong>{d.title}</strong>
              <p>{d.deleted_at.slice(0, 10)} 이동</p>
            </div>
            <Button
              disabled={a.busy}
              onClick={() =>
                a.run(
                  () =>
                    api('/documents/' + d.id + '/restore', 'POST', {
                      expected_version: d.version,
                    }),
                  '자료를 복원했습니다.',
                )
              }
            >
              복원
            </Button>
            <Button
              disabled={a.busy}
              onClick={() => {
                if (
                  confirm(
                    '원본과 파생 파일을 영구 삭제합니다. 되돌릴 수 없습니다. 진행할까요?',
                  )
                )
                  a.run(
                    () =>
                      api('/documents/' + d.id + '/purge', 'POST', {
                        expected_version: d.version,
                      }),
                    '영구 삭제 작업을 시작했습니다.',
                  );
              }}
            >
              영구 삭제
            </Button>
          </div>
        ))}
        {!data?.items.length && <Empty>휴지통이 비어 있습니다.</Empty>}
      </div>
    </>
  );
}
