# 집·학교 이동과 발표용 접속 방식

## 현재 상태

맥북의 Docker 서버 한 대가 자료를 보관하며 본인 기기들이 같은 내부 네트워크에서 접속한다. 학교 Wi-Fi에서는 집과 다른 사설 IP를 받는 것이 정상이다. 현재는 `./scripts/dmi start`가 이전 IP의 유효 여부를 검사하고 필요한 경우 바인딩·HTTPS 호스트·Origin을 함께 갱신한다. `./scripts/dmi status`가 실제 접속 주소를 표시한다.

이 문서는 이후 네트워크 개선안을 비교한 것이다. 이번 반응형 작업에서는 접속 방식·방화벽·공유기·인증서 신뢰·VPN을 변경하지 않았다. 반응형 UI와 네트워크 연결 여부는 별개다.

## 선택지와 추천

| 방식 | 집·학교 이동 시 편의 | 다른 기기 접속 | 조건 |
|---|---|---|---|
| 현재의 자동 IP 감지 | start 한 번으로 설정 변경, 접속 URL은 바뀔 수 있음 | 같은 LAN에서 가능 | 현재 구현됨. 학교의 기기 간 통신 허용 필요 |
| 맥북용 고정 localhost HTTPS | 맥북에서는 장소와 Wi-Fi IP에 무관한 주소 사용 | 다른 기기에서는 localhost를 쓸 수 없음 | localhost용 Docker 포트·TLS 호스트·안전한 Origin 허용을 추가해야 함 |
| Bonjour/mDNS의 `.local` 이름 | IP 숫자 대신 일정한 이름 사용 | 같은 LAN에서 이름 탐색을 지원하면 가능 | 학교의 멀티캐스트/기기 통신 정책 영향. 현재 서버의 호스트 설정도 지원하도록 변경 필요 |
| Tailscale 개인 VPN·MagicDNS | 등록을 유지한 기기의 VPN IP/이름으로 접속 | 등록한 본인 기기에서 가능 | 각 기기 앱·계정·인터넷·허용된 네트워크 정책. 서버 바인딩/TLS/Origin도 VPN 방식에 맞춰 설계 필요 |

**기존 내부망 전용 조건을 유지하고 발표 안정성을 우선하면, 맥북용 localhost 고정 접속을 추가하고 다른 기기는 LAN 접속을 유지하는 조합을 추천한다.** 맥북을 프로젝터에 연결하면 Wi-Fi 주소 변경이나 무선 기기 간 차단에 의존하지 않고 로컬 저장·검색 화면을 보여줄 수 있다. AI 추론은 별도로 인터넷과 구독 연결 검증이 필요하다.

모든 본인 기기에서 집·학교에 상관없이 같은 이름을 쓰는 편의가 더 중요해지면 **Tailscale**을 다음 후보로 추천한다. 맥북에 자료를 보관하는 구조는 유지할 수 있지만, 서로 다른 네트워크에서도 연결되는 개인 VPN을 허용하므로 앞서 정한 ‘같은 내부망에서만’ 조건을 변경하는 선택이다. 공용 공개/Funnel은 개인 자료함의 범위에 포함하지 않는다. 학교에서 VPN을 허용하는지도 확인해야 한다.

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
