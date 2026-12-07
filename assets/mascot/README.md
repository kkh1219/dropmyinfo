# 캐릭터 작업 파일

## 현재 운영 기준 — 2026-12-07

22번 웹 GLB가 인증된 실제 홈에 연결되어 있다.39뼈·121,135삼각형·8클립·13,796,536바이트이며 원본/Blender 파일은 보존한다. 웹 코드에서 손 모은 자세·얼굴 기준 시선·혀 수거·호흡/깜빡임/표정·인사/갸웃/무작위 걷기를 추가했다. 아래 번호별 기록의 “미연결/다음 단계”는 제작 당시 상태다.20번 실제 축 회전/분리 꼬리는 거절된 시안이며 현재 운영 기준이 아니다.

[현재 구현 현황](../../docs/implementation-status.md), [운영 연결](../../docs/reviews/2026-12-07/gecko-production-home.md), [실제 저장 통합](../../docs/reviews/2026-12-07/mascot-integration.md)을 따른다. 환경 기본값은 비활성이며 승인된 맥북에서만 활성화했다. 실제 휴대폰/GPU·추가 미관 검토와 사계절 색상은 후속이다.

## 제작 당시 체크포인트 기록

## 22번 — 승인한 21번의 웹 자산 준비

`checkpoints/gecko-22-web-ready.blend`와 `export/gecko-22-web.glb`에 웹 경량화 결과를 저장했다. 삼각형 245,449→121,135개, 최대 4개 뼈 연결, 2048px 이하 텍스처, 뼈 39개와 8개 동작 클립이다. 웹 GLB는 약 13.8MB다. 원형 눈·기존 입/혀·이어진 꼬리를 보존했고 표면/Three.js 재로딩 검사 31개를 통과했다. 꼬리 반복과 입/혀는 동시에 사용할 수 있다. [상세 검증과 클립](../../docs/reviews/2026-12-06/gecko-web-export.md), [입·혀 미리보기](../../docs/history/evidence/gecko-web-export/web-mouth-tongue.mp4), [꼬리 반복](../../docs/history/evidence/gecko-web-export/web-tail-orbit-loop.mp4). 실제 앱 연결·GPU/모바일 성능·반응형 확인은 다음 단계다. 기존 운영/시안 화면은 교체하지 않았다.

## 21번 — 뿌리 고정, 이어진 꼬리의 원형 흔들기

사용자가 20번의 분리 꼬리와 실제 축 회전을 거절했다. `checkpoints/gecko-21-connected-tail-orbit.blend`는 19번의 이어진 피부를 사용하며 뿌리 두 관절은 고정하고 뒤쪽 세 관절만 조금씩 굽혀 끝이 원을 그리게 한다. 원형 경로 지름은 약 15cm, 끝 방향 변화는 최대 약 15도다. 열고 스페이스바를 누르면 수정한 꼬리를 약 5.7초 동안 바로 본다. 29개 조건을 통과했고 기존 팔·눈·입·혀를 보존한다. 미관 검토와 웹 연결은 별도다. [검토 기록](../../docs/reviews/2026-12-06/gecko-connected-tail-orbit.md), [30fps 미리보기](../../docs/history/evidence/gecko-tail-orbit/connected-tail-orbit.mp4). 아래 20번의 실제 축 회전/별도 꼬리 구조는 후속 기준이 아니다.

## 20번 — 전신·꼬리 동작 점검

`checkpoints/gecko-20-fullbody.blend`를 열고 스페이스바를 누르면 약 14.6초 동안 팔·전신·꼬리 흔들기·떠오르기·세 바퀴 회전·착지·기존 입과 혀를 점검한다. 승인한 19번에서 수평 회전 제어와 닫힌 별도 꼬리/본체 접속부를 준비했다. 176개 조건을 통과했으며 원래 얼굴·눈·입·혀와 바깥 표면 좌표·텍스처는 보존했다. 자세에 따라 접속부 경계는 보일 수 있고 최종 미관 검토와 웹 내보내기는 별도다. [검증과 프레임](../../docs/reviews/2026-12-06/gecko-fullbody.md), [회전 미리보기](../../docs/history/evidence/gecko-fullbody/flight-preview.mp4).

## 19번 — 관절 주름과 눈 경계 정리

`checkpoints/gecko-19-joint-polish.blend`는 승인한 18번에서 턱 옆 벌어짐·목·허리·양쪽 다리의 날카로운 접힘과 눈 아래 조각을 함께 다듬은 2단계 검토본이다. 열고 스페이스바를 누르면 고개·목·허리·양쪽 다리·눈·기존 입과 혀를 차례로 점검한다. 34개 저장 파일 검사를 통과했으며 사용자 미관 승인은 별도다. 입·혀의 형태와 타이밍, 원형 홍채·동공과 눈알·꼬리 관절은 유지한다. 웹사이트에는 아직 연결하지 않았다. [검토와 프레임 안내](../../docs/reviews/2026-12-06/gecko-joint-polish.md).

## 18번 — 입과 혀가 이어지는 동작

`checkpoints/gecko-18-smooth-tongue.blend`는 입이 반쯤 열릴 때부터 혀가 나오고 입 벌림과 발사가 겹치도록 조정한 검토본이다. 발사를 2프레임에서 3프레임으로 늘리고 가감속을 부드럽게 해 최고 속도를 약 17% 낮췄다. 1프레임에서 열리며 스페이스바로 재생한다. 10프레임 최대 확장·15프레임 회수·29프레임 닫힘이다. 기존 입·혀 끝 형태는 유지하며 사용자 동작 검토는 별도다. [검토 기록](../../docs/reviews/2026-12-06/gecko-smooth-tongue.md), [실제 속도 영상](../../docs/history/evidence/gecko-tongue-smooth/motion-preview.mp4).

## 17번 — 혀 전체 늘이기 검토본

사용자 손그림에 맞춰 16번의 삽 모양을 수정한 `checkpoints/gecko-17-whole-tongue.blend`를 추가했다. 짧은 혀는 넓은 시작에서 끝으로 좁아지고, 발사 시 혀 전체가 길어지며 넓은 몸통에서 끝으로 좁아진다. 입·눈·몸·꼬리와 뼈 동작은 유지한다. 파일은 10프레임에서 열리고 20프레임 발사·23프레임 회수를 확인한다. 사용자 미관 승인과 웹 연결은 남아 있다. [검토 기록](../../docs/reviews/2026-12-06/gecko-whole-tongue.md). 아래 16번은 과거 검토본으로 보존한다.

## 입·혀 후속 검토 — 2026-12-06

사용자가 15번의 입 벌리기 모양을 승인했다. 혀는 참고 이미지에 맞춰 `checkpoints/gecko-16-volumetric-tongue.blend`에 별도로 수정했다. 넓고 도톰한 둥근 끝·아래로 휜 짧은 모양·발사 시 펴짐/확장·회수 후 복귀를 포함한다. 파일은 입과 혀가 보이는 10프레임에서 열리며 스페이스바로 기존 동작을 재생할 수 있다. 새 혀의 사용자 미관 승인은 아직 받지 않았다. 아래 과거 15번의 “입 미승인” 기록보다 이 항목이 우선한다. [검토와 재생성](../../docs/reviews/2026-12-06/gecko-volumetric-tongue.md).

## 최신 Meshy 계열 — 2026-12-06

아래 손을 모은 이전 모델과 별도 계열이다. `source/gecko-apose-rigged.glb`는 사용자가 제공한 Meshy 원본 사본이며 덮어쓰지 않는다. `checkpoints/gecko-14-round-iris.blend`는 사용자 검토를 통과한 원형 홍채/구체 눈알·눈 관절·꼬리 연결 상태다. 뼈 35개(원래 몸 24개·꼬리 9개·눈 2개)를 유지한다. 원래 텍스처가 보이는 눈 경계에 맞춰 잘리던 문제를 완전한 원형 홍채와 동공으로 보완했다.

`checkpoints/gecko-15-mouth-tongue.blend`는 입·혀의 별도 검토본이다. 1–48프레임 재생으로 입 열기·혀 발사·회수·닫힘을 확인할 수 있다. 사용자 미관 승인은 아직 받지 않았다. 재생성 도구는 `scripts/mascot/gecko/`, 검토 결과는 `docs/reviews/2026-12-06/gecko-mouth-tongue.md`에 있다. 현재 운영 앱과 예전 브라우저 review 모델에 자동 적용하지 않았다. 최신 이력은 `docs/history/DEVELOPMENT_LOG.md`를 확인한다. 아래 기록은 이전 시안 당시 상태로 보존한다.

- source/mascot-original.glb: 사용자가 제공한 원본. 덮어쓰지 않는다.
- work/mascot-rig.blend: Blender 5.3에서 만든 기본 관절 작업본. 원본과 별도이며 텍스처가 포함돼 있다.
- export/mascot-rig.glb: 30,000개 삼각형, 10개 관절, 1024px 텍스처를 가진 약 1.83MB의 웹 시험용 모델. 애니메이션 클립은 넣지 않았고 관절을 코드로 제어한다.
- export/mascot-color.jpg: 작업본의 작은 색상 텍스처.

현재 확인한 범위는 머리·목·몸·꼬리의 작은 움직임이다. Idle_Breathe, Look_Test, Tail_Test 액션은 .blend에 포함한다. Blender를 직접 조작하지 않아도 격리된 관절 시험 페이지에서 정지/호흡/머리/꼬리를 볼 수 있다.

입·눈의 독립 관절, 붙은 팔 분리, 혀, 꼬리 프로펠러 전체 회전, 업로드/실제 AI 작업과의 연결은 아직 준비되지 않았다. 현재 파일을 최종 캐릭터 리깅 완료본으로 설명하지 않는다. 기존 손을 모은 자세는 유지한다.

작업 절차는 docs/features/mascot-placement.md와 docs/reviews/2026-12-05/mascot-placement.md를 따른다. scripts/mascot의 스크립트는 맥북 Blender 전용이며 Docker 서버에서 실행하지 않는다. 생성된 시안은 운영 빌드에 포함되지 않는다.

## 추가: 독립 관절 작업본 (MASCOT-002)

work/mascot-articulated.blend와 export/mascot-articulated.glb는 22개 관절을 가진 별도 작업본이다. 입·혀·눈·팔·꼬리 회전의 시험 액션/브라우저 제어를 추가했다. 얼굴·발·꼬리는 기존 형상을 사용하고, 붙었던 팔과 가슴 접촉 면은 새로 만들었다. 이 면을 원본과 완전히 같은 표면이라고 설명하지 않는다. 접합선의 시각적 다듬기와 운영의 저장/분석 이벤트 연결은 남아 있다.

/review/mascot-model.html?asset=articulated에서 확인한다. 실제 저장·AI 분석이 없는 격리된 작업본이며, 기본 작업본은 위의 mascot-rig 파일로 계속 보존한다. 상세 범위: docs/features/mascot-articulation.md.

## 최신 모델의 웹 조작 확인

로컬 review 서버의 `/review/mascot-model.html?asset=gecko`가 22번 GLB를 읽는다. 처음 정지 상태에서 시선 따라가기·혀 조준·꼬리 반복을 선택한다. 마우스/터치/방향키·Enter와 동작 줄이기를 지원하며 기존 모델/운영 홈과 분리한다. 자세한 검증은 [웹 조작 기록](../../docs/reviews/2026-12-06/gecko-web-interaction.md)이다.
