# 집·학교 이동과 발표용 접속 방식

## 현재 상태

맥북의 Docker 서버 한 대가 자료를 보관한다. **2026-12-07 사용자 선택으로 현재 개인 설치는 Tailscale Serve와 공인 HTTPS를 사용한다.** 공용 공개 없이 등록한 본인 기기에서 같은 `.ts.net` 주소로 접속하도록 구성했다. `./scripts/dmi status`가 실제 주소와 기기 일치를 확인한다. 새 설치의 기본 LAN 구성은 유지한다.

각 접속 기기에 Tailscale을 설치하고 같은 개인 네트워크에 로그인해야 한다. 새 HTTPS 주소에는 로컬 루트 인증서를 설치하지 않는다. 기존 자료함 비밀번호는 그대로이며 새 주소에서 다시 로그인한다. 맥북이 깨어 있고 Docker·Tailscale이 실행 중이어야 한다. Wi-Fi·핫스팟 변경 시 Tailscale이 재연결되면 주소는 유지되지만 데스크톱·폰 접속/자료 동기화는 사용자 확인을 마쳤다. 실제 발표 장소의 Wi-Fi/핫스팟 전환은 시연 전에 확인한다. 학교에서 VPN을 허용하는지도 확인한다.

현재 Docker의 사이트 8090과 OAuth/관리 8080은 루프백에만 바인딩했고 Serve는 8090만 연결한다. Funnel·공유기 포트 개방·exit node·subnet router를 사용하지 않는다. HTTPS 발급 전에 사용자가 기기 주소의 공개 인증서 기록 조건을 확인하고 직접 활성화했다. 백업·반응형·원본 보존·복구 근거는 [Tailscale 연결 점검](reviews/2026-12-07/tailscale-preparation.md)에 있다.

## 선택지와 추천

| 방식 | 집·학교 이동 시 편의 | 다른 기기 접속 | 조건 |
|---|---|---|---|
| 기본 LAN 자동 IP 감지 | start 한 번으로 설정 변경, 접속 URL은 바뀔 수 있음 | 같은 LAN에서 가능 | 기존 구현. 현재 선택된 Tailscale 모드에서는 주소를 덮어쓰지 않음 |
| 맥북용 고정 localhost HTTPS | 맥북에서는 장소와 Wi-Fi IP에 무관한 주소 사용 | 다른 기기에서는 localhost를 쓸 수 없음 | localhost용 Docker 포트·TLS 호스트·안전한 Origin 허용을 추가해야 함 |
| Bonjour/mDNS의 `.local` 이름 | IP 숫자 대신 일정한 이름 사용 | 같은 LAN에서 이름 탐색을 지원하면 가능 | 학교의 멀티캐스트/기기 통신 정책 영향. 현재 서버의 호스트 설정도 지원하도록 변경 필요 |
| Tailscale 개인 VPN·MagicDNS·HTTPS | 등록을 유지한 기기의 고정 HTTPS 이름으로 접속 | 등록한 본인 기기에서 가능 | 현재 개인 설치에 적용. 맥북 실제 접속 확인. 각 기기 앱·로그인·인터넷·허용된 네트워크 정책 필요 |

사용자는 이번 과제가 본인 전용 웹사이트임을 확인했고 공개 배포는 진행하지 않기로 했다. Tailscale은 사이트의 HTML·프런트엔드·FastAPI·PostgreSQL을 대체하지 않으며 기존 실제 서버에 연결하는 접속 경로다. AI 추론은 별도로 인터넷과 구독 비용 검증이 필요하다.

다른 기기의 실제 연결과 네트워크 이동을 시연 전에 확인한다. ‘같은 내부망에서만’ 조건은 사용자의 이번 지시에 따라 등록된 개인 VPN 기기까지 확장했고, 맥북 자료 보관 구조는 유지했다. 공용 공개/Funnel은 계속 범위 밖이다.

localhost는 ‘이 브라우저가 실행되는 기기 자신’을 가리킨다. 스마트폰에서 localhost를 열면 맥북이 아니라 스마트폰을 가리킨다. 또한 현재 구성에 `https://localhost:8443`을 단순히 입력하는 것만으로 지원되는 것은 아니다. 도입 시 TLS·포트·Origin을 함께 추가하고 기존 LAN 경로도 회귀 시험해야 한다.

## 발표 준비

1. 발표 전날 맥북의 Docker·자료·검색 모델·백업을 확인한다.
2. 발표용 기기/네트워크 조합에서 직접 접속해본다. 같은 SSID라도 기기 간 통신이 막힐 수 있다.
3. 맥북 화면을 직접 보여주는 경로를 기본으로 준비하고, 모바일 시연은 사전 검증한 학교 LAN 또는 개인 네트워크에서 진행한다.
4. 로컬 파일 저장·읽기·검색과 인터넷이 필요한 ChatGPT 기능을 구분한다. 실제 Plus 권한·비용 검증 전의 AI는 계속 차단한다.
5. 반응형 확인은 `docs/responsive-design.md`의 크기별 수용 기준과 실제 스마트폰·태블릿 시험을 함께 사용한다.

## 공식 참고

- Apple: https://support.apple.com/en-lamr/guide/mac-help/mchlp2322/mac
- Tailscale IP 유지 조건: https://tailscale.com/docs/concepts/ip-and-dns-addresses
- MagicDNS: https://tailscale.com/docs/features/magicdns
- 연결/릴레이 방식: https://tailscale.com/docs/reference/connection-types
- 학교 같은 관리형 무선망에서 사용할 수 있는 기기 간 차단 정책 예: https://www.cisco.com/c/en/us/products/collateral/wireless/unified-wireless-network-sg.html

학교가 실제로 이 정책을 적용했다는 확인은 아니며, 이름만 고정한다고 통신 차단이 해결되는 것은 아니다. 외부 서비스 이용 조건/요금은 도입 시점에 확인한다.
