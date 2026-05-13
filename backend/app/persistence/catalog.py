"""DB-backed catalog overlay for agents / workflows / MCP servers.

Phase 3A "user catalog" — API 로 런타임에 추가한 항목이 여기 살고, YAML
빌트인 카탈로그 위에 머지된다. 로더 (`load_agents`, `load_workflows`,
`load_mcp_catalog`) 가 둘을 머지하며 충돌 시 DB 가 이긴다 (= built-in 을
사용자가 같은 이름으로 덮어쓰기 가능).

JSON 직렬 필드 (delegates_to, nodes 등) 는 Postgres JSONB 로 저장 — 향후
JSON path 쿼리/인덱스가 필요하면 그대로 쓸 수 있다.
"""
from __future__ import annotations

import json
import time
from typing import Any

from app.db import acquire


async def init_catalog() -> None:
    async with acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS custom_agents (
              name           TEXT PRIMARY KEY,
              kind           TEXT NOT NULL,
              model          TEXT NOT NULL,
              temperature    DOUBLE PRECISION NOT NULL DEFAULT 0,
              prompt         TEXT NOT NULL,
              description    TEXT,
              delegates_to   JSONB NOT NULL DEFAULT '[]'::jsonb,
              mcp_servers    JSONB NOT NULL DEFAULT '[]'::jsonb,
              knowledge      JSONB NOT NULL DEFAULT '[]'::jsonb,
              max_iterations INTEGER NOT NULL DEFAULT 6,
              created_at     DOUBLE PRECISION NOT NULL,
              updated_at     DOUBLE PRECISION NOT NULL
            )
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS custom_workflows (
              name        TEXT PRIMARY KEY,
              description TEXT,
              nodes       JSONB NOT NULL DEFAULT '[]'::jsonb,
              edges       JSONB NOT NULL DEFAULT '[]'::jsonb,
              created_at  DOUBLE PRECISION NOT NULL,
              updated_at  DOUBLE PRECISION NOT NULL
            )
            """
        )
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS custom_mcp_servers (
              name              TEXT PRIMARY KEY,
              transport         TEXT NOT NULL,
              description       TEXT,
              command           TEXT,
              args              JSONB NOT NULL DEFAULT '[]'::jsonb,
              env               JSONB NOT NULL DEFAULT '{}'::jsonb,
              url               TEXT,
              tool_descriptions JSONB NOT NULL DEFAULT '{}'::jsonb,
              created_at        DOUBLE PRECISION NOT NULL,
              updated_at        DOUBLE PRECISION NOT NULL
            )
            """
        )


def _as_json(value: Any) -> str:
    """asyncpg 의 JSONB 컬럼은 str (json) 으로 보내면 자동 캐스팅."""
    return json.dumps(value)


def _from_json(value: Any) -> Any:
    """JSONB → Python (asyncpg 가 자동 디코드). str 으로 들어온 fallback 처리."""
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:  # noqa: BLE001
            return None
    return value


# ───────── agents ─────────


async def list_custom_agents() -> list[dict[str, Any]]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT name, kind, model, temperature, prompt, description,
                   delegates_to, mcp_servers, knowledge, max_iterations,
                   created_at, updated_at
            FROM custom_agents ORDER BY name
            """
        )
    return [_decode_agent(dict(r)) for r in rows]


async def upsert_custom_agent(payload: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    name = payload["name"]
    async with acquire() as conn:
        existing = await conn.fetchval(
            "SELECT created_at FROM custom_agents WHERE name = $1", name
        )
        created_at = existing if existing is not None else now
        await conn.execute(
            """
            INSERT INTO custom_agents
              (name, kind, model, temperature, prompt, description,
               delegates_to, mcp_servers, knowledge, max_iterations,
               created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11, $12)
            ON CONFLICT (name) DO UPDATE SET
              kind = EXCLUDED.kind,
              model = EXCLUDED.model,
              temperature = EXCLUDED.temperature,
              prompt = EXCLUDED.prompt,
              description = EXCLUDED.description,
              delegates_to = EXCLUDED.delegates_to,
              mcp_servers = EXCLUDED.mcp_servers,
              knowledge = EXCLUDED.knowledge,
              max_iterations = EXCLUDED.max_iterations,
              updated_at = EXCLUDED.updated_at
            """,
            name,
            payload.get("kind", "agent"),
            payload["model"],
            float(payload.get("temperature", 0)),
            payload["prompt"],
            payload.get("description"),
            _as_json(payload.get("delegates_to") or []),
            _as_json(payload.get("mcp_servers") or []),
            _as_json(payload.get("knowledge") or []),
            int(payload.get("max_iterations", 6)),
            created_at,
            now,
        )
    return _decode_agent(
        {
            "name": name,
            "kind": payload.get("kind", "agent"),
            "model": payload["model"],
            "temperature": float(payload.get("temperature", 0)),
            "prompt": payload["prompt"],
            "description": payload.get("description"),
            "delegates_to": payload.get("delegates_to") or [],
            "mcp_servers": payload.get("mcp_servers") or [],
            "knowledge": payload.get("knowledge") or [],
            "max_iterations": int(payload.get("max_iterations", 6)),
            "created_at": created_at,
            "updated_at": now,
        }
    )


async def delete_custom_agent(name: str) -> bool:
    async with acquire() as conn:
        result = await conn.execute("DELETE FROM custom_agents WHERE name = $1", name)
    return result.split()[-1] != "0"


def _decode_agent(row: dict[str, Any]) -> dict[str, Any]:
    return {
        **row,
        "delegates_to": _from_json(row.get("delegates_to")) or [],
        "mcp_servers": _from_json(row.get("mcp_servers")) or [],
        "knowledge": _from_json(row.get("knowledge")) or [],
    }


# ───────── workflows ─────────


async def list_custom_workflows() -> list[dict[str, Any]]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT name, description, nodes, edges, created_at, updated_at
            FROM custom_workflows ORDER BY name
            """
        )
    return [_decode_workflow(dict(r)) for r in rows]


async def upsert_custom_workflow(payload: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    name = payload["name"]
    async with acquire() as conn:
        existing = await conn.fetchval(
            "SELECT created_at FROM custom_workflows WHERE name = $1", name
        )
        created_at = existing if existing is not None else now
        await conn.execute(
            """
            INSERT INTO custom_workflows
              (name, description, nodes, edges, created_at, updated_at)
            VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6)
            ON CONFLICT (name) DO UPDATE SET
              description = EXCLUDED.description,
              nodes = EXCLUDED.nodes,
              edges = EXCLUDED.edges,
              updated_at = EXCLUDED.updated_at
            """,
            name,
            payload.get("description"),
            _as_json(payload.get("nodes") or []),
            _as_json(payload.get("edges") or []),
            created_at,
            now,
        )
    return _decode_workflow(
        {
            "name": name,
            "description": payload.get("description"),
            "nodes": payload.get("nodes") or [],
            "edges": payload.get("edges") or [],
            "created_at": created_at,
            "updated_at": now,
        }
    )


async def delete_custom_workflow(name: str) -> bool:
    async with acquire() as conn:
        result = await conn.execute(
            "DELETE FROM custom_workflows WHERE name = $1", name
        )
    return result.split()[-1] != "0"


def _decode_workflow(row: dict[str, Any]) -> dict[str, Any]:
    return {
        **row,
        "nodes": _from_json(row.get("nodes")) or [],
        "edges": _from_json(row.get("edges")) or [],
    }


# ───────── MCP servers ─────────


async def list_custom_mcp_servers() -> list[dict[str, Any]]:
    async with acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT name, transport, description, command, args, env, url,
                   tool_descriptions, created_at, updated_at
            FROM custom_mcp_servers ORDER BY name
            """
        )
    return [_decode_mcp(dict(r)) for r in rows]


async def upsert_custom_mcp_server(payload: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    name = payload["name"]
    async with acquire() as conn:
        existing = await conn.fetchval(
            "SELECT created_at FROM custom_mcp_servers WHERE name = $1", name
        )
        created_at = existing if existing is not None else now
        await conn.execute(
            """
            INSERT INTO custom_mcp_servers
              (name, transport, description, command, args, env, url,
               tool_descriptions, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9, $10)
            ON CONFLICT (name) DO UPDATE SET
              transport = EXCLUDED.transport,
              description = EXCLUDED.description,
              command = EXCLUDED.command,
              args = EXCLUDED.args,
              env = EXCLUDED.env,
              url = EXCLUDED.url,
              tool_descriptions = EXCLUDED.tool_descriptions,
              updated_at = EXCLUDED.updated_at
            """,
            name,
            payload["transport"],
            payload.get("description"),
            payload.get("command"),
            _as_json(payload.get("args") or []),
            _as_json(payload.get("env") or {}),
            payload.get("url"),
            _as_json(payload.get("tool_descriptions") or {}),
            created_at,
            now,
        )
    return _decode_mcp(
        {
            "name": name,
            "transport": payload["transport"],
            "description": payload.get("description"),
            "command": payload.get("command"),
            "args": payload.get("args") or [],
            "env": payload.get("env") or {},
            "url": payload.get("url"),
            "tool_descriptions": payload.get("tool_descriptions") or {},
            "created_at": created_at,
            "updated_at": now,
        }
    )


async def delete_custom_mcp_server(name: str) -> bool:
    async with acquire() as conn:
        result = await conn.execute(
            "DELETE FROM custom_mcp_servers WHERE name = $1", name
        )
    return result.split()[-1] != "0"


def _decode_mcp(row: dict[str, Any]) -> dict[str, Any]:
    return {
        **row,
        "args": _from_json(row.get("args")) or [],
        "env": _from_json(row.get("env")) or {},
        "tool_descriptions": _from_json(row.get("tool_descriptions")) or {},
    }
