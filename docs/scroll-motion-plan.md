# 스크롤 모션 적용 계획 — 2026-12-02

상태: **구현 계획·코드 예시, 운영 미적용**. 사용자는 구현 방식 비교·적용 위치·예시·성능/접근성 계획을 요청했다. 패키지 설치, 화면 추가, 기능 활성화, 데이터 변경은 하지 않았다.

## 1. 결정안

현재 React/Vite 앱에는 Three.js가 있으나 GSAP/Motion은 설치되어 있지 않다. **CSS Scroll-driven Animations + native sticky를 우선 사용하고, 일반 진입 효과는 IntersectionObserver로 보완한다.** 비동기 카드 펼침·화면 전환이 실제로 필요해지면 Motion for React를 선택적으로 도입한다. 여러 장면을 핀으로 고정하는 전용 발표 페이지를 만들 때 GSAP ScrollTrigger를 검토한다.

전체 앱의 스크롤 속도/위치를 대신 제어하는 방식은 사용하지 않는다. 넣기·검색·원문 열기·인용 이동은 애니메이션 완료를 기다리지 않는다. 기존 테마와 RWD-001을 유지한다.

| 방식 | 맞는 용도 | 비용·유지보수 고려 | 이번 판단 |
|---|---|---|---|
| CSS scroll()/view() | 작은 이동·크기·투명도·진행 표시 | 새 JS 의존성 없음. 지원 여부 확인과 기본 정적 표시 필요. 복잡한 상태 조합에는 불편함 | 1순위 |
| IntersectionObserver + CSS/WAAPI | 카드가 화면에 들어올 때 한 번만 재생 | 연속적인 스크롤 진행률 계산 도구는 아님. 관찰 해제·정리 필요 | 검색 결과에 적합 |
| Motion for React(구 Framer Motion 계열) | React 상태와 함께 바뀌는 카드·패널·원문 열기 전환 | 패키지·MotionValue·언마운트 처리를 관리. 일부 scroll 효과는 native 가속을 활용하지만 모든 조합이 같은 경로로 실행되지는 않음 | 상태 기반 효과가 필요할 때 |
| GSAP ScrollTrigger | 여러 장면의 scrub·pin·타임라인·3D 연동 | matchMedia, refresh, cleanup, 비동기 콘텐츠/중첩 pin 관리 부담 | 전용 시연 페이지 후보 |

GSAP과 Motion을 동시에 추가하지 않는다. 같은 요소의 transform을 CSS와 JS 라이브러리가 동시에 소유하지 않게 한다.

최신 브라우저의 CSS 지원은 넓어졌지만 사용 기기의 버전은 별개다. 기능 감지 실패 시 애니메이션만 생략하고 콘텐츠와 조작을 그대로 제공한다. 단순히 CSS가 JS보다 항상 빠르다고 가정하지 말고 실제 페인트·레이아웃과 프레임 비용을 측정한다.

## 2. 적용 위치

| 위치 | 효과 제안 | 제약 |
|---|---|---|
| 넣기 입력·검색 입력 | 기본 위치 유지. 저장/검색 요청은 즉시 실행 | 드롭 영역 축소, 입력창 이동, 시작 연출로 조작 지연 금지 |
| 검색 결과 | 첫 화면 자료는 즉시 보임. 아래 자료의 본문 미리보기만 6–8px 진입 효과, 한 번 재생 | 버튼·체크박스·제목의 클릭 위치 고정. 긴 순차 지연/검색 시 이전 카드 퇴장 대기 금지 |
| 읽기 화면의 브리핑 | 실제 준비된 요약/발췌가 보일 때 8–12px, scale .99→1, opacity .92→1 | 스트리밍 글자마다 재생하지 않음. 본문 발췌와 실제 ChatGPT 요약 표시는 유지 |
| 읽기 보조 패널 | 넓고 충분히 높은 화면에서 패널이 화면 안에 들어가는 경우만 sticky | 긴 요약·작은 화면·가로 방향은 일반 문서 흐름. 모든 버튼/본문에 접근 가능해야 함 |
| 카드→원문 열기 | 선택한 카드의 외곽/제목에 120–180ms 정도의 짧은 전환 후보 | 별도 화면 전환 기능. 포커스/뒤로 가기/인용 위치를 먼저 처리. PDF 내부는 애니메이션하지 않음 |
| 현재 3D 공간 | 기본 제외 | 기존 OrbitControls의 터치와 페이지 스크롤을 경쟁시키지 않음. `.space-label`의 inline transform을 덮어쓰지 않음 |
| 추후 전용 발표 페이지 | 짧은 2–3장면의 자료→추출→검색 설명 후보 | 실제 자료함과 시안 구분. 새 화면이면 screenRegistry 등록. 운영 자료에 데모 자동 입력 금지 |

숫자는 초기 디자인 값이다. 긴 높이의 빈 섹션을 만들어 필수 작업을 지연하지 않는다. 화면 진입 시 한 번 재생하는 효과와 스크롤 진행도에 연속 대응하는 효과를 명확히 구분한다. 단순 결과 목록에는 전자를 우선한다.

## 3. 기본 예시 — React + CSS, 추가 라이브러리 없음

아래는 실제 앱에 아직 연결하지 않은 예시다. 긴 원문과 짧은 브리핑을 나란히 두고, 브리핑 본문만 작게 움직인다. 동작 링크는 애니메이션 표면 바깥에 둔다.

```tsx
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function ReadingBriefing({
  summary, kind, children,
}: {
  summary: string;
  kind: 'chatgpt' | 'excerpt';
  children: ReactNode;
}) {
  const rail = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(false);

  useEffect(() => {
    const el = rail.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const measure = () => setFits(
      window.innerWidth >= 1024 && window.innerHeight >= 720 &&
      el.offsetHeight <= window.innerHeight - 48,
    );
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return (
    <section className="reading-stage" aria-label="원문과 브리핑">
      <article className="reading-source">{children}</article>
      <aside ref={rail} className="brief-rail" data-fits={fits}>
        <div className="brief-track">
          <section className="brief-surface">
            <h2>{kind === 'chatgpt' ? 'AI 요약' : '본문 발췌'}</h2>
            <p>{summary}</p>
          </section>
        </div>
        {/* 실제 적용에서는 기존 원문/인용 링크를 이곳에 연결한다. */}
      </aside>
    </section>
  );
}
```

```css
.reading-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 320px);
  align-items: start;
  gap: 20px;
}
.reading-source, .brief-rail { min-width: 0; }
.brief-rail { align-self: start; }
.brief-surface {
  --entry-y: 12px;
  --entry-scale: .99;
  padding: 20px;
  background: var(--surface, white);
  border: 1px solid var(--line, #e6eaed);
  border-radius: 16px;
  opacity: 1;
  transform: none;
  overflow-wrap: anywhere;
}
.brief-surface p { white-space: pre-wrap; }

/* 지원되지 않으면 위의 정적 상태를 유지한다. */
@supports (animation-timeline: view()) and
          (view-timeline-name: --brief) and
          (animation-range: entry 0% entry 100%) {
  .brief-track { view-timeline: --brief block; }
  @media (prefers-reduced-motion: no-preference) {
    .brief-surface {
      animation: brief-enter 1ms linear both;
      /* animation 단축 속성 뒤에 선언해야 한다. */
      animation-timeline: --brief;
      animation-range: entry 0% entry 100%;
    }
  }
}
@keyframes brief-enter {
  from {
    opacity: .92;
    transform: translateY(var(--entry-y)) scale(var(--entry-scale));
  }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* 실제 높이를 검사한 패널만 고정한다. */
@media (min-width: 1024px) and (min-height: 720px) {
  .brief-rail[data-fits="true"] { position: sticky; top: 24px; }
}
@media (max-width: 1023px) {
  .reading-stage { grid-template-columns: minmax(0, 1fr); }
  .brief-surface { --entry-y: 6px; --entry-scale: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .brief-surface { animation: none; transform: none; opacity: 1; }
  .brief-rail[data-fits] { position: static; }
}
```

애니메이션 진행도는 경과 시간이 아니라 스크롤 위치로 결정된다. `1ms`는 스크롤 타임라인의 호환성을 고려한 값이며 1ms 만에 재생을 끝내라는 의미가 아니다. 처음부터 화면 안에 완전히 보이는 카드라면 완성 상태로 시작하는 것이 정상이다. 화면 아래쪽에서 진입하는 카드에 효과가 보이며, 이미 보이는 영역에 늦게 도착한 AI 요약의 등장은 별도의 일회성 효과로 처리한다.

관찰 대상 `.brief-track`은 변형하지 않고 안쪽 표면만 변형한다. opacity를 0으로 만들지 않으므로 효과의 초기 상태에서도 읽고 조작할 수 있다. 실제 앱에서는 긴 원문 안의 인용 위치와 기존 Reader 구조를 보존한 채 별도 컴포넌트로 적용한다. sticky 조상에 불필요한 overflow/transform을 추가하지 않는다.

## 4. Motion을 선택할 때의 대체 예시

이 경로를 선택할 때만 `motion` 패키지를 설치하고 버전을 lock한다. CSS 예시와 같은 요소에 동시 적용하지 않는다. 위의 sticky 높이 검사/레이아웃은 그대로 사용할 수 있다.

```tsx
import { useRef, type ReactNode } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'motion/react';

export function BriefMotion({ children }: { children: ReactNode }) {
  const target = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target,
    offset: ['start 92%', 'start 60%'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [12, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [.99, 1]);
  const opacity = useTransform(scrollYProgress, [0, 1], [.92, 1]);

  return (
    <div ref={target}>
      <motion.div style={reduce
        ? { y: 0, scale: 1, opacity: 1 }
        : { y, scale, opacity }}>
        {children}
      </motion.div>
    </div>
  );
}
```

`MotionValue`를 스타일에 연결하고 매 스크롤마다 React setState로 카드 목록을 다시 그리지 않는다. 모바일에서는 scale을 1로 제한하거나 효과를 정적으로 대체한다. 엄격한 reduced-motion 정책이면 정적 하위 컴포넌트로 분기해 스크롤 관찰 자체도 생략한다. Hooks를 조건부 호출하지 않는다. 클릭 버튼은 이 표면 바깥에 둔다.

GSAP을 선택하는 경우에는 `gsap.matchMedia()`로 폭·감소 모션 조건을 분기하고 React 언마운트 때 context/matchMedia를 revert한다. 데이터 높이가 바뀐 뒤 필요한 시점에만 ScrollTrigger.refresh를 호출한다. 스크롤마다 refresh하지 않는다. 현재 읽기 화면에는 중첩 pin이나 이미지 시퀀스를 넣지 않는다.

## 5. 다른 방법

- **IntersectionObserver + CSS:** 진입할 때 클래스/속성을 한 번 설정하고 관찰을 해제한다. 140–180ms의 작은 진입 효과 후보. 기본 콘텐츠는 보이는 상태로 두며, 감소 모션에서는 관찰과 효과를 생략한다. 연속 진행률 제어와는 다르다.
- **Web Animations API:** `element.animate()`로 작은 일회성 효과를 제어한다. 언마운트/조건 변경 때 cancel하고 기본 스타일로 복구한다.
- **View Transitions API:** 목록→원문 외곽/제목 전환 후보. 스크롤 애니메이션이 아니라 화면 변경 효과다. 기능 감지·정적 전환·라우트 commit·포커스·뒤로 가기 위치 복원이 필요하다. PDF/3D 자체를 큰 스냅샷으로 움직이지 않는다.
- **native sticky만 사용:** 애니메이션 없이도 짧은 요약을 원문 옆에 유지하는 것만으로 읽기 경험이 좋아질 수 있다.
- **별도 시연 화면:** Apple식 긴 스토리 연출이 필요하면 업무 화면과 별도의 선택 진입 화면을 검토한다. 아직 추가하는 기능으로 확정한 것은 아니다.

## 6. 성능·접근성·유지보수

1. transform/opacity 중심으로 제한한다. width/height/top/left·큰 blur·움직이는 box-shadow·거대한 배경 영상은 피한다. 가속 여부와 실제 레이어 비용은 브라우저에서 확인한다.
2. will-change는 측정상 필요한 요소와 시간에만 사용한다. 모든 카드에 translateZ(0)/will-change를 상시 적용하지 않는다.
3. 첫 적용은 짧은 브리핑 표면 1개와 필요한 아래쪽 카드에 한정한다. 전체 목록을 각각 JS 스크롤 계산으로 연결하지 않는다. 이미지/PDF 크기를 미리 확보하고 비동기 데이터 완료 후 높이를 재측정한다.
4. 기본 스크롤·뒤로 가기·키보드·찾기·텍스트 선택·인용 이동을 보존한다. 스크롤 이벤트의 preventDefault나 전체 smooth-scroll 대체 라이브러리를 추가하지 않는다.
5. OS prefers-reduced-motion이 우선이며 가능하면 기기별 ‘효과 줄이기’도 제공한다. 스케일/패럴랙스/장식 pin을 끄고 콘텐츠는 완전히 보인다. 스크린리더에 모션 프레임을 알리지 않는다.
6. 사용자 작업과 실측 성능이 우선이다. 60Hz 기기에서 프레임 예산 약 16.7ms를 목표로 보되 보장값으로 표현하지 않는다. 실제 휴대폰·태블릿에서 3D/문서 추출과 함께 실행했을 때의 입력 지연·끊김을 측정한다.
7. 뷰포트가 바뀌거나 요약이 길어져도 고정 패널이 화면을 덮거나 버튼을 가리지 않게 한다. OS 모션 설정 변경·화면 회전·글자 확대·가로 방향도 확인한다.

## 7. 구현 단위·켜짐 조건

- `frontend/src/features/readingMotion/`: 좁은 범위의 컴포넌트/CSS로 캡슐화. Three.js 내부 transform이나 공통 입력창에 적용하지 않음.
- 실험실 후보 `reading-motion`: 기본 꺼짐, uses_ai=false. 기존 서버 실험 설정을 통해 활성 상태를 전달하고 클라이언트는 서버 꺼짐·기기별 감소 모션을 모두 따른다. 표시 효과 때문에 새 AI 호출을 만들지 않는다.
- 새 별도 화면은 만들지 않고 기존 Reader의 브리핑 영역부터 검증. 별도 시연 화면이 필요해지면 그때 screenRegistry에 등록한다.
- API/DB 스키마 변경은 원칙적으로 없음. 기존 실험 KV에 등록하는 경우 백업/복원과 알 수 없는 플래그 거부 시험을 추가한다.
- 다음 단계: 격리된 시안→실패/회귀 시험→작은 구현→개인 사용 검증→필요하면 기본 기능 승격. 현재 문서는 그 전 단계다.

## 8. 수용 시험·되돌리기

- RWD-001의 7가지 크기, 세로/가로, 감소 모션 on/off, 효과 지원/미지원, 키보드 이동을 검사한다.
- 정상·빈·로딩·실패·긴 제목/요약/많은 결과, 빠른 검색 변경, SSE 갱신, 뒤로 가기, 해시 인용 위치를 검사한다.
- 효과가 준비되기 전에도 자료/버튼은 보이며 클릭 즉시 동작한다. AI 상태와 저장 완료는 실제 서버 상태에만 따른다.
- 원문·메모·분류·검색 순위·인용 ID는 변하지 않는다. 끄면 정적 UI로 돌아오며 자료를 삭제하지 않는다.
- 스크롤 중 React 목록 재렌더·과도한 레이어·레이아웃 이동·장시간 프레임을 프로파일링한다. 실제 Safari/iOS·Android·태블릿 시험은 viewport 검사와 구분해 기록한다.
- 문제가 있으면 실험 스위치를 끄고 정적 UI로 되돌린다. 배포 전 웹 이미지와 증거를 보존한다. 필요한 시험이 남으면 완료·운영 배포로 처리하지 않는다.

## 공식 참고

- CSS timeline/호환성/선언 순서: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline
- CSS timeline 안내: https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll-driven_animations/Timelines
- Motion scroll: https://motion.dev/docs/react-use-scroll
- Motion reduced motion: https://motion.dev/docs/react-use-reduced-motion
- GSAP ScrollTrigger: https://gsap.com/docs/v3/Plugins/ScrollTrigger/
- GSAP responsive/reduced motion: https://gsap.com/docs/v3/GSAP/gsap.matchMedia()/
- IntersectionObserver: https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API
- View Transitions: https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API
- 성능: https://web.dev/articles/animations-guide


## 2026-12-02 홈 적용 사항

위 계획 중 홈 진입·드롭 피드백·최근 자료의 절제된 CSS 모션을 HOME-001로 적용했다. 기본 홈 재구성에 포함한 표현이며 별도 실험 스위치를 만들지 않았다. GSAP/Motion 도입, 읽기 화면 sticky·카드 전환·광범위한 스크롤 연출은 이 적용 범위에 포함되지 않는다. 자세한 범위와 RWD/접근성 증거는 [홈 개편 보고서](reviews/2026-12-02/home.md)에 있다.
