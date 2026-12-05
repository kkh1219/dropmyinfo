import React, { useState } from 'react';
import { Button, Empty, Notice, useData } from '../../ui';

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function OriginalPreview({
  id,
  revision,
  fileType,
  title,
}: {
  id: string;
  revision: string;
  fileType: string;
  title: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const base = '/documents/' + encodeURIComponent(id);
  const query = '?revision_id=' + encodeURIComponent(revision);
  const { data, error } = useData(base + '/preview-info' + query, [attempt]);
  if (error || imageFailed)
    return (
      <div className="stack" role="status">
        <Notice error>
          원본 미리보기를 불러오지 못했습니다. 원본 다운로드는 계속 사용할 수
          있습니다.
        </Notice>
        <Button
          onClick={() => {
            setImageFailed(false);
            setAttempt((x) => x + 1);
          }}
        >
          미리보기 다시 시도
        </Button>
      </div>
    );
  if (!data)
    return (
      <div role="status">
        <Empty>원본 미리보기를 불러오고 있습니다.</Empty>
      </div>
    );
  if (data.kind === 'text')
    return (
      <div className="stack">
        {data.truncated && (
          <Notice>
            미리보기는 처음 1 MiB까지만 표시합니다. 전체 내용은 원본을
            다운로드하세요.
          </Notice>
        )}
        {data.text === '' ? (
          <Empty>빈 텍스트 파일입니다.</Empty>
        ) : (
          <pre className="original-text" aria-label="텍스트 원본">
            {data.text}
          </pre>
        )}
      </div>
    );
  if (data.kind === 'image')
    return (
      <img
        className="original-image"
        alt={title}
        src={
          '/api/v1' +
          base +
          '/original?inline=true&revision_id=' +
          encodeURIComponent(revision)
        }
        onError={() => setImageFailed(true)}
      />
    );
  if (data.kind === 'pdf')
    return (
      <div>
        <iframe
          className="original-frame"
          title="원본 미리보기"
          src={
            '/api/v1' +
            base +
            (fileType === 'PDF'
              ? '/original?inline=true&revision_id=' +
                encodeURIComponent(revision)
              : '/preview' + query)
          }
        />
        <p className="field-help">
          서식은 원본 프로그램과 다를 수 있습니다. 미리보기가 보이지 않으면
          원본을 다운로드하세요.
        </p>
      </div>
    );
  return (
    <Empty>
      이 형식은 원본 미리보기를 지원하지 않습니다. 추출 본문을 읽거나 원본을
      다운로드하세요.
    </Empty>
  );
}
