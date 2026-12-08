import React, { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import Character from './Character';
import { palettes, originalPalettes, recommendedPalettes } from './catalog';
import './theme.css';
const params = new URLSearchParams(location.search);
const scenario = params.get('state') || 'normal';
const keys = ['body', 'crest', 'belly', 'cheek'] as const;
const labels = ['몸', '볏', '배·턱', '볼'];
function App() {
  const [id, setId] = useState(
    palettes.some((p) => p.id === params.get('palette'))
      ? params.get('palette')!
      : 'spring-day',
  );
  const [state, setState] = useState(scenario);
  const palette = palettes.find((p) => p.id === id)!;
  const counterpart =
    palette.family === 'original'
      ? recommendedPalettes.find((p) => p.sourceId === id)!
      : originalPalettes.find((p) => p.id === palette.sourceId)!;
  const vars = Object.fromEntries(
    Object.entries(palette)
      .filter(([, v]) => typeof v === 'string' && v.startsWith('#'))
      .map(([k, v]) => ['--' + k, v]),
  );
  const title =
    state === 'long'
      ? '정보보안 수업의 SSL과 TLS 차이 및 인증서 검증 과정에 관한 아주 긴 자료 제목 '.repeat(
          7,
        )
      : '나중에 다시 보고 싶은 것들';
  return (
    <main
      className="theme-review"
      data-theme={id}
      style={
        {
          ...vars,
          '--sky-top': palette.sky[0],
          '--sky-bottom': palette.sky[1],
        } as CSSProperties
      }
    >
      <header className="review-toolbar">
        <div>
          <strong>dropmyinfo</strong>
          <span className="badge">테마 시안 · 운영 미적용</span>
        </div>
        <div className="theme-picker">
          {[
            { legend: '원안 · 기존 8조합', options: originalPalettes },
            { legend: '추천안 · 추가 8조합', options: recommendedPalettes },
          ].map((group) => (
            <fieldset key={group.legend}>
              <legend>{group.legend}</legend>
              <div className="theme-options">
                {group.options.map((p) => (
                  <button
                    key={p.id}
                    aria-label={p.name}
                    aria-pressed={p.id === id}
                    onClick={() => setId(p.id)}
                  >
                    {
                      originalPalettes.find((base) => base.id === p.sourceId)!
                        .name
                    }
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </header>
      <section className="scene" aria-label="홈 색상 배치 시안">
        <nav className="site-nav" aria-label="사이트 메뉴 배치 예시">
          <strong>dropmyinfo</strong>
          <span>넣기</span>
          <span>찾기</span>
          <span>공간 3D</span>
        </nav>
        <div className="sky-content">
          <article className="sample-card">
            <span className="eyebrow">내 자료 · 화면 예시</span>
            <h1>{state === 'empty' ? '아직 저장한 자료가 없어요.' : title}</h1>
            <p>
              {state === 'error'
                ? '자료를 표시하지 못했어요. 다시 확인해 주세요.'
                : state === 'loading'
                  ? '자료를 불러오고 있어요.'
                  : state === 'empty'
                    ? '링크나 메모, 파일을 아래에 넣어 보세요.'
                    : '원문을 보관하고, 필요한 순간에 다시 찾아보세요.'}
            </p>
            {state === 'error' && (
              <button onClick={() => setState('normal')}>다시 확인</button>
            )}
            <div className="card-rule" />
            <p className="sample-label">
              실제 자료를 불러오거나 저장하지 않는 화면이에요.
            </p>
          </article>
          <div className="mascot-stage">
            <Character palette={palette} scenario={scenario} />
          </div>
        </div>
        <section className="ground" aria-label="하단 지면과 입력창 배치 예시">
          <div className="capture-row">
            <label htmlFor="memo">링크 또는 메모</label>
            <textarea
              id="memo"
              placeholder="기억해 두고 싶은 내용을 적어 보세요."
              defaultValue={
                scenario === 'long'
                  ? '긴 메모의 줄바꿈과 입력창 크기를 확인하는 시안입니다. '.repeat(
                      20,
                    )
                  : ''
              }
            />
            <button className="primary" onClick={() => setState('notice')}>
              입력 시안 확인
            </button>
          </div>
          {state === 'notice' && (
            <p role="status">
              색상 확인용 시안이에요. 입력한 내용은 저장되지 않아요.
            </p>
          )}
          <p className="floor-note">캐릭터가 서 있는 선 · 하늘과 지면의 경계</p>
        </section>
      </section>
      <section className="palette-details" aria-label="선택한 테마의 색상">
        <div>
          <h2>{palette.name}</h2>
          <p className="selection-label" role="status">
            {palette.family === 'original'
              ? '원안'
              : `추천안 · ${palette.label}`}
          </p>
          <p>{palette.mood}</p>
          <button
            className="compare-button"
            onClick={() => setId(counterpart.id)}
          >
            {palette.family === 'original'
              ? '이 조합 추천안 보기'
              : '이 조합 원안 보기'}
          </button>
        </div>
        <dl className="swatches">
          {keys.map((key, i) => (
            <div key={key}>
              <dt>
                <i style={{ background: palette[key] }} />
                {labels[i]}
              </dt>
              <dd>{palette[key]}</dd>
            </div>
          ))}
        </dl>
        <p className="limitation">
          캐릭터는 기존 3D 모델을 재사용한 색 배치 시안입니다. 몸·밝은 무늬를
          임시로 분리했으며, 볼터치와 볏·배의 정밀 경계는 최종 텍스처 작업에서
          다듬습니다. 눈·동공·혀·관절은 원본을 유지합니다.
        </p>
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
