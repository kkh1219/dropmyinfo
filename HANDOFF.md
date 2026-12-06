# dropmyinfo 개발 인계 — 2026-12-05

## 최신 작업 — 배 앞에 손 모으는 웹 기본 자세

2026-12-06. 사용자가 요청한 개선 순서 중 기본 자세만 수정했다. 웹 대기 시 팔꿈치를 내리고 두 손을 배 앞에 모은다. 동작 시작 0.22초/복귀 0.38초로 전환하고 기존 8개 클립은 원본 회전을 유지한다. 원래 GLB/Blender를 바꾸지 않았고 시선·원거리 혀·호흡/깜빡임/표정/걷기는 아직 후속이다. 기존 홈·모델 검토에 적용했으며 운영 활성화는 없다. 실패 2개 뒤 전체 105개 단위 시험, 실제 원본 동작 비교·기존 UI·RWD 등 브라우저 184건, 빌드·타입·형식 통과. 정면·옆·뒤·홈 캡처를 확인했다. 손가락별 관절이 없어 손가락 맞물림은 범위 밖이다. 근거: docs/features/gecko-idle-pose.md, docs/reviews/2026-12-06/gecko-idle-pose.md, docs/history/evidence/gecko-idle-pose/.

## 최신 작업 — 홈 캐릭터와 저장·처리 반응 검토

2026-12-06. `/review/home.html?mascot=live#/capture`에서 22번 실제 모델을 기존 홈에 연결했다. 저장 시작/확정/실패와 처리 이벤트를 구분하고 저장 확정 뒤 입·혀, 처리 완료 뒤 팔 인사를 한 번 재생한다. 마우스 시선·고정 뿌리 꼬리 반복·키보드 중단·동작 줄이기·숨김/이동 정리를 포함한다. 기본 운영 context는 무동작이며 운영 모델 활성화/배포는 하지 않았다. 격리 API/처리 알림만 사용해 실제 AI/DB 요청은 없다. 초기 처리 큐와 인증 전환 재동기화는 후속 운영 통합 범위다. 프런트엔드 102개, 최신 홈 97건+호환 12건, 기존 정지 홈 176건·빌드·review 타입·형식 통과. 정의/검증: docs/features/gecko-home-feedback.md, docs/reviews/2026-12-06/gecko-home-feedback.md, docs/history/evidence/gecko-home-feedback/. 기존 정지 시안과 별도 3D 검토, 모델 원본을 보존했다.

## 최신 수정 — 포즈 재생 복구와 꼬리 1.5배

2026-12-06 사용자가 혀·양팔·몸·떠오르기·전체 동작 미반응과 빠른 꼬리를 요청했다. 믹서가 소유한 머리/눈 유지 자세를 매 프레임 지우던 문제와 진단 포즈 후 정지 모드 잔류를 수정했다. 반대팔·양팔 앞으로·몸 기울이기도 UI에 연결하고 선택/재생 안내를 추가했다. 꼬리 반복만 1.5배(한 주기 2초)로 바꿨고 입/혀·떠오르기·원래 GLB는 보존한다. 8개 클립의 일반/정지 16건, 최신 RWD 45조합과 관련 브라우저 48건, 프런트엔드 97개 시험·빌드·review 타입을 통과했다. 현재 인앱 탭을 새로고침해 혀/몸 재생도 확인했다. 근거: docs/reviews/2026-12-06/gecko-pose-replay-fix.md 및 docs/history/evidence/gecko-pose-fix/. 운영 홈·서버/DB·AI·배포 변경은 없다.

## 최신 캐릭터 — 웹 검토 연결과 마우스 시선·혀 조준

2026-12-06 사용자가 다음 작업과 그 다음 작업까지 연속 진행을 지시했다. 기존 /review/mascot-model.html?asset=gecko에 22번 GLB를 연결하고 마우스 시선·목표 방향의 단발 혀·꼬리 동시 재생을 구현했다. 터치/방향키/Enter/Escape, 정지·보기·팔·전체 점검, 로딩/빈/오류/재시도·동작 줄이기를 지원한다. 이전 코드는 내용 그대로 legacy-model.ts에 보존했다. 처음에는 정지다. 최신 45+이전 35=80개 반응형 조합, 기타 동작 11건, 프런트엔드 92개 시험·운영 빌드·review 타입·형식을 통과했다. 실기기/GPU 성능은 별도다.

근거: docs/features/gecko-web-interaction.md, docs/reviews/2026-12-06/gecko-web-interaction.md, docs/history/evidence/gecko-web-interaction/. 로컬 확인 서버는 127.0.0.1:8767이며 꺼져 있으면 frontend에서 npm run dev -- --port 8767 --strictPort를 실행한다. 운영 홈/메뉴·screenRegistry·서버/DB·AI·외부 호스팅·배포는 바꾸지 않았다. 다음은 웹 미관 확인 후 실제 홈과 저장/처리 상태 연결이다. 아래 22번 웹 연결 대기는 이전 상태다.

## 최신 캐릭터 — 22번 웹 경량화·내보내기

2026-12-06 사용자가 21번 꼬리를 현재 기준으로 승인하고 다음 단계를 지시했다. `assets/mascot/checkpoints/gecko-22-web-ready.blend`, `assets/mascot/export/gecko-22-web.glb`를 저장했다. 삼각형은 245,449→121,135개, 웹 파일 약 13.8MB, 뼈 39개, 최대 4개 연결, 텍스처 2048px 이하, 8개 동작 클립이다. 혀의 상대 모프를 Basis 기준으로 정리하고 드라이버/뼈를 60Hz로 담았다. 꼬리 원형 반복은 전역 떠오르기와 분리했으며 축 비틀기·별도 표면은 없다. 원본 표면 비교와 Three.js 170의 실제 로더/믹서 비교, 고정 뿌리·반복 연결·입/혀 동시 재생 등 총 31개 조건을 통과했다. 원본/GLB를 같은 카메라로 비교했고 재수입 GLB 영상도 보관한다.

근거: `docs/reviews/2026-12-06/gecko-web-export.md`, `docs/history/evidence/gecko-web-export/`. 재현: `python3 scripts/mascot/gecko/rebuild_web_export.py --video` (Blender, Node/기존 frontend 의존성, `.venv` NumPy/SciPy/Pillow). 원본 21번은 보존한다. 다음 단계는 실제 웹 검토 화면 연결과 마우스 시선/조준·로딩/오류·동작 줄이기 등 RWD-001 검증이다. 브라우저 GPU/휴대폰 실기기 성능은 미측정이며 운영 앱·AI·DB·배포는 변경하지 않았다. 아래 21번 사용자 검토 대기는 과거 상태다.

## 최신 캐릭터 — 21번, 이어진 꼬리의 원형 흔들기

2026-12-06 사용자가 20번의 갈라진 꼬리 연결과 실제 360도 축 회전을 거절했다. 의도는 헤드뱅잉처럼 뿌리를 고정하고 뒤쪽/끝이 원을 그리는 동작이다. `assets/mascot/checkpoints/gecko-21-connected-tail-orbit.blend`는 승인한 19번의 이어진 표면·UV·가중치·39개 뼈를 그대로 복원해 사용한다. Tail.01/02는 고정, Tail.03/04/05만 최대 약 8.52도 굽히며 끝이 반지름 7.5cm의 원을 그린다. 끝 방향 변화는 최대 약 15.05도이며 Tail.Spin/Tail.Surface를 사용하지 않는다. 29개 조건을 통과했고 팔·눈·입·혀는 보존한다. 기본 스페이스바 재생은 꼬리만 즉시 보는 약 5.7초다.

근거: `docs/reviews/2026-12-06/gecko-connected-tail-orbit.md`, `docs/history/evidence/gecko-tail-orbit/`. 사용자 미관 검토는 별도이며 웹 내보내기/경량화는 21번을 기준으로 진행한다. 아래 20번은 요구 해석을 잘못한 거절된 검토본이다. 닫힌 별도 꼬리/마개/실제 축 회전 구조를 후속 웹에 이식하지 않는다. 운영 앱·AI·DB·배포는 변경하지 않았다. 웹 연결 시 RWD-001을 적용한다.

## 최신 캐릭터 — 20번, 3단계 전신·꼬리 점검

2026-12-06 사용자가 19번을 승인했다. `assets/mascot/checkpoints/gecko-20-fullbody.blend`에 팔·전신 복합 자세·꼬리 좌우/감기·떠오르기/세 바퀴 회전/착지와 기존 입·혀를 점검하는 약 14.6초 액션을 넣었다. 수평 `Tail.Spin`과 닫힌 별도 `Tail.Surface`/본체 접속부를 준비했다. 원래 외부 좌표·기존 UV·얼굴·눈·입·혀와 19번은 보존한다. 176개 조건을 통과했고 9개 렌더와 실제 속도 MP4를 보관했다. 일부 자세에서 접속부 경계는 보일 수 있으며 20번 사용자 미관 승인은 별도다.

근거: `docs/reviews/2026-12-06/gecko-fullbody.md`, `docs/history/evidence/gecko-fullbody/`. 다음은 웹 경량화·4/8개 영향 축소·혀 드라이버/꼬리 회전 내보내기와 재로딩 비교다. 운영 앱/예전 review 모델 교체·AI 호출·운영 배포·DB 변경은 하지 않았다. 웹 연결 시 RWD-001을 적용한다. 아래 19번 사용자 검토 대기·전신 점검 대기는 과거 상태다.

## 최신 캐릭터 — 19번, 2단계 관절 주름·눈 경계 정리

2026-12-06 사용자가 18번 입·혀 타이밍을 승인하고 2단계를 지시했다. `assets/mascot/checkpoints/gecko-19-joint-polish.blend`에 턱/볼 벌어짐·목·허리·양쪽 다리의 국소 가중치와 눈 경계를 정리했다. 원형 홍채·동공·눈알·꼬리 가중치와 원래 입·혀 액션은 보존했다. 34개 저장 파일 검사를 통과했고 16개 앞/뒤 자세 렌더를 확인했다. 사용자 미관 검토는 별도다. 파일에서 스페이스바로 약 13초 동안 관절 점검과 기존 입·혀를 재생할 수 있다. 프레임과 근거는 `docs/reviews/2026-12-06/gecko-joint-polish.md` 및 `docs/history/evidence/gecko-joint-polish/`다.

다음 범위는 전신·꼬리 동작 검토와 웹용 내보내기/최적화다. 최신 모델의 웹사이트 연결·운영 배포·AI 호출은 하지 않았다. 이번 Blender 작업은 화면 크기별 회귀 대상이 없으며 웹 연결 시 RWD-001을 적용한다. 아래의 18번 사용자 검토 대기와 주름 정리 대기는 과거 기록이다.

## 최신 캐릭터 — 18번 입·혀 연속 동작

2026-12-06 사용자가 입 벌림과 혀 내밀기 사이의 끊김, 빠른 발사를 지적했다. `assets/mascot/checkpoints/gecko-18-smooth-tongue.blend`에서 겹치는 부드러운 궤적을 적용했다. 실제 혀는 입 약 48% 열림부터 나오고, 발사는 7–10프레임(0.10초)으로 늘려 최고 속도를 약 17% 낮췄다. 회수 11–15, 닫힘 18–29, 전체 1–48프레임/30fps다. 파일은 1프레임에서 재생을 시작한다.

17번의 원래 닫힘·짧은 혀·긴 혀와 몸·눈·입 안쪽은 같은 관절 값에서 좌표 차이 0이다. 실제 혀의 발사 전 정지 8프레임을 제거했고 7개 검사와 중간 동작 렌더를 확인했다. `docs/reviews/2026-12-06/gecko-smooth-tongue.md`와 실제 속도 60fps MP4 미리보기를 참고한다. 사용자 동작 검토와 최신 모델의 실제 웹 연결·주름 정리는 남아 있으며 운영 배포는 하지 않았다.

## 최신 캐릭터 — 17번 전체 늘이기

2026-12-06 사용자가 16번의 삽 모양을 지적하고 직접 그린 짧은 혀/긴 혀로 수정을 요청했다. 보류 후 첫 순서부터 재개 지시를 받아 혀 형태와 전체 늘이기만 수정했다. `assets/mascot/checkpoints/gecko-17-whole-tongue.blend`와 `docs/reviews/2026-12-06/gecko-whole-tongue.md`를 먼저 확인한다. 10프레임 짧은 혀, 20프레임 전체 확장, 23프레임 복귀다. 기존 입·눈·몸·뼈 변형은 오차 0으로 보존했고 22개 검사를 통과했다. 닫힌 턱 앞의 작은 혀 노출도 재현·수정해 노출 정점 0이다. 사용자 미관 승인은 아직 받지 않았다.

다음 순서는 입이 약 50% 열릴 때부터 혀가 나오는 웹 동작 타이밍이다. 이번에는 타이밍·주름 묶음 정리·최신 모델 웹 연결·운영 배포를 하지 않았다. 사용자가 요청한 짧을 때 넓음/길 때 혀 전체 늘이기/끝으로 좁아짐 기준을 유지한다.

## 최신 캐릭터 — 16번 입체 혀

2026-12-06 사용자가 15번 입 벌리기 모양을 승인하고 참고 이미지처럼 넓고 도톰하게 휜 혀를 요청했다. `assets/mascot/checkpoints/gecko-16-volumetric-tongue.blend`에 혀만 수정한 별도 검토본을 보관했다. 10프레임에서 열리고 20프레임 발사·23프레임 회수·42프레임 닫힘을 확인할 수 있다. `docs/reviews/2026-12-06/gecko-volumetric-tongue.md`를 먼저 확인한다. 새 혀의 사용자 미관 승인과 웹 통합은 남아 있다. 입·턱·눈·몸·꼬리 동작은 15번과 비교해 동일함을 검사했고 잔주름 묶음 정리는 아직 하지 않았다.

## 최신 작업 — 2026-12-06 Git 중간 점검과 Meshy 캐릭터

이 항목은 아래 과거 캐릭터 상태보다 우선한다. 개발 이력은 `docs/history/README.md`, 회고는 `docs/history/DEVELOPMENT_LOG.md`를 확인한다. 첫 실제 Git 커밋은 `da48531`이며 이전 날짜의 커밋을 만들어내지 않았다. 원격 업로드는 연결/원격 HEAD 확인 후에만 완료로 표시한다.

현재 사용자가 승인한 캐릭터는 Meshy A 자세 기반 `assets/mascot/checkpoints/gecko-14-round-iris.blend`다. 꼬리 9개 뼈·몸 뼈 복구·UV 경계 웨이트·별도 구체 눈알·원형 홍채 복원을 거쳤다. 예전 22관절/붙은 팔/직선 입 시안은 승인 모델이 아니다. 다음 입·혀 파일은 별도 검토본으로 보관하며 현재 홈 확인 페이지의 예전 모델과 혼동하지 않는다. 잔주름·눈꺼풀 경계 미관은 구조 확정 후 모아서 다듬기로 했다.

이번 서버 시험 180 passed/5 skipped/1 deselected, 화면 88 passed, 프런트엔드 빌드 통과. 서버 시험은 별도 임시 DB로 실행했고 운영 DB 초기화·운영 배포·추가 AI 호출은 하지 않았다. 현재 변경은 모델/기록뿐이므로 새 UI의 반응형 검증 대상은 없다. 웹 연결 시 RWD-001을 다시 검증한다.

## 최신 캐릭터 동작 작업본 — MASCOT-002

이전 MASCOT-001보다 최신이다. 원본/기본 리깅은 보존하고 assets/mascot/work/mascot-articulated.blend 및 export/mascot-articulated.glb를 별도로 만들었다. 22개 관절과 입 안쪽/혀 확장/눈동자/분리된 팔/꼬리 회전 시험이 있다. /review/mascot-model.html?asset=articulated에서 각 동작을 확인한다. 원본 얼굴·발·꼬리는 유지했고 붙은 팔·가슴 접촉 표면은 재구성했다. 이 영역까지 원본과 완전히 같다고 설명하지 않는다. 접합부 미관/극단 자세 다듬기 및 실제 저장·AI 상태 연결은 남아 있으므로 최종 운영 통합 완료가 아니다. Meshy 생성/업로드/크레딧 소비와 실제 AI 호출은 없고 운영 Docker는 바꾸지 않았다. 프런트엔드88개, 홈RWD176개, 캐릭터 화면35개 크기/상태 + 실제 동작·감소 모션·시선 추적 시험 및 Blender 변위를 확인했다. 정의/결과: docs/features/mascot-articulation.md, docs/reviews/2026-12-05/mascot-articulation.md.

## 이전 캐릭터 시안·기본 관절·집 Wi-Fi — MASCOT-001

사용자 GLB를 assets/mascot/source에 보존했다. 정지 홈 배치는 /review/home.html?state=normal&mascot=1#/capture에서만 표시한다. Blender 5.3으로 30K 삼각형·10개 머리/목/몸/꼬리 관절과 1.83MB GLB를 준비했다. work/mascot-rig.blend와 /review/mascot-model.html?asset=rig에서 동작을 확인한다. 입/눈/붙은 팔/혀/프로펠러 및 실제 저장·분석 연동은 아직 미구현이다. 최종 캐릭터 완료로 설명하지 않는다. 화면 86개·홈 RWD176개·관절7개 크기와 실제 Blender 변형·렌더를 확인했다. 상세는 docs/reviews/2026-12-05/mascot-placement.md다.

사용자가 집 Wi-Fi로 이동해 운영 주소를 https://192.168.10.90:8443/으로 갱신했다. 자료 3개·원본/메모 지문과 AI 차단 유지다. 아래 과거 172.20.10.10 주소보다 최신이며 다음 네트워크 이동 시 재확인한다. 시안은 로컬 검토 서버 8767에서만 실행되고 운영 Docker에 캐릭터를 넣지 않았다.

## 최신 메뉴 변경 — NAV-001

사용자 요청으로 사이드바의 자료/AI 사용 탭을 자료 전용 트리로 정리했다. 헤더 원형 AI 아이콘에서 GET /ai/status의 앱 요청 수/하루 제한을 표시하며 전체 구독 토큰 사용률로 가장하지 않는다. 더보기는 새 메모·주제 관리·휴지통·설정·로그아웃이다. 처리 현황·백업·복원·기능 실험실은 설정 관리 도구, ChatGPT 연결은 AI 팝업/설정, 자료 질문은 원문/검색 결과에 유지한다. 아래 과거 메뉴 설명보다 이 배치가 우선한다. AI 차단·서버·자료 구조 변경은 없다. 정의는 docs/features/navigation-cleanup.md, 최신 검증·반영 상태는 docs/reviews/2026-12-05/navigation.md를 따른다.

## 최신 구현 — SUMMARY-002 장문 전체 분석

사용자가 80페이지 수업 자료도 분석되게 구현하라고 요청했다. 요약의 앞 8블록 제한을 제거하고 전체 추출 본문을 크기 제한 구간별 분석→다단계 통합으로 처리한다. 체크포인트/진행·구간별 요약, 기존 자료 선택 분석/중단 구간 재개 버튼과 API를 추가했다. 아래 ‘앞 8블록’ 및 ‘완료 문서 재분석 미구현’ 기록은 이전 점검 당시 상태다. 실제 모델 품질은 아직 미검증이며 AI 차단 유지다. 80페이지 PPT/PDF를 포함해 Linux 서버 186개·화면 76개, RWD 128+실제 연결 8개를 확인했다. 상세 구현/검증/배포·복구는 `docs/reviews/2026-12-05/long-summary.md`를 따른다. 이미지/도표의 시각적 의미 해석, 의미상 계층 카테고리, 질문 답변의 별도 근거 선택 확대는 이번 범위 밖이다.

## 최신 장문 요구·검증 — 60페이지 PPT

사용자는 60페이지 네트워크 보안 PPT 전체 이해·요약·분류와 TLS 직접 언급/관련 자료 검색을 원한다. 현황은 `docs/reviews/2026-12-05/original-ideas-and-long-documents.md`를 확인한다. 생성 AI 없는 격리 시험에서 60슬라이드 추출/58슬라이드 TLS 검색은 통과했으나 요약 근거는 첫 8블록뿐이었고 이미지 내부 글자는 누락됐다. 현재를 장문 전체 분석 완료로 설명하지 않는다. 장문 분할 분석·통합 요약·이미지/노트 추출·근거 위치로 바로 이동은 보완 후보다. 이번에는 코드 변경이나 실제 AI 호출 없이 점검만 했고 차단 유지다.

## 다음 AI 테스트 — 사용자 지정 체크리스트

사용자가 기존 문서 재분류·본문 기반 카테고리·내용 요약·검색 정확도·문서 날짜의 캘린더 반영 5가지를 다음 테스트에서 반드시 확인하도록 요청했다. 추가 항목과 성공 기준을 `docs/ai-validation-checklist.md`에 기록했다. 다음 재개 요청 때 이 문서를 먼저 읽고 항목별 결과를 보고한다. 현재 테스트는 보류, AI 차단 유지다. 기존 완료 문서 강제 재분석/의미상 카테고리 계층/AI 상대 날짜 해석은 미구현이며, 캘린더는 현재 로컬 명시 날짜 후보 방식이다. 자동 알림이나 실행 예약을 만들지 않았다.

## 최신 상태 — 사용자 요청으로 AI 다시 중단

2026-12-05 사용자가 집에서 나중에 시험하겠다며 AI 사용 중단을 요청했다. `clear-cost-verification`으로 임시 허용을 즉시 철회했고 COST_POLICY_UNVERIFIED 차단 및 실행 중 AI 작업 0개를 확인했다. 기존 계정 연결·모델과 ChatGPT 제공자 측 주간 앱 한도 40%/크레딧 사용 꺼짐/자동 충전 꺼짐은 유지했다. 만료 전이라도 자동 재허용하지 않는다. 다시 테스트 요청을 받으면 현재 비용 조건을 확인한 뒤 허용한다. 중단 시 누적 요청은 3회였으며 요청만으로 성공 여부를 판단하지 않는다.

## 최신 운영 조건 — 구독 40%와 임시 AI 테스트

2026-12-05 실제 ChatGPT 설정에서 이 앱(표시 이름 ‘메모리’)의 계정 연결을 대조하고 주간 앱 한도 40%를 저장·재조회했다. 앱 크레딧 사용과 자동 충전 모두 꺼짐/잔액 0을 확인했다. 사용자의 임시 테스트 요청에 따라 로컬 비용 확인을 2026-12-05 06:43:09 KST까지만 허용했다. 만료 후 새 호출은 차단된다. 40%는 이 앱의 주간 구독 소비 한도이며 계정의 다른 사용까지 합친 총 40%가 아니다. 비용 조건을 확인했다는 근거 없이 임의 재허용하지 않는다. 상세 기록은 `docs/reviews/2026-12-05/ai-options.md`의 후속 변경을 따른다. 현재 추론 강도 Medium은 사용자가 변경한 값이므로 임의 Low 복귀를 하지 않는다.

## 최신 변경 — TXT 원본 미리보기

2026-12-05 READER-001: TXT를 PDF 미리보기 경로로 보내던 오류를 수정했다. preview-info 조회 후 원본 텍스트를 안전하게 표시하고, 미지원 안내·오류 재시도·작은 파일 바이트 표시를 추가했다. 원본/AI 차단/DB 스키마는 유지한다. 검증·운영 반영·복구는 `docs/reviews/2026-12-05/reader-preview.md`를 확인한다.

## 최신 변경 — AI 효율 설정

2026-12-05 사용자는 GPT-6-Luna와 효율 설정 적용을 요청했고, 비용 조건은 아직 확인하지 못했으므로 AI 실행 차단 유지를 명시했다. Low·생성 2048(추론 포함)·하루 50회·자동 전환 없음 설정 UI/API를 추가했다. `ai-options:v1`은 전체 백업에 포함하며 SQL schema는 1이다. 최신 운영 선택 결과와 검증/복구는 `docs/reviews/2026-12-05/ai-options.md`를 먼저 읽는다. 실제 구독 추론/비용 확인을 임의 실행하거나 승인하지 않는다.

## 최신 변경 — 사용자 스케치

2026-12-05의 사용자 그림으로 공통 메뉴와 홈을 재배치했다. 이후 CANVAS-002에서 중앙 안내/첨부 문구·아이콘과 저장 카드를 제거하고 빈 공간 클릭·드롭, 상단 4초 저장/AI 상태 알림, 둥근 입력창으로 수정했다. 최신 검증과 복구는 `docs/reviews/2026-12-05/quiet-canvas.md`를 먼저 읽는다. **이 배치는 아래 과거 상단 메뉴/두 열 홈 설명보다 우선한다.** 상단 메모·URL/중앙 드롭/하단 검색, 사이드바의 실제 자료 트리·AI 상태, 캘린더·더보기로 구성한다. 별도 3D와 기존 테마/폰트는 유지한다. 캘린더는 로컬 명시 날짜 후보 확인 방식이며 실제 Plus 추론 검증 완료를 의미하지 않는다. 잔여 토큰은 미제공 상태를 표시한다.

기준과 데이터 v1·백업·최종 검증/운영 반영은 `docs/features/sketch-workspace.md`와 `docs/reviews/2026-12-05/sketch-workspace.md`를 먼저 읽는다. 새 일정 상태는 백업 허용 목록에 포함하며 파생 인덱스는 복원 후 재생성한다. 최신 확인 주소는 `https://172.20.10.10:8443`이며 네트워크 이동시 재확인한다. 아래 날짜가 오래된 시험 수치·소유자 상태를 현재 상태로 간주하지 않는다.

## 인계 범위와 첫 동작

이 인계는 **같은 맥북·같은 작업 폴더에서 개발 담당 도구를 Claude Code로 바꾸는 것**이다. 웹사이트가 운영 중 사용하는 AI를 Claude로 교체하는 요청으로 해석하지 않는다. 운영 AI 제공자 변경은 별도 요구·구독/비용 검증이 필요하다.

먼저 `CLAUDE.md` → `AGENTS.md` → 이 문서 → `README.md`를 확인하고 상태를 요약한다. 이후 사용자가 정하는 작업부터 이어간다. 추가 기능과 네트워크 제안들을 임의로 구현하지 않는다. 이전 도구의 대화·브라우저 핸들·권한·MCP 설정이 자동으로 이전됐다고 가정하지 않는다.

작업 폴더: `/Users/kimkyunghan/Documents/ChatGPT/class dropmyinfo`.

## 사용자 목적·확정 조건

- 노션에서 자료를 직접 작성·분류하는 수고를 줄이기 위한 개인 자료함이다. 파일·텍스트·URL을 넣고 나중에 찾아 원문을 읽거나 별도 메모·결과물로 활용한다.
- 단일 소유자. 맥북 Docker 서버 한 대의 자료함을 스마트폰·태블릿·노트북·데스크톱에서 공유한다. 집/학교를 오가며 개발·시연한다. 현재 범위는 내부 네트워크이며 공용 공개/외부 호스팅은 아니다.
- **RWD-001은 무조건적인 프로젝트 조건:** 모든 추가·수정에서 반응형 영향을 검토하고 관련 화면의 크기별 회귀 결과를 기록한다. 기준 미달·필요 검증 미완료는 완료/운영 배포로 처리하지 않는다. 실험 기능도 동일하다.
- 경량 헥사고날·생성자 DI. domain/application에는 FastAPI·SQLAlchemy·HTTP 클라이언트를 import하지 않는다. 결함은 실패 시험→최소 수정→회귀 검증 순서로 처리한다.
- 원본을 파생 요약/메모로 덮어쓰지 않는다. 저장 확정 전에 완료를 표시하지 않는다. 소스·스키마를 맞추기 위해 운영 DB를 초기화하지 않는다.
- 기존 색상·시스템 폰트·넣기/찾기/공간 3D 상단 메뉴와 별도 3D 화면을 유지한다. 화면 추가/메뉴 변경은 `frontend/src/screenRegistry.tsx`에 등록한다.
- 운영 AI는 기존 ChatGPT Plus의 OAuth 구독 경로만 허용한다. API 키·유료 대체·추가 크레딧 우회를 추가하지 않는다. 확인되지 않은 비용 상태는 호출을 막는다. 실제 Plus 추론은 아직 실증하지 않았다.

## 무엇이 동작하는가

파일/텍스트/공개 URL 저장, 불변 원본과 버전, 문서 추출/OCR·로컬 의미 검색·본문 검색, 읽기/다운로드, 별도 메모/버전/충돌 검사, 주제/수동 관계, Three.js 3D·2D, 처리 큐, 휴지통, 검증된 전체 ZIP 백업/복원, 소유자 인증·세션을 구현했다.

TXT/MD/JSON/CSV/TSV, DOCX/XLSX/PPTX, PDF/사진, HWPX·기본 HWP 등을 처리한다. 구형 Office/ODF/RTF는 LibreOffice 변환을 쓴다. 모든 형식의 완전한 해석은 보장하지 않는다. Google/카카오톡/Instagram의 로그인 계정 수집과 YouTube 자막 연결은 미구현이다.

메모 편집은 원본과 별도다. Word/Excel/PDF 자체를 완전히 편집하는 웹 오피스는 아니다. 원본 다운로드→외부 수정→새 원문 버전 추가가 가능하다.

기능 실험실의 ‘오래된 자료 다시 꺼내기’만 실제 확장 예시이며 기본 꺼짐이다. 후보 카드들은 미구현이다. 사용자는 기억 단서 검색·이어서 하기·새 자료 연결 발견에 관심을 보였으나 **추가 기능 개발은 보류**했다.

## 마지막 완료 작업

추가 계획: `docs/scroll-motion-plan.md`에 스크롤 애니메이션 방식 비교·적용 위치·React/CSS/Motion 예시·감소 모션/반응형 검증안을 정리했다. **계획 문서만 추가했으며 운영 UI 적용·패키지 설치·기능 활성화는 하지 않았다.** 구현 시에는 RWD-001과 기존 실험 기본 꺼짐 절차를 따른다.

1. 검토에서 재현한 6개 결함을 수정했다: 백업 종료 후 잠금 복구, 초안 출처 혼입, 과거 버전 응답 경쟁, 기록 메모 탭→찾기 검색창 누락, 본문 검색 100건 이후 누락, 백업 보관 개수 초과.
2. 백업/복원은 PostgreSQL 세션 잠금으로 활성 작업을 보호하고, 프로세스 종료 후 회수한다. 실제 자식 프로세스를 종료한 복구 시험이 있다. 새 ZIP 검증 후 보관 개수를 적용하며 실패 시 이전 정상 백업을 유지한다.
3. 자료별 새 초안은 `dropmyinfo:draft:source:v2:<document ID>`로 분리했다. 이전 자유 초안/저장 메모 키를 유지하고 충돌 기준 버전을 보존한다.
4. start 시 사설 IP 변경을 감지해 바인딩/HTTPS 호스트/Origin을 함께 갱신한다. 명시적 loopback 설치는 LAN으로 바꾸지 않는다. 상시 네트워크 감시 기능은 아니다.
5. `frontend/src/responsive.css`를 추가했다. 터치 영역, 입력 크기, 표 내부 스크롤, 메뉴 높이, 3D 안내/제목 배치, 모바일 편집 우선 순서와 DOM/키보드 순서를 보완해 운영 웹에 반영했다. prototype CSS는 유지했다.

## 검증과 미검증 구분

2026-12-02에 기록한 결과다. 인계받은 환경에서 다시 확인할 필요가 있으며 여기 적힌 숫자를 새로 실행한 결과로 표현하지 않는다.

- Linux Docker 서버 **125 passed**: `test-results/fixes-2026-12-02/backend-after.txt`.
- 최신 화면 로직 **26 passed**, TypeScript/Vite 빌드·형식 검사 통과: `test-results/responsive-2026-12-02/`.
- 14개 화면×7 viewport = **98개**, 로그인 7개, 더보기 메뉴 7개 측정에서 기준 위반 0. 크기는 320×740, 390×844, 768×1024, 1024×768, 1440×900, 1920×1080, 844×390이다.
- 실제 브라우저에서 자료별 초안 분리/복원, 메모 탭→찾기, 원문 열기, 표 키보드 스크롤을 확인했다. 지연된 과거 원문 응답은 컴포넌트 시험으로 확인했다.
- HTTPS 인증서 검증, 실행 코드/웹 빌드 일치, 인증 없는 자료 접근 401, LAN의 로컬 OAuth/콜백 403, loopback의 일반 API 404를 확인했다.
- **미검증:** 실제 iOS/Android/태블릿 하드웨어·소프트 키보드, 실제 Plus 로그인/추론/추가 비용 경계, 대규모 실문서 성능. 원격 CI 설정은 있지만 실제 원격 CI 실행은 하지 않았다.
- 운영 소유자는 마지막 확인 시 미등록, 운영 자료 0개다. 임의 비밀번호/시안 자료를 넣지 않았다. 인증서 신뢰·최초 코드 확인·본인 비밀번호 등록·ChatGPT 로그인은 소유자 단계다.
- 자동 백업은 새벽 3시(한국 시간)·최근 7개. 소유자 등록 후 서버가 켜져 있을 때 동작한다. 수동·자동 전체 ZIP에 보관 정책이 적용된다.

`docs/implementation-status.md` 앞부분은 예전 기록(110/16)이고 **아래쪽의 최신 추가 기록**을 함께 읽어야 한다. 수정 전 검토 보고서의 결함은 수정 보고서에서 해결됐으며 미해결로 오해하지 않는다.

## 실행 환경·명령

- 서버: FastAPI/SQLAlchemy, PostgreSQL 17/pgvector, Python 3.12, 분리 CPU 워커. 프런트: React/TypeScript/Vite, Three.js. DI 구성은 `backend/dropmyinfo/bootstrap/api.py`.
- `.venv/bin/python`은 준비되어 있다. 시스템 python3 버전을 개발 런타임으로 가정하지 않는다.
- Docker CLI: `/Applications/Docker.app/Contents/Resources/bin/docker`. 기본 PATH에 없을 수 있다. `scripts/dmi`가 PATH를 보완한다.
- 마지막 학교 LAN 확인 주소는 `https://10.9.182.229:8443`. 영구 주소가 아니므로 상태 명령 출력과 실제 인터페이스를 확인한다.
- `./scripts/dmi status`: 상태/주소 검사. `./scripts/dmi start`: 현재 사설 주소 확인+빌드/실행. `./scripts/dmi stop`: 정지하되 데이터 유지.
- **`docker compose down -v`를 운영 프로젝트에서 실행하지 않는다.** 자료는 Docker named volume에 있다.
- 고정 localhost·`.local`·Tailscale은 비교/추천안일 뿐 아직 지원 경로로 추가하지 않았다. 단순히 localhost로 URL을 바꿔도 현재 서비스가 지원하는 것이 아니다.

프런트 검증:

```sh
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run format:check
```

서버 통합 시험은 **운영과 별개인 `dropmyinfo_test`**만 사용한다. 아래 임시 DB는 시험 때 초기화된다. 일회용 preview 서버와 동시에 시험하지 않는다.

```sh
env PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH" docker compose -f compose.test.yaml -p dropmyinfo-tests up -d --wait
PYTHONPATH=backend .venv/bin/python -m pytest tests -q
```

Mac 직접 실행에서는 Docker 전용 문서 변환 시험이 skip될 수 있다. 전체 Linux 125개를 재현하려면 실제 backend 이미지에서 tests/backend/scripts/pyproject와 `.runtime/models`를 읽기 전용으로 마운트하고 테스트 DB 네트워크를 사용한다. 이때 `TEST_DATABASE_URL`은 `postgresql+psycopg://postgres:isolated-test-password@db:5432/dropmyinfo_test`, `PYTHONPATH=/review/backend`, 작업 폴더 `/review`다. 현재 테스트 코드가 읽히도록 backend도 마운트한다. 커버리지를 사용한다면 데이터 파일은 read-only 루트 대신 `/tmp`에 쓴다.

브라우저 검증 도구는 Claude 환경에서 별도 확인한다. 이전 Codex 세션의 CUA 핸들을 재사용할 수 없다. `scripts/dev_preview.py`는 **테스트 DB를 초기화하고 시안 자료를 넣는 loopback 개발 서버**이므로 운영 실행에 사용하지 않는다. 사용 후 자신이 시작한 preview/테스트 DB만 종료한다. 운영 서버와 시안 자료를 섞지 않는다.

## 읽을 문서와 코드 위치

- 설계 기준: `docs/dropmyinfo-implementation-design-v2.1.docx` (DOCX는 Python docx/ZIP XML 등으로 실제 내용을 읽기).
- 최신 상태: `docs/implementation-status.md`.
- 수정 근거·되돌리기: `docs/reviews/2026-12-02/fixes.md`.
- 반응형 필수 조건·검증: `docs/responsive-design.md`, `.github/pull_request_template.md`.
- 집/학교 네트워크 제안: `docs/network-and-demo-guide.md`.
- 확장 절차/템플릿: `docs/feature-development-guide.md`, `docs/templates/`.
- 코드: `backend/dropmyinfo/{domain,application,ports,adapters,bootstrap}`, `frontend/src/{screens,features}` 및 `screenRegistry.tsx`.
- `prototype/`은 보존할 디자인 기준/이전 자료의 출발점이다. 운영 DB 자동 시드는 금지다.

## Git·자료·되돌리기

- 인계 작성 시 **Git 최초 커밋이 없고 프로젝트 파일은 untracked**였다. `git diff`가 비어도 변경/파일이 없는 것으로 해석하지 않는다. 편집 전 로컬 기준 스냅샷/커밋을 준비하는 것을 권장한다. 이번 인계에서 커밋·원격 push·소프트웨어 설치는 하지 않았다.
- 같은 맥북 폴더를 계속 사용하면 Docker 볼륨과 로컬 설정을 이동할 필요가 없다. 다른 PC/클라우드로 옮길 때 Git/소스 ZIP만으로 원본 자료·DB·자격 증명이 이전되지는 않는다.
- `.env`, `.runtime/`, `test-results/`, `.venv/`, 의존성/빌드는 Git ignore 대상이다. 비밀/인증 토큰/최초 코드/개인 자료를 소스 업로드나 인계 문서에 넣지 않는다.
- `.runtime/pre-fixes-20261202.zip`은 수정 전 전체 자료 백업이다. 메타데이터 JSON은 전체 백업이 아니다. 같은 디스크의 백업만으로 기기 고장·분실에 대비할 수 없다.
- 이전 이미지: `dropmyinfo-backend:pre-fixes-20261202`, `dropmyinfo-web:pre-fixes-20261202`, 반응형 직전 `dropmyinfo-web:pre-responsive-20261202`. 상세 복구는 위 문서에 있다. 새 코드와 예전 버그가 있던 이미지를 혼동하지 않는다.

## 인계받은 Claude의 첫 보고

수정 전 사용자에게 목적·필수 규칙·구현 완료/미검증·다음 작업을 짧게 요약한다. 설치/계정 인증 여부와 폴더 접근을 확인하고, 안전한 읽기 전용 상태 확인 및 필요한 기준 시험으로 문서와 현실을 대조한다. 브라우저/테스트 접근이 없으면 그 제한을 밝히며 통과했다고 쓰지 않는다.

현재 추가 기능은 보류이고 네트워크 방식도 선택 전이다. 사용자가 정한 다음 작업을 수행하고, 작업 종료 때 이 문서의 변동 상태와 증거 위치를 갱신한다.

## 인계 방식의 참고 근거

Claude Code 공식 문서는 `CLAUDE.md`의 `@AGENTS.md` import를 지원한다. 따라서 공통 규칙을 복제하지 않고 읽게 하는 작은 진입 파일을 두었다. 최신 버전의 AGENTS 직접 지원 여부와 무관하게 쓸 수 있는 방식이다.

- https://code.claude.com/docs/en/memory
- https://code.claude.com/docs/en/best-practices
- https://code.claude.com/docs/en/quickstart

이 문서는 코드/문서/현재 상태를 인계한다. 이전 대화 전체나 도구 권한의 자동 이관, 100% 무손실 기억을 보장하는 문서는 아니다.


## 최신 홈 개편 — 2026-12-02

위의 추가 기능 보류 기록 이후 사용자 요청으로 기본 홈의 검색+파일 넣기 재구성과 절제된 모션을 구현했다. 후보 기능 전체를 추가한 것은 아니다. 로그인은 소유자 비밀번호 유지, Google 로그인은 비교만 했다. ChatGPT 계정 실증은 계속 미완료다.

- 정의/화면 변경: docs/features/home-search-capture.md, docs/reviews/2026-12-02/home.md.
- frontend/src/screens/Capture.tsx, home.css, Ask/Library의 초기 검색어 전달, screenRegistry 등록을 수정했다.
- frontend/review는 운영 빌드에 포함되지 않는 상태별 시안이다.
- 화면 시험 40개, 아키텍처 1개, 관련 반응형 63개 조합. 실제 OS reduced-motion·iOS/Android 실기기 시험은 별도다.
- 이전 웹 이미지: dropmyinfo-web:pre-home-20261202. DB/원본/메모 스키마 변경 없음.
- 작업 도중 사설 IP가 172.20.10.10에서 192.168.10.90으로 변경되어 기존 configure_network.py로 바인딩·Origin을 함께 갱신했다. 다음 실행 시 현재 주소를 다시 확인한다.

## Design Craft v0 적용 — 2026-12-03

사용자 요청으로 HEADLINE Design의 v0 스킬 v1.0.0을 설치하고 전체 지침을 읽어 홈에 적용했다. Vercel v0 서비스나 외부 호스팅으로 이전하지 않았다. 정의는 docs/features/design-craft-v0.md, 결과는 docs/reviews/2026-12-03/design-craft.md이다.

- 홈을 features/home의 상태 훅·검색·넣기·결과/최근 자료로 분리했다. 스켈레톤·빈 상태 복구·검색 재시도·라이브 안내·지연된 질문 응답의 화면 이동 방지를 추가했다.
- 화면 시험 45개, 아키텍처 1개, 실제 크기 일치와 카드 본문 폭을 확인한 최종 반응형 72조합을 통과했다. source/증거는 test-results/design-craft-2026-12-03에 있다.
- 격리 test DB에서 실제 의미 검색·파일 업로드·저장 확정·동일 원문 열람을 확인했다. 운영 시드·생성 AI 호출·서버 코드·DB 스키마 변경은 없다.
- 실제 OS 움직임 설정·모바일 하드웨어·Plus 계정 추론은 별도다. 구독/비용 경계는 유지한다.
- 롤백 이미지: dropmyinfo-web:pre-design-craft-20261203. 최종 접속 주소와 배포 확인은 보고서와 deployment-check.json을 확인한다.
