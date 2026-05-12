# Deploy — 사내망 HTTPS

플랫폼을 사내망 IP 로 HTTPS 노출하기 위한 Caddy reverse proxy 구성.

## 아키텍처

```
[브라우저]
   │ HTTPS :443
   ▼
[Caddy reverse proxy]  ── /api/*   ──►  127.0.0.1:8000  (uvicorn, HTTP)
                       └─ 그 외     ──►  user-frontend/dist  (정적 빌드)
```

같은 origin (https://HOST_IP/) 으로 frontend + API 가 다 묶이므로 CORS / cookie 문제 없음, SSE 도 일반 fetch 처리.

## 1. 사전 준비

### Caddy 설치

```bash
# Mac
brew install caddy

# Debian / Ubuntu
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install caddy

# RHEL / Rocky
dnf install 'dnf-command(copr)' && dnf copr enable @caddy/caddy && dnf install caddy

# 어떤 OS 든 작동하는 fallback: https://caddyserver.com/download 에서 단일 binary 다운로드
```

### Frontend 빌드

```bash
cd user-frontend
npm install
npm run build
# → user-frontend/dist/ 생성
```

### Backend 운영 모드 실행

```bash
cd backend
ADMIN_TOKEN=... GOOGLE_API_KEY=... uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- `--host 127.0.0.1` — 외부에서 직접 backend 로 못 들어오게 막음 (Caddy 통해서만)
- `--reload` 없음 (운영용)
- 재시작 정책은 systemd / launchd / supervisor 등으로 별도 설계 권장

## 2. Caddyfile 환경 치환

`deploy/Caddyfile` 의 placeholder 3개를 환경값으로 치환합니다:

| placeholder | 의미 | 예 |
|---|---|---|
| `HOST_IP` | 노출할 사내 IP | `10.0.0.10` |
| `FRONTEND_DIST` | 빌드 산출물 절대경로 | `/Users/.../multi-agent-system/user-frontend/dist` |
| `BACKEND_PORT` | uvicorn 포트 | `8000` |

한 줄 sed:

```bash
cd deploy
sed -e 's|HOST_IP|10.0.0.10|g' \
    -e 's|FRONTEND_DIST|/abs/path/to/user-frontend/dist|g' \
    -e 's|BACKEND_PORT|8000|g' \
    Caddyfile > Caddyfile.local
```

`Caddyfile.local` 은 환경별 값 들어가 있으니 `.gitignore` 대상.

## 3. Caddy 실행

```bash
# foreground (테스트용)
sudo caddy run --config deploy/Caddyfile.local

# 백그라운드 (운영, systemd 환경)
sudo cp deploy/Caddyfile.local /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

- `:443` 바인딩에 sudo 필요. 또는 1회성 capability:
  ```bash
  sudo setcap 'cap_net_bind_service=+ep' $(which caddy)
  ```
- 첫 실행 시 Caddy 가 internal CA + 호스트 인증서 자동 생성. 로그에 `provisioning` 류 메시지 한 번 뜨고 즉시 listen.

## 4. CA 신뢰 — 브라우저 경고 제거

Caddy 가 만든 root CA 를 사내 클라이언트들에 설치하면 "안전하지 않음" 경고가 사라집니다.

### 호스트 머신 (Caddy 실행 머신) — 자기 자신에서 접속할 때

```bash
sudo caddy trust
```

OS 신뢰 저장소에 root CA 등록. 호스트에서 `https://HOST_IP/` 바로 무경고 접속.

### 사내 다른 사용자 머신 — root CA 배포

1. **호스트에서 root CA 추출**:
   - Mac: `~/Library/Application Support/Caddy/pki/authorities/local/root.crt`
   - Linux (caddy user): `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`
   - Windows: `%AppData%\Caddy\pki\authorities\local\root.crt`
2. **사용자 머신으로 전달** (이메일, 사내 파일 공유, 인사이드 SMB 등)
3. **각 OS 별 설치**:
   - **Mac**: 더블클릭 → "키체인 접근" → "시스템" → 항목 우클릭 → 항상 신뢰
   - **Windows**: 더블클릭 → "Install Certificate" → "Local Machine" → "Trusted Root Certification Authorities"
   - **Linux**: `/usr/local/share/ca-certificates/` 에 복사 → `sudo update-ca-certificates`
   - **iOS**: AirDrop / 이메일로 보내 더블탭 → 설정 → 일반 → VPN 및 디바이스 관리 → 설치 → 설정 → 일반 → 정보 → 인증서 신뢰 설정 → 토글 on
   - **Android**: 다운로드 → 설정 → 보안 → 인증서 → 사용자 인증서 설치 → CA 인증서로 추가

각 사용자에 한 번만 설치하면 그 머신에서는 평생 무경고.

### CA 설치 안 하고 그냥 쓰기

브라우저 첫 접속 시 "안전하지 않음" 경고 화면에서:
- Chrome / Edge: 고급 → "HOST_IP(으)로 계속 진행 (안전하지 않음)"
- Firefox: 고급 → 위험을 감수하고 계속 진행
- Safari: 세부 정보 보기 → 웹사이트 방문

한 번 통과하면 그 도메인은 그 브라우저에서 dismiss 상태로 기억해 매번 클릭 안 해도 됨. 실 운영시엔 root CA 설치 권장.

## 5. 사내 방화벽

`:443` 인바운드가 사내망 내에서 열려있어야 합니다:
- 호스트 OS 방화벽 (`ufw allow 443/tcp`, `firewall-cmd --add-port=443/tcp --permanent`, mac 시스템 환경설정의 방화벽)
- 사내 라우터 / 스위치 ACL — NW 팀에 IP + 포트 확인
- VPN / Zero Trust 게이트웨이가 있으면 그쪽 ACL 도

`netstat -an | grep 443` 으로 Caddy 가 LISTEN 상태인지 먼저 확인.

## 사내 CA 가 이미 있는 경우

`tls internal` 자리에 회사 PKI 가 발급한 인증서로 대체:

```caddy
https://HOST_IP {
    tls /etc/ssl/internal/host.crt /etc/ssl/internal/host.key
    ...
}
```

발급 요청 시 SAN (Subject Alternative Name) 필드에 `IP:HOST_IP` 가 반드시 포함돼야 합니다 (CN 만으론 최신 브라우저 거부). 회사 PKI 팀에 "IP SAN 포함된 server cert" 요청.

## 한계 / 알아둘 것

- **단일 호스트 가정**. 여러 호스트면 로드밸런서 (HAProxy / LB / ALB) → Caddy → 백엔드 구조로 확장.
- **SSE streaming 이 핵심 기능** — `flush_interval -1` 설정이 그 보장. 버퍼링 발생하면 채팅에 토큰이 한 번에 몰려옴. 다른 reverse proxy 쓰면 동일 옵션 (nginx `proxy_buffering off`, HAProxy `option http-no-delay`).
- **HTTP/3 (QUIC)** Caddy 가 자동 활성화. 사내 방화벽이 UDP/443 도 허용해야 효과 있음. 막혀 있어도 HTTPS/TCP fallback 으로 정상 동작.
- **Caddy internal CA cert 유효기간** 90일 자동 갱신. 호스트 다운된 상태로 90일 넘기면 만료되니 운영 모니터링 필요.

## 다음 단계 — 미진행 작업

- 백엔드 / Caddy 시스템 서비스 (systemd unit) 등록 — `deploy/systemd/` 추가 예정
- Docker compose 버전 (Caddy + backend + 프론트 빌드 단계 다 컨테이너로) — 별도 PR
- 운영 모니터링 (Caddy 로그 → Loki, backend 의 /health 헬스체크 prometheus 등) — Phase 4
