"""Gmail MCP 서버.

노출 도구 (10개):
    list_messages         — 검색 (Gmail q 문법 + 라벨 필터)
    list_unread           — 안 읽은 메일 (편의 wrapper)
    get_message           — 본문 + 헤더 + 첨부 메타
    send_message          — 새 메일 발송 (reply_to_message_id 주면 스레드 답장)
    create_draft          — 발송 대신 임시저장
    archive_message       — INBOX 라벨 제거 (휴지통 아님)
    trash_message         — 휴지통으로 이동
    mark_read             — 읽음/안읽음 토글
    add_label / remove_label — 라벨 변경 (이름 기준, 없으면 생성)
    list_labels           — 사용 가능한 라벨 목록

설계 노트:
    - 영구 삭제 (delete) 미노출. trash 만. 영구 삭제는 Gmail UI 또는 별도 도구.
    - send_message 는 agent prompt 에서 항상 사용자 본문 확인을 받도록 강제 —
      코드 레벨 confirm 없음 (재발송 자체가 reversible 하지 않은 게 아니라
      "잘못된 본문" 이 문제이므로 LLM 출력 단계에서 막는 게 옳음).
"""
from __future__ import annotations

import base64
import os
import sys
from email.mime.text import MIMEText
from typing import Any, Optional

from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

from auth import gmail_service_for_user

load_dotenv()

mcp = FastMCP("gws-mail")

USER_ID = "me"  # 본인. Workspace admin 이 다른 사용자 대상 작업하려면 변경.

MAIL_FROM = (os.environ.get("MAIL_FROM") or "").strip() or None
MAIL_SIGNATURE = os.environ.get("MAIL_SIGNATURE") or ""


def _log(msg: str) -> None:
    print(f"[gws_mail] {msg}", file=sys.stderr, flush=True)


# ─────────── helpers ───────────


def _header(payload: dict[str, Any], name: str) -> str | None:
    """payload['headers'] 에서 특정 헤더 값."""
    for h in payload.get("headers", []) or []:
        if h.get("name", "").lower() == name.lower():
            return h.get("value")
    return None


def _decode_part(part: dict[str, Any]) -> str:
    """Base64url 인코딩된 part body 를 텍스트로."""
    data = (part.get("body") or {}).get("data")
    if not data:
        return ""
    raw = base64.urlsafe_b64decode(data.encode("ascii") + b"==")
    return raw.decode("utf-8", errors="replace")


def _extract_body(payload: dict[str, Any]) -> str:
    """multipart 메일에서 텍스트 본문을 best-effort 로 추출.

    우선순위: text/plain → text/html (간단히 태그 제거) → 빈 문자열.
    multipart 면 재귀.
    """
    mime = payload.get("mimeType") or ""
    if mime == "text/plain":
        return _decode_part(payload)
    if mime.startswith("multipart/"):
        # 첫 번째 text/plain 우선
        for sub in payload.get("parts", []) or []:
            if sub.get("mimeType") == "text/plain":
                txt = _decode_part(sub)
                if txt:
                    return txt
        # 없으면 첫 text/html
        for sub in payload.get("parts", []) or []:
            if sub.get("mimeType") == "text/html":
                import re

                html = _decode_part(sub)
                return re.sub(r"<[^>]+>", "", html).strip()
        # 그 외 — 재귀
        for sub in payload.get("parts", []) or []:
            txt = _extract_body(sub)
            if txt:
                return txt
        return ""
    if mime == "text/html":
        import re

        html = _decode_part(payload)
        return re.sub(r"<[^>]+>", "", html).strip()
    return ""


def _list_attachments(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """본문 외 첨부 메타데이터 추출 (다운로드는 별도 도구로 확장 가능)."""
    out: list[dict[str, Any]] = []

    def walk(p: dict[str, Any]) -> None:
        filename = p.get("filename") or ""
        body = p.get("body") or {}
        if filename and body.get("attachmentId"):
            out.append(
                {
                    "filename": filename,
                    "mime_type": p.get("mimeType"),
                    "size_bytes": body.get("size", 0),
                }
            )
        for sub in p.get("parts", []) or []:
            walk(sub)

    walk(payload)
    return out


def _format_message(msg: dict[str, Any], include_body: bool = False) -> dict[str, Any]:
    payload = msg.get("payload") or {}
    out: dict[str, Any] = {
        "id": msg.get("id"),
        "thread_id": msg.get("threadId"),
        "snippet": msg.get("snippet"),
        "labels": msg.get("labelIds") or [],
        "internal_date_ms": int(msg.get("internalDate") or 0),
        "from": _header(payload, "From"),
        "to": _header(payload, "To"),
        "cc": _header(payload, "Cc"),
        "subject": _header(payload, "Subject"),
        "date": _header(payload, "Date"),
        "attachments": _list_attachments(payload),
    }
    if include_body:
        out["body"] = _extract_body(payload)
    return out


def _resolve_label_id(svc: Any, name: str) -> str:
    """라벨 이름 → id. 시스템 라벨 (INBOX, UNREAD 등) 도 이름 그대로 사용.
    사용자 라벨이 없으면 생성.
    """
    SYSTEM = {
        "INBOX", "UNREAD", "STARRED", "IMPORTANT", "TRASH", "SPAM",
        "DRAFT", "SENT", "CATEGORY_PERSONAL", "CATEGORY_SOCIAL",
        "CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_FORUMS",
    }
    if name.upper() in SYSTEM:
        return name.upper()
    res = svc.users().labels().list(userId=USER_ID).execute()
    for lbl in res.get("labels", []):
        if lbl.get("name") == name:
            return lbl["id"]
    # 없으면 생성
    created = (
        svc.users()
        .labels()
        .create(userId=USER_ID, body={"name": name, "labelListVisibility": "labelShow"})
        .execute()
    )
    return created["id"]


def _build_raw(
    to: str,
    subject: str,
    body: str,
    cc: Optional[str] = None,
    bcc: Optional[str] = None,
    reply_headers: Optional[dict[str, str]] = None,
) -> str:
    """RFC822 메시지를 base64url 인코딩."""
    body_full = body
    if MAIL_SIGNATURE:
        body_full = f"{body}\n\n{MAIL_SIGNATURE}"
    msg = MIMEText(body_full, "plain", "utf-8")
    msg["To"] = to
    msg["Subject"] = subject
    if MAIL_FROM:
        msg["From"] = MAIL_FROM
    if cc:
        msg["Cc"] = cc
    if bcc:
        msg["Bcc"] = bcc
    if reply_headers:
        for k, v in reply_headers.items():
            msg[k] = v
    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")
    return raw


def _reply_headers(svc: Any, reply_to_message_id: str) -> tuple[str, dict[str, str]]:
    """답장 시 In-Reply-To / References / thread_id 계산."""
    m = (
        svc.users()
        .messages()
        .get(
            userId=USER_ID,
            id=reply_to_message_id,
            format="metadata",
            metadataHeaders=["Message-Id", "References", "Subject"],
        )
        .execute()
    )
    payload = m.get("payload") or {}
    msg_id = _header(payload, "Message-Id") or ""
    refs = _header(payload, "References") or ""
    new_refs = (refs + " " + msg_id).strip() if msg_id else refs
    headers = {}
    if msg_id:
        headers["In-Reply-To"] = msg_id
    if new_refs:
        headers["References"] = new_refs
    return m["threadId"], headers


# ─────────── tools ───────────


@mcp.tool()
def list_messages(
    user_id: int,
    query: Optional[str] = None,
    label: Optional[str] = None,
    max_results: int = 20,
    include_body: bool = False,
) -> list[dict[str, Any]]:
    """Gmail 검색.

    Args:
        query: Gmail 검색 문법. 예시:
            "from:장과장 has:attachment newer_than:7d"
            "subject:'영수증' before:2026/01/01"
            "is:unread label:중요"
        label: 라벨 이름 또는 시스템 라벨 (INBOX, UNREAD, STARRED, SPAM, TRASH...)
        max_results: 기본 20 (최대 500)
        include_body: True 면 본문까지 fetch. False (기본) 는 메타데이터만 — 빠름.

    Returns:
        [{id, thread_id, snippet, from, to, subject, date, labels, ...}]
    """
    svc = gmail_service_for_user(user_id)
    label_ids: list[str] = []
    if label:
        label_ids = [_resolve_label_id(svc, label)]
    res = (
        svc.users()
        .messages()
        .list(
            userId=USER_ID,
            q=query or "",
            labelIds=label_ids or None,
            maxResults=max(1, min(max_results, 500)),
        )
        .execute()
    )
    ids = [m["id"] for m in (res.get("messages") or [])]
    out: list[dict[str, Any]] = []
    for mid in ids:
        m = (
            svc.users()
            .messages()
            .get(
                userId=USER_ID,
                id=mid,
                format="full" if include_body else "metadata",
                metadataHeaders=(
                    None
                    if include_body
                    else ["From", "To", "Cc", "Subject", "Date"]
                ),
            )
            .execute()
        )
        out.append(_format_message(m, include_body=include_body))
    return out


@mcp.tool()
def list_unread(user_id: int, max_results: int = 20) -> list[dict[str, Any]]:
    """안 읽은 메일. list_messages(label='UNREAD') 의 편의 wrapper."""
    return list_messages(
        user_id=user_id, query=None, label="UNREAD", max_results=max_results
    )


@mcp.tool()
def get_message(user_id: int, message_id: str) -> dict[str, Any]:
    """특정 메일의 본문 + 헤더 + 첨부 메타."""
    svc = gmail_service_for_user(user_id)
    m = svc.users().messages().get(userId=USER_ID, id=message_id, format="full").execute()
    return _format_message(m, include_body=True)


@mcp.tool()
def send_message(
    user_id: int,
    to: str,
    subject: str,
    body: str,
    cc: Optional[str] = None,
    bcc: Optional[str] = None,
    reply_to_message_id: Optional[str] = None,
) -> dict[str, Any]:
    """메일 발송. **호출 전에 사용자에게 본문/수신자 확인 받기.**

    Args:
        to: 수신자 이메일. 여러 명이면 콤마로.
        subject: 제목
        body: 본문 (plain text)
        cc / bcc: 선택
        reply_to_message_id: 주면 그 메일에 답장으로 — Subject 에 "Re:" 자동 prefix,
            In-Reply-To/References 헤더 + threadId 가 세팅돼 받는 사람 메일함에서
            동일 스레드로 묶임.
    """
    svc = gmail_service_for_user(user_id)
    thread_id: Optional[str] = None
    reply_headers: dict[str, str] = {}
    final_subject = subject
    if reply_to_message_id:
        thread_id, reply_headers = _reply_headers(svc, reply_to_message_id)
        if subject and not subject.lower().startswith("re:"):
            final_subject = f"Re: {subject}"
    raw = _build_raw(to, final_subject, body, cc=cc, bcc=bcc, reply_headers=reply_headers)
    body_dict: dict[str, Any] = {"raw": raw}
    if thread_id:
        body_dict["threadId"] = thread_id
    sent = svc.users().messages().send(userId=USER_ID, body=body_dict).execute()
    _log(f"sent message {sent.get('id')} to {to}")
    return {
        "id": sent.get("id"),
        "thread_id": sent.get("threadId"),
        "label_ids": sent.get("labelIds"),
    }


@mcp.tool()
def create_draft(
    user_id: int,
    to: str,
    subject: str,
    body: str,
    cc: Optional[str] = None,
    bcc: Optional[str] = None,
    reply_to_message_id: Optional[str] = None,
) -> dict[str, Any]:
    """발송 대신 임시저장. send_message 와 인자 동일."""
    svc = gmail_service_for_user(user_id)
    thread_id: Optional[str] = None
    reply_headers: dict[str, str] = {}
    final_subject = subject
    if reply_to_message_id:
        thread_id, reply_headers = _reply_headers(svc, reply_to_message_id)
        if subject and not subject.lower().startswith("re:"):
            final_subject = f"Re: {subject}"
    raw = _build_raw(to, final_subject, body, cc=cc, bcc=bcc, reply_headers=reply_headers)
    msg_body: dict[str, Any] = {"raw": raw}
    if thread_id:
        msg_body["threadId"] = thread_id
    draft = (
        svc.users()
        .drafts()
        .create(userId=USER_ID, body={"message": msg_body})
        .execute()
    )
    _log(f"created draft {draft.get('id')}")
    return {"draft_id": draft.get("id"), "message_id": (draft.get("message") or {}).get("id")}


@mcp.tool()
def archive_message(user_id: int, message_id: str) -> dict[str, str]:
    """받은편지함에서 보관 (INBOX 라벨 제거). 휴지통이 아님 — 검색으로 여전히 찾음."""
    svc = gmail_service_for_user(user_id)
    svc.users().messages().modify(
        userId=USER_ID, id=message_id, body={"removeLabelIds": ["INBOX"]}
    ).execute()
    _log(f"archived {message_id}")
    return {"status": "archived", "id": message_id}


@mcp.tool()
def trash_message(user_id: int, message_id: str) -> dict[str, str]:
    """휴지통으로 이동. Gmail 휴지통은 30일 보관 후 자동 영구 삭제. 그 안엔 복구 가능."""
    svc = gmail_service_for_user(user_id)
    svc.users().messages().trash(userId=USER_ID, id=message_id).execute()
    _log(f"trashed {message_id}")
    return {"status": "trashed", "id": message_id}


@mcp.tool()
def mark_read(user_id: int, message_id: str, read: bool = True) -> dict[str, str]:
    """읽음 / 안 읽음 토글. read=True 면 UNREAD 라벨 제거 (= 읽음). False 면 반대."""
    svc = gmail_service_for_user(user_id)
    body = (
        {"removeLabelIds": ["UNREAD"]}
        if read
        else {"addLabelIds": ["UNREAD"]}
    )
    svc.users().messages().modify(userId=USER_ID, id=message_id, body=body).execute()
    return {"status": "read" if read else "unread", "id": message_id}


@mcp.tool()
def add_label(user_id: int, message_id: str, label: str) -> dict[str, str]:
    """라벨 추가. 사용자 라벨이 없으면 자동 생성. 시스템 라벨도 가능 (예: STARRED)."""
    svc = gmail_service_for_user(user_id)
    label_id = _resolve_label_id(svc, label)
    svc.users().messages().modify(
        userId=USER_ID, id=message_id, body={"addLabelIds": [label_id]}
    ).execute()
    return {"status": "labeled", "id": message_id, "label": label}


@mcp.tool()
def remove_label(user_id: int, message_id: str, label: str) -> dict[str, str]:
    """라벨 제거. 라벨이 없으면 noop."""
    svc = gmail_service_for_user(user_id)
    label_id = _resolve_label_id(svc, label)
    svc.users().messages().modify(
        userId=USER_ID, id=message_id, body={"removeLabelIds": [label_id]}
    ).execute()
    return {"status": "unlabeled", "id": message_id, "label": label}


@mcp.tool()
def list_labels(user_id: int) -> list[dict[str, Any]]:
    """사용 가능한 모든 라벨 (시스템 + 사용자). label name → id, type."""
    svc = gmail_service_for_user(user_id)
    res = svc.users().labels().list(userId=USER_ID).execute()
    return [
        {
            "id": l.get("id"),
            "name": l.get("name"),
            "type": l.get("type"),  # 'system' | 'user'
        }
        for l in res.get("labels", [])
    ]


if __name__ == "__main__":
    mcp.run()
