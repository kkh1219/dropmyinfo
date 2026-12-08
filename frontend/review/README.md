# 격리된 홈 화면 검증

`npm run dev -- --port 8767 --strictPort` 후 `/review/home.html?state=normal`로 확인한다.
운영 빌드의 진입점이 아니며, API를 호출하거나 자료를 DB에 저장하지 않는다. 실제 검색·저장은 `scripts/dev_preview.py`의 일회용 test DB에서 별도로 확인한다.

- state: normal / empty / loading / error / long
- screen: home / login / ask (ask는 hash `#/ask?question=...`도 지정)
- theme=dark: 기존 어두운 테마
- motion=reduce: 운영 home.css의 reduced-motion 조건을 화면 검증에만 강제 적용. 실제 OS 설정 변경이나 브라우저 환경 에뮬레이션이 아니다.

운영 자료의 시안 자동 입력과 실제 AI 호출은 없다. 테스트 페이지의 상태를 실제 운영 로그인·AI 연결 상태로 해석하지 않는다.

## 캐릭터 정지 배치 시안 — MASCOT-001

`/review/home.html?state=normal&mascot=1#/capture`에서 실제 사용자 GLB를 렌더한 정지 이미지를 확인한다. `mascotState=loading/error/empty`, `theme=dark`, `motion=reduce`로 상태를 검증한다. 기본 운영 화면에는 추가하지 않는다. 검색 결과를 읽거나 화면 높이가 부족하면 캐릭터가 숨겨진다. 원본 3D 회전 확인은 `/review/mascot-model.html`이며 이 페이지는 35MB 고해상도 모델을 읽는다.

실제 저장/AI 호출 없이 기존 검토용 응답을 사용한다. 다운로드 원본은 assets/mascot/source에 보존한다. 정지 배치와 리깅/애니메이션 완료를 구분한다.

## 최신 캐릭터 웹 검토

`/review/mascot-model.html?asset=gecko`에서 승인한 22번 GLB를 확인한다. 시선 따라가기·클릭/탭/방향키·Enter의 혀 조준, 꼬리 반복·동시 재생과 정지 자세/동작 줄이기를 지원한다. 기존 모델 선택은 유지한다. 운영/실제 저장·AI와 연결하지 않는다. 기능 정의는 docs/features/gecko-web-interaction.md, 80개 반응형 조합과 11개 동작 검증은 docs/reviews/2026-12-06/gecko-web-interaction.md다.

## 계절·낮밤 색상 시안 — THEME-001

`/review/seasonal-theme.html`에서 색상표의 봄·여름·가을·겨울 낮/밤 8조합을 비교한다. `?palette=summer-night`, `?state=empty/loading/error/long`을 지원한다. 기존 GLB의 정지 자세를 임시 색상 마스크로 표시하며, 정밀 재질 경계·볼터치·자동 전환·설정 저장은 아직 구현하지 않았다. 입력 내용은 실제 저장하지 않는다. 운영 빌드/메뉴에 추가하지 않는다. 상세 가이드와 이미지/3D 프롬프트는 `docs/design/seasonal-theme-guide.md`에 있다.

원안 8조합은 보존하고 추천안 8조합을 별도 추가했다. 두 그룹에서 선택하거나 같은 계절·시간대 비교 버튼으로 왕복한다. 예: `?palette=summer-night-soft`. 추천안의 HEX/이유/추가 생성 프롬프트는 위 가이드 9절에서 확인한다.
