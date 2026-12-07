# Tailscale 연결 준비 점검 — 2026-12-07

현재 판정: **맥북의 개인 Tailscale HTTPS 운영 연결 확인.** 아래 준비 단계 기록 이후 사용자 본인이 HTTPS를 활성화했고 백업·검사 후 접속 경로를 전환했다. 실제 두 번째 기기·핫스팟 이동은 후속 확인이다.

## 연결 구성 검사

- 실패 재현: `tests/test_tailscale_access.py` 작성 후 최초 실행에서 대상 구현 파일이 없어 수집 실패함을 확인했다.
- 최소 구현: 읽기 전용 Tailscale 상태 확인, 선택형 Compose overlay, 별도 Caddy 설정. 기존 `scripts/dmi start`와 운영 `.env`는 수정하지 않았다.
- 회귀: `.venv/bin/pytest tests/test_tailscale_access.py tests/test_network_config.py -q` → **23 passed**.
- Compose 실제 합성 시험에서 8090·8080 모두 127.0.0.1에만 바인딩하고 LAN 8443 바인딩이 제거됨을 확인했다. API Origin은 정확한 `.ts.net` HTTPS 주소이며 DB·API·worker 볼륨과 명명 볼륨 목록이 기본 구성과 같았다.
- 운영과 동일한 pinned Caddy 이미지에서 격리된 `--network none` 컨테이너로 `validate` 실행 → **Valid configuration**. 외부 클라이언트 요청이나 운영 변경 없이 검사했다.
- 맥북 `/Applications/Tailscale.app`와 CLI가 없는 상태다. 읽기 전용 확인 명령은 안내 메시지와 종료 코드 1을 반환했다. 계정/피어 JSON을 출력하지 않았다.
- 이번 준비는 운영 자료·DB·메모·AI 비용 설정을 변경하거나 AI를 호출하지 않았다.

## 반응형 및 실제 접속 검사

프런트엔드 코드·표시 내용·화면 배치 변경은 없다. 다만 연결 방식 변경 후 새 HTTPS 주소에서 실제 화면과 연결 복구 동작을 검증해야 하므로 RWD-001의 전체 크기/상태 시험은 **대기**다. 공인 인증서 신뢰·실제 저장·다른 개인 기기 접근·핫스팟 전환 역시 설치/로그인 후 진행한다. 준비 시험만으로 기능 완료나 운영 반영으로 판단하지 않는다.

## 설치·로그인 이후 추가 점검

- macOS standalone 1.106.4 설치와 본인 로그인 후 BackendState=Running, Self.Online=true, Health=[]를 확인했다. 실제 DNSName은 유효한 `.ts.net` 주소다. 계정 이메일·피어 목록은 점검 기록에 복사하지 않았다.
- Serve status는 빈 설정이었다. 검증용 임시 포트를 대상으로 Serve를 켜려던 명령은 자동 승인 검토에서 거절되어 실행되지 않았다. 이후 맥북 루프백에서만 격리 검증을 진행했다.
- HTTPS 인증서 조회는 계정의 TLS 발급 미활성 상태로 실패했다. DNS 관리 화면에서 MagicDNS는 켜져 있고 HTTPS Certificates는 꺼져 있음을 확인했다. Enable 확인창은 기기 주소가 삭제 불가능한 공개 인증서 기록에 남는다고 안내한다. 해당 개인정보 공개 조건의 명시적 동의가 없다는 자동 승인 검토로 최종 버튼 실행이 거절되었으며 사용자에게 조건을 제시하고 승인을 요청했다. 활성화 우회·공개 Funnel·인증서 검사 무시는 하지 않았다.
- 네트워크 전환 결함을 먼저 2개 실패 시험으로 재현했다. Tailscale 모드에서 사설 IP가 사라지거나 바뀌어도 HTTPS Origin을 유지하며 설정 불일치 시 LAN으로 자동 전환하지 않게 수정했다. 시작 전 실제 Tailscale 기기와 저장된 주소·Compose 선택이 맞는지 검사한다. LAN 기본 동작은 설치를 요구하지 않는다.
- 추가 회귀: `tests/test_tailscale_access.py tests/test_network_config.py tests/test_architecture.py` → **29 passed**. 격리 DB의 실제 인증/저장 API에서 Secure·HttpOnly·SameSite=Strict 쿠키, 정확한 HTTPS Origin/CSRF로만 저장 허용, 외부 Origin/이전 LAN Origin/CSRF 누락 거절, AI 요청 0회를 확인했다.
- 루프백 Caddy에서 운영 프런트엔드 빌드를 제공하고 실제 일회용 API/문서 작업자로 연결했다. 운영 DB·비밀번호·OAuth 자격 증명은 사용하지 않았다. 사이트/앱 상태 200, 미인증 자료 조회 401, 위조 로컬 헤더를 넣은 `/local/restore`, `/internal/worker`, `/auth/callback` 403, CSP/nosniff 유지 확인.
- 브라우저 회귀 **67 passed**: 320×568, 375×667, 390×844, 768×1024, 1024×768, 1440×900, 1920×1080, 844×390, 667×375. 빈/정상/긴 초안, 연결 오류, 재연결, 최초 로딩, 저장소 접근 제한, 오프라인 복구, 확정 저장 후 초안 제거와 로그아웃 정리. 가로 넘침 없음·주요 조작 44px·입력 16px 기준 통과. 새 HTTPS 주소의 최종 검증은 아직 대기다.
- 브라우저/서버 결과: `test-results/tailscale/connection/browser.json`, `test-results/tailscale/server.json`. 서버 보고서: 실제 API/작업자, 시험 문서 1개, 모든 문서 외부 AI 비허용, AI 요청 0, 작업자 오류 없음. 시험 종료 후 일회용 DB와 루프백 프록시를 정리했다.
- 운영 `.env`·실행 중 컨테이너·원본·메모는 변경하지 않았다. HTTPS 승인 후 백업 → 최종 연결/화면 검증 → 운영 전환 순서로 이어간다.

## 사용자 HTTPS 활성화 이후 운영 연결

- 사용자가 Enable HTTPS를 직접 누르고 ‘켰어’라고 확인했다. 이후 실제 주소의 공인 인증서 발급을 확인했다. 서명 체인은 공개 CA이며 유효 기간은 2027-03-07까지다. 운영 HTTPS는 수동 인증서 파일을 마운트하지 않고 Tailscale Serve가 관리한다.
- 운영 원본 포함 전체 백업 `1928775c-d0fa-4f08-a67b-7751e25640b7`: READY, 39,363 bytes, 자료 3개, 메모 0개. 비공개 로컬 `.runtime/tailscale-20261207/before-backup.zip`으로 복사했다. 이전 `.env`와 실행 이미지도 같은 비공개 폴더/로컬 이미지 태그에 보관했다. 인증서 개인 키·백업·환경 파일은 Git 제외다.
- 기존 이미지 그대로 API·web의 접속 경로만 전환했다. Docker 포트는 `127.0.0.1:8090`, `127.0.0.1:8080`뿐이며 이전 LAN 8443 바인딩은 제거했다. 원본·DB·메모·AI 설정을 초기화하지 않았다.
- 전환 전후 원본 파일 수 3·문서 수 3·원본 해시·메모 해시와 API/web 이미지 ID가 모두 같았다.
- 루프백 운영 앱 상태 200/소유자 설정 유지와 로컬 관리 경로 403을 확인한 다음 **실제 운영 사이트 8090만** Serve에 연결했다. Serve status는 HTTPS 443의 `/` → `http://127.0.0.1:8090`, Funnel 설정 없음이다. 테스트 포트와 관리 포트는 공유하지 않았다.
- curl 기본 인증서 검증과 Chrome `ignoreHTTPSErrors:false`로 실제 HTTPS 주소를 확인했다. TLS 1.3, secure context, 소유자 설정 유지. 비인증 자료 조회 401, 관리 경로 403을 확인했다.
- 실제 HTTPS 브라우저 검사 **49 passed**: 9개 크기 × 정상/긴 입력/로그인 오류/최초 로딩/연결 오류 5상태=45 + 접근 제한 4개. 가로 넘침 없음, 주요 조작 44px, 입력 16px 기준 통과, JS 오류 없음. 로그인 오류는 브라우저 안에서만 주입했고 실제 운영 로그인·저장 POST는 보내지 않았다. 결과 `test-results/tailscale/https/report.json`.
- 정상 자료함 화면의 격리 프록시 67개 시험과 새 HTTPS 로그인 경계 49개 시험을 함께 반응형 근거로 사용한다. 화면 코드와 운영 JS 번들은 유지했다. 운영 본인 로그인·실제 다른 기기/네트워크 시험은 아직 사용자와 함께 확인할 항목이다.

## 실제 접속 및 복구

`./scripts/dmi status`가 출력하는 HTTPS 주소를 사용한다. Google/Tailscale 로그인과 별개로 기존 자료함 비밀번호가 필요하다. 새 주소의 쿠키 저장소가 다르므로 최초 한 번 다시 로그인한다. 각 다른 본인 기기에는 같은 개인 네트워크의 Tailscale 연결이 필요하다. 맥북과 Docker·Tailscale이 실행 중이어야 한다.

되돌릴 때는 이번 `/` Serve 경로만 `tailscale serve --https=443 off`로 끄고, 비공개 `before.env`를 `.env`로 되돌린 뒤 기본 `compose.yaml`로 API·web만 기존 이미지에서 재생성한다. IP가 바뀌었으면 LAN 설정 확인을 먼저 수행한다. DB·원본 볼륨·로컬 루트 인증서를 삭제하지 않는다. 현재 백그라운드 Serve 설정은 재시작 후 자동 재개하도록 저장됐지만 실제 재부팅/핫스팟 전환은 이번 점검에서 하지 않았다.
