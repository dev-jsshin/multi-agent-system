"""MCP server wrapping the research-brief agent.

Exposes one tool — `research_brief(question)` — over stdio. Run as a
peer service to the platform; the platform connects to it via its
MCP catalog (Phase 3A/3B).

  uv sync
  cp .env.example .env   # then fill ANTHROPIC_API_KEY
  uv run mcp dev server.py    # interactive MCP Inspector
  uv run python server.py     # stdio (used by platform / other MCP clients)
"""
from __future__ import annotations

from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

from agent import run_research

load_dotenv()

mcp = FastMCP("research-brief")


@mcp.tool()
def research_brief(question: str) -> str:
    """주어진 주제에 대해 다단계 리서치를 수행하고 한국어 executive 브리프를 반환합니다.

    내부 동작:
      1. 질문을 3~5개의 sub-question 으로 분해
      2. 각 sub-question 에 대해 한 문단 작성
      3. 종합해 요약·핵심발견·남은의문 구조의 브리프로 정리

    LLM 3 회 호출이 필요해 응답까지 10~30초가 걸릴 수 있습니다.
    """
    return run_research(question)


if __name__ == "__main__":
    mcp.run()
