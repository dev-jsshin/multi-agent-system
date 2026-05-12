# gws_mail — Gmail MCP 서버

플랫폼에 붙여 자연어로 "어제 받은 메일 정리 / 장과장한테 답장 초안" 같은 메일 작업을 처리하는 MCP 서버. Gmail API v1 wrap.

## 노출 도구

| Tool | 용도 | 위험도 |
|---|---|---|
| `list_messages` | Gmail q 문법 검색 | 안전 |
| `list_unread` | 안 읽은 메일 (편의) | 안전 |
| `get_message` | 본문 + 헤더 + 첨부 메타 | 안전 |
| `send_message` | **메일 발송** (수신 후 취소 불가) | 위험 |
| `create_draft` | 임시저장 — 직접 보내지 않음 | 안전 |
| `archive_message` | INBOX 라벨 제거 (보관) | 안전 |
| `trash_message` | 휴지통 (30일 복구 가능) | 주의 |
| `mark_read` | 읽음/안읽음 토글 | 안전 |
| `add_label` / `remove_label` | 라벨 변경 (없으면 생성) | 안전 |
| `list_labels` | 사용 가능 라벨 목록 | 안전 |

영구 삭제는 도구 미노출 — Gmail UI 또는 별도 `gmail.delete` scope 추가 시.

## 설치 + 인증

```bash
cd mcp_servers/gws_mail
uv sync

# 같은 OAuth client 재사용 (booking/drive 와 동일 credentials.json)
cp ../gws_booking/credentials.json .

# 첫 OAuth (gmail.modify scope 동의 브라우저 1회)
uv run python auth.py
# → token.json 생성

# 검증
uv run mcp dev server.py
# 브라우저 → Tools 탭 → list_unread 호출
```

## 플랫폼 등록

```bash
TOKEN=$(grep '^ADMIN_TOKEN=' backend/.env | cut -d= -f2-)
curl -s -X POST http://localhost:8000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "gws_mail",
    "transport": "stdio",
    "command": "uv",
    "args": ["run", "--directory", "/abs/path/mcp_servers/gws_mail", "python", "server.py"],
    "description": "Gmail 검색·읽기·라벨·답장·발송"
  }'
```

등록 후 백엔드 재시작 → 플랫폼 에이전트 `mail_handler` 가 사용 가능.

## 환경변수 (선택)

| 키 | 의미 |
|---|---|
| `MAIL_FROM` | 발송 From 헤더 (지정 안 하면 인증된 본인 주소) |
| `MAIL_SIGNATURE` | 발송 본문 끝에 자동 append 할 시그니처 |

## 한계

- **단일 사용자 OAuth** — 본인 메일함만. Workspace admin delegation 은 별도 작업.
- **영구 삭제 미노출** — 의도. 휴지통까지만.
- **첨부 다운로드** 미구현 — 메타데이터만 (`filename / mime_type / size_bytes`). 다운로드 필요해지면 별도 도구 추가.
- **답장 threading** 은 In-Reply-To / References / threadId 기반. 보낸 메일이 원본 답장으로 묶이지만 받는 쪽 메일 클라이언트가 표준 따라야 함 (대부분 OK).
