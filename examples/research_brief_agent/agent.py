"""Multi-step research brief agent.

Three sequential LLM calls per `run_research()` invocation:

  1. **Outline**   — break the question into 3–5 atomic sub-questions.
  2. **Drill**     — write a focused paragraph for each sub-question.
  3. **Synthesize** — merge into an executive-style Korean brief.

Kept deliberately simple — no tools, no external state — so the moving
pieces are obvious. Replace `run_research` with whatever your real
in-house agent does; the MCP plumbing in `server.py` doesn't care.

Progress goes to stderr so the platform logs show step-by-step activity
even though the MCP tool response itself is request/response only.
"""
from __future__ import annotations

import json
import os
import re
import sys

from anthropic import Anthropic

_client: Anthropic | None = None
MODEL = os.environ.get("RESEARCH_BRIEF_MODEL", "claude-haiku-4-5")


def _llm() -> Anthropic:
    """Lazy init — defer key check until the first tool invocation."""
    global _client
    if _client is None:
        if not os.environ.get("ANTHROPIC_API_KEY"):
            raise RuntimeError(
                "ANTHROPIC_API_KEY is not set. Add it to .env or pass via the "
                "MCP server's env config in the platform."
            )
        _client = Anthropic()
    return _client


def run_research(question: str) -> str:
    """Run the 3-step research workflow and return the final Korean brief."""
    question = question.strip()
    if not question:
        return "(빈 질문이 들어왔습니다)"
    _log(f"질문 수신: {question[:80]}{'…' if len(question) > 80 else ''}")

    sub_questions = _outline(question)
    _log(f"sub-question {len(sub_questions)}개 도출")

    sections: list[tuple[str, str]] = []
    for i, sq in enumerate(sub_questions, 1):
        body = _drill(sq)
        sections.append((sq, body))
        _log(f"  · {i}/{len(sub_questions)} {sq[:48]}")

    final = _synthesize(question, sections)
    _log(f"최종 브리프 {len(final)}자 생성 완료")
    return final


# ───────── steps ─────────


def _outline(question: str) -> list[str]:
    raw = _completion(
        "당신은 리서치 기획자입니다. 주어진 질문을 함께 답하면 원 질문을 충분히 다룰 수 있는 "
        "3~5개의 구체적인 sub-question 으로 분해하세요. 각 항목은 독립적으로 한 문단으로 답할 "
        "수 있어야 합니다. 출력은 **JSON 배열** 한 개만, 다른 설명 금지.\n\n"
        f"질문: {question}",
        max_tokens=400,
    )
    return _parse_json_list(raw) or [question]


def _drill(sub_question: str) -> str:
    return _completion(
        "다음 질문에 대해 사실 중심의 한 문단(120단어 이내)을 한국어로 작성하세요. "
        "추측·hedging 없이 구체적으로 서술합니다.\n\n"
        f"질문: {sub_question}",
        max_tokens=350,
    )


def _synthesize(question: str, sections: list[tuple[str, str]]) -> str:
    body = "\n\n".join(f"### {sq}\n{para}" for sq, para in sections)
    return _completion(
        "당신은 시니어 애널리스트입니다. 아래 리서치를 바탕으로 바쁜 의사결정자를 위한 "
        "브리프를 작성하세요. 구조:\n"
        "1) **요약** — 한 문단\n"
        "2) **핵심 발견** — 불릿 3~6개\n"
        "3) **남은 의문** — 불릿 1~3개\n"
        "Markdown 으로 한국어 출력.\n\n"
        f"원 질문: {question}\n\n리서치:\n{body}",
        max_tokens=1500,
    )


# ───────── helpers ─────────


def _completion(prompt: str, max_tokens: int) -> str:
    msg = _llm().messages.create(
        model=MODEL,
        max_tokens=max_tokens,
        messages=[{"role": "user", "content": prompt}],
    )
    parts = [block.text for block in msg.content if hasattr(block, "text")]
    return "".join(parts).strip()


def _parse_json_list(s: str) -> list[str]:
    """Tolerant JSON-array extractor — LLMs sometimes wrap output in prose."""
    match = re.search(r"\[.*\]", s, re.DOTALL)
    if match:
        try:
            data = json.loads(match.group(0))
            return [str(x).strip() for x in data if str(x).strip()]
        except json.JSONDecodeError:
            pass
    # Fallback: treat each non-empty line stripped of bullet markers as one item.
    lines = [re.sub(r"^[\-\*\d\.\)\s]+", "", ln).strip() for ln in s.split("\n")]
    return [ln for ln in lines if ln]


def _log(msg: str) -> None:
    print(f"[research_brief] {msg}", file=sys.stderr, flush=True)
