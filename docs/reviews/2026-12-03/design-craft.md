# Design Craft v0 적용 결과 — 2026-12-03

## 스킬과 적용 범위

사용자가 요청한 HEADLINE Design의 [Design Craft v0](https://github.com/headline-design/design-craft/tree/main/v0) v1.0.0을 skill-installer로 설치하고 전체 파일을 읽어 적용했다.

- 로컬 경로: /Users/kimkyunghan/.codex/skills/design-craft-v0/SKILL.md
- SHA-256: be8afdf0a70c5b83c8790541d4b60bcff576beee2ad32cb053fe8a86ea410c49
- 정의/화면 시안/켜짐 조건: [DESIGN-001](../../features/design-craft-v0.md)

이번 적용은 지침을 현재 React/Vite/CSS에 적용한 것이다. Vercel v0 서비스 호출·외부 배포·Next.js/Tailwind로의 이전은 하지 않았다. 기존 색상·시스템 폰트·Docker·원본 보존·OAuth 구독 및 추가 비용 차단·RWD-001이 스킬의 일반 권고보다 우선한다.

## 디자인과 동작

작은 소개 아래 검색/넣기를 배치하고, 큰 화면에는 두 열·최근 자료 세 열 격자, 모바일에는 한 열·빠른 이동을 제공한다. 기존 초록색 강조와 중립색 토큰을 재사용하고 그라데이션은 제거했다. 4/8/12/16/24/32 간격과 14/16/20/24/36 글자 계층을 사용한다. 보조 글자 대비는 기존 중립색에서 파생한 home-muted로 조정했다.

홈을 useHomeWorkspace(상태/행위), SearchPanel, CapturePanel, HomeLibrary(결과/최근/빈 상태)로 나눴다. screens/Capture는 조합을 맡는다. 기존 screenRegistry 경로/상단 메뉴/3D 진입은 유지한다.

- 원문/검색/메모/AI 질문은 기존 서버 API 계약을 사용한다.
- 빈 자료함의 ‘첫 자료 넣기’는 드롭 버튼으로, 0건의 ‘검색어 다시 입력’은 기존 검색어 선택으로 초점을 이동한다.
- 검색 오류는 입력을 유지하고 재시도를 제공한다. 완료 건수를 별도 status로 안내한다. 최근 자료 로딩에는 장식용 스켈레톤과 접근 가능한 상태 문구를 제공한다.
- 화면을 떠난 뒤 늦게 도착한 질문 범위 응답은 세션 범위나 화면을 바꾸지 않는다.
- 짧은 진입/파일 드롭/누름 피드백, 지원 환경의 최근 자료 view timeline을 사용한다. reduced-motion에서 새 움직임을 제거한다. 무한 배경 연출과 스크롤 가로채기는 없다.
- 새 실험 기능이 아니라 기존 인증 홈의 디자인 변경이다. 별도 플래그/데이터 구조/마이그레이션은 없다. 운영 예시 자료 입력과 실제 생성 AI 호출은 하지 않았다.

## TDD와 검증

새 동작 5개를 먼저 시험해 5개 실패/기존 14개 통과를 확인하고 구현했다. 화면 전체 시험은 45개 통과(기존 40개+신규 5개), 아키텍처 경계 1개·TypeScript/Vite·Prettier·Docker 웹 빌드를 확인한다. 서버 코드는 변경하지 않아 이전 서버 전체 시험 125개는 반복하지 않았다.

별도 dropmyinfo_test 서버에서 실제 의미 검색의 관련 자료 노출, 파일 선택·업로드, 원본 저장 완료, 동일 본문 원문 열람을 확인했다. AI 허용을 끈 검증 파일이며 테스트 자료를 운영 DB에 넣지 않았다. live-flow.json에 확인 결과가 있다.

반응형 최종 검증은 **72조합**이다.

- 320×740, 375×812, 390×844, 768×1024, 1024×768, 1440×900, 1920×1080, 844×390.
- 정상/빈/로딩/오류/긴 내용, 어두운 테마, reduced-motion 규칙, 로그인, 긴 질문 화면 각각 8크기.
- 현재 크기와 요청 크기가 일치한 뒤 검사했다. 페이지 가로 넘침·주요 조작 44px 미만·모바일 입력 16px 미만·최근 카드 본문 폭 120px 미만은 0건이다.
- 초기 측정에는 크기 전환 시점에 이전 viewport를 읽은 결과가 있어 최종 증거에서 제외했다. DOM 크기 표식과 실제 치수를 대조하고 필요 시 새로 로드했다. 최종 증거는 responsive-final.json이다.
- 시각 검토에서 모바일에서 숨겨진 아이콘 때문에 최근 카드 본문이 첫 번째 좁은 격자 칸에 들어가는 문제를 발견했다. 모바일 2열/큰 화면 3열의 명시적 grid area로 수정하고 본문 폭 기준을 추가했다. mobile-column-before.jpg는 실패 모습이다.
- 밝은/어두운 테마에서 선택한 글자 16곳의 대비를 계산했다. 회색 배경의 보조 글자가 초기 4.37:1에서 조정 후 5.17:1로 개선됐다. 활성 검색 버튼은 밝은 테마 4.82:1이다. 전체 사이트의 WCAG 인증을 의미하지 않는다.
- reduced-motion은 개발 시안에서 운영 CSS 조건을 강제한 검사로 animation none·transform none·opacity 1을 확인했다. 실제 OS 설정 변경·실제 iOS/Android/태블릿·소프트 키보드·미지원 브라우저별 실측·대규모 성능·Plus 계정 추론은 별도다.

증거는 test-results/design-craft-2026-12-03에 있다. before/after 사진은 합성한 시안 자료 또는 격리 test DB이며 운영 자료가 아니다. 최종 사진은 실제 크기(데스크톱 1440px, 모바일 390px)를 확인했다.

## 반영과 되돌리기

현재 주소는 실행 시 configure_network.py와 대조한다. 최종 HTTPS·코드/번들 일치·인증 경계 확인 결과는 같은 증거 폴더의 deployment-check.json에 기록한다.

롤백용 이미지는 dropmyinfo-web:pre-design-craft-20261203이다. 웹만 되돌릴 때:

```sh
docker tag dropmyinfo-web:pre-design-craft-20261203 dropmyinfo-web:latest
docker compose up -d --no-deps --no-build web
```

원본/메모/DB/자격 증명은 변환하지 않았으며 데이터 볼륨을 삭제하지 않는다. 변경 전 Capture.tsx/home.css도 증거 폴더에 보관했다.

### 최종 반영 확인

https://172.20.10.10:8443 에 반영 완료했다. 루트/앱 상태 200, 비인증 자료 조회 401, LAN 로컬 관리 경로 403, 신뢰 루트 기반 TLS 검증·서버 소스·프런트 번들 일치를 통과했다. 소유자 등록·비밀번호·세션을 생성하거나 변경하지 않았다. 최종 검증 요약은 summary.json이다.
