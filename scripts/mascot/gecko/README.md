# Meshy 캐릭터 검토본 재생성

## 최신 21→22: 웹용 자산 준비

`python3 scripts/mascot/gecko/rebuild_web_export.py --video`는 승인한 21번에서 실패 기준 확인 → 표면/2048px 텍스처 경량화와 4개 뼈 연결 맞춤 → 원본 표면 비교 → 혀 모프/뼈 60Hz GLB → 실제 Three.js 170 로더/믹서 검증 → Blender 재수입 렌더/영상 순으로 진행한다. `--no-render`는 렌더를 생략한다. Blender는 `BLENDER_BIN`, Python은 `WEB_VALIDATION_PYTHON`으로 바꿀 수 있다. Node와 기존 `frontend/node_modules/three`, Python NumPy/SciPy/Pillow가 필요하며 새 패키지를 설치하거나 외부로 모델을 보내지 않는다. 출력은 checkpoints의 22번·export의 새 GLB 및 `test-results/gecko-web-export/`다. 기존 21번과 운영/review UI는 덮어쓰지 않는다. 6개 원본 표면 조건과 25개 웹 런타임 조건을 검사한다. 단순 상위 가중치 제거와 Blender 상대 모프의 직접 내보내기 문제를 구분해 처리한다. 자세한 사용·한계는 `docs/reviews/2026-12-06/gecko-web-export.md`를 따른다.

## 최신 19→21: 고정 뿌리의 원형 흔들기

`python3 scripts/mascot/gecko/rebuild_tail_orbit.py --video`는 거절된 20번의 실패를 먼저 재현하고, 승인한 19번의 이어진 표면에서 21번을 제작한다. 첫 두 꼬리 뼈는 고정하며 Tail.03/04/05의 제한된 두 방향 굽힘으로 끝의 원형 위치 궤적을 맞춘다. 표면·UV·가중치·39개 휴식 뼈는 바꾸지 않고 29개 조건을 검사한다. 출력은 `test-results/gecko-tail-orbit/`이며 기본 재생은 꼬리만 즉시 확인한다. `--no-render`는 정지 렌더를 생략한다. 기존 20번 제작 도구는 역사 보존용으로 두며 그 분리/축 회전 구조를 후속 웹 내보내기에 사용하지 않는다.

## 최신 19→20: 3단계 전신·꼬리

`python3 scripts/mascot/gecko/rebuild_fullbody.py`는 승인한 19번에서 복합 자세·기울어진 꼬리 축의 실패를 재현한 뒤 수평 제어와 닫힌 별도 꼬리/본체 접속부를 준비한다. 바깥 정점·기존 UV와 연결부 밖 삼각형을 보존하고 176개 조건 및 0.5프레임 공중 동작 검사를 실행한다. 출력은 `test-results/gecko-fullbody/`의 .blend·JSON·렌더다. `--video`는 실제 속도 MP4를 만들고 `--no-render`는 정지 렌더를 생략한다. 웹 경량화와 드라이버 굽기·GLB 재로딩은 별도다. 상세: `docs/reviews/2026-12-06/gecko-fullbody.md`.

## 최신 18→19: 2단계 관절 주름과 눈 경계

`python3 scripts/mascot/gecko/rebuild_joint_polish.py`는 승인한 18번에서 시작한다. 변형 거칠기·입술 접합·눈 경계의 실패를 재현하고, 국소 가중치와 눈 절단 띠를 다듬어 저장한 뒤 원래 입·혀 보존을 포함한 34개 검사를 실행한다. `--no-render`는 정지 렌더만 생략한다. 점검 액션의 11개 관절 자세와 원래 입·혀 액션을 모두 보존하며 출력은 `test-results/gecko-polish/`다. 변경 범위·되돌리기·웹 연결의 남은 검증은 `docs/reviews/2026-12-06/gecko-joint-polish.md`를 따른다.

입력은 보존된 `assets/mascot/checkpoints/gecko-14-round-iris.blend`다. 원본을 덮어쓰지 않고 `test-results/gecko-mouth-review/`에 15번 검토본·검증 JSON·렌더를 만든다. Blender 5.3과 Blender에 포함된 NumPy를 사용한다.

저장소 최상위 폴더에서 `python3 scripts/mascot/gecko/rebuild.py`를 실행한다. macOS 기본 Blender 경로를 사용하며 다른 설치는 `BLENDER_BIN` 환경 변수로 지정할 수 있다. 출력은 Git에서 제외된 작업 폴더이고, 검토 후 주요 결과만 checkpoints와 evidence에 별도로 보관한다.

순서는 표면 검사 → 기존 웃는 곡선의 연결된 모서리 경로 선택 → 입 경계 분리/가중치/입 안쪽/혀/관절 생성 → 저장 파일 재로딩 검사 → 정면/사선/혀 확장 렌더다. 실제 사용자 미관 승인과 앱 통합은 자동 검사와 별개다. 이 스크립트는 특정 승인 모델의 좌표에 맞춘 제작 도구이며 임의 캐릭터용 범용 리깅 도구가 아니다.

## 15→16: 참고 이미지에 맞춘 입체적인 혀

사용자가 승인한 15번의 입 모양을 그대로 두고 혀만 수정한다. `python3 scripts/mascot/gecko/rebuild_volumetric_tongue.py`는 보관된 15번에서 시작해 넓고 도톰한 혀, 아래로 휘는 기본 모양, 발사 때의 펴짐과 회수를 만들고 저장 파일을 검사·렌더한다. 결과는 `test-results/gecko-tongue-volume/`에 생기며 15번을 덮어쓰지 않는다. 검토 후 16번 사본을 checkpoints에 보관한다.

## 16→17: 혀 전체 늘이기와 좁아지는 끝

16번의 삽 모양을 수정하는 후속 단계다. `python3 scripts/mascot/gecko/rebuild_whole_tongue.py`는 보존된 16번에서 혀 표면만 바꾸고 `test-results/gecko-tongue-taper/`에 17번 검토본·검사·렌더를 만든다. 새 형태는 노출된 혀 전체가 늘어나며 짧을 때와 길 때 모두 끝으로 좁아진다. 기존 입·눈·몸·뼈 동작은 유지한다. 입 절반 열림부터 혀가 나오는 웹 타이밍은 후속 작업이다.

## 17→18: 입과 혀의 연속 동작

`python3 scripts/mascot/gecko/rebuild_smooth_tongue.py`는 17번의 형태를 보존하면서 입 벌림·혀 펼치기·발사를 겹치고 발사 최고 속도를 약 17% 낮춘다. 결과는 `test-results/gecko-tongue-smooth/`다. `tongue_timing.py`에 궤적과 기울기를 두며, 실제 프레임 사이의 연속성도 유지한다. 미리보기 영상은 같은 동작을 실제 속도 60fps로 출력하고 검토 파일은 30fps로 유지한다. Blender에서 반개방 연동을 준비한 것이며 실제 웹 연결은 별도다.

## 웹 검토 연결·시선·혀 조준 검증

frontend에서 `npm run dev -- --port 8767 --strictPort`를 실행한 뒤 루트에서 `node scripts/mascot/gecko/verify_web_review.mjs`, `node scripts/mascot/gecko/verify_legacy_review.mjs`, `node scripts/mascot/gecko/verify_web_lifecycle.mjs`를 실행한다. 기존 Chrome/Playwright를 사용하며 필요하면 CHROME_BIN/PLAYWRIGHT_MODULE을 지정한다. 출력은 test-results/gecko-web-interaction이다. 새 화면·과거 모델의 크기/상태·터치/키보드·실제 로딩/컨텍스트 오류와 모의 visibility를 검사한다. 운영 데이터나 AI 호출은 없다.

## 모든 웹 포즈 재생 검사

검토 서버 실행 후 `node scripts/mascot/gecko/verify_web_poses.mjs`로 실제 8개 클립을 일반/동작 줄이기에서 검사한다. `--animated-only`는 일반 재생만 검사한다. 출력은 test-results/gecko-web-poses이며 원래 자산은 수정하지 않는다.
