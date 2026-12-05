import { useEffect, useState } from 'react';

/** Static design preview only. Production does not import or enable this. */
export default function MascotPlacement({
  src,
  scenario = 'normal',
}: {
  src: string;
  scenario?: 'normal' | 'loading' | 'error' | 'empty';
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);
  const unavailable = failed || scenario === 'error';
  const empty = scenario === 'empty';
  const pending = !unavailable && !empty && (!loaded || scenario === 'loading');
  return (
    <div
      className="mascot-placement"
      data-mascot-state={
        unavailable ? 'error' : empty ? 'empty' : pending ? 'loading' : 'ready'
      }
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => event.preventDefault()}
    >
      {!unavailable && !empty && (
        <img
          src={src}
          alt="자료함 캐릭터 정지 배치 시안"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {pending && (
        <span role="status" className="mascot-placement-status">
          캐릭터를 준비하고 있어요.
        </span>
      )}
      {unavailable && (
        <span role="status" className="mascot-placement-status">
          캐릭터를 표시하지 못했습니다. 자료 입력과 검색은 계속 사용할 수
          있습니다.
        </span>
      )}
      {empty && (
        <span role="status" className="mascot-placement-status">
          표시할 캐릭터가 없습니다.
        </span>
      )}
    </div>
  );
}
