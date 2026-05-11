"""DB-backed catalog overlay for agents / workflows / MCP servers.

Phase 3A introduces "user catalog" — items added via the API at runtime
live here, on top of the YAML-defined "built-in catalog". Loaders
(`load_agents`, `load_workflows`, `load_mcp_catalog`) merge both: YAML
wins on name collision so a user cannot accidentally shadow a built-in.

Tables share `state.db` with threads / runs / knowledge.
"""
from __future__ import annotations

import json
import time
from typing import Any

import aiosqlite

from app.persistence.threads import DB_PATH

CREATE_AGENTS_SQL = """
CREATE TABLE IF NOT EXISTS custom_agents (
  name TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  model TEXT NOT NULL,
  temperature REAL NOT NULL DEFAULT 0,
  prompt TEXT NOT NULL,
  description TEXT,
  delegates_to TEXT NOT NULL DEFAULT '[]',
  mcp_servers TEXT NOT NULL DEFAULT '[]',
  knowledge TEXT NOT NULL DEFAULT '[]',
  max_iterations INTEGER NOT NULL DEFAULT 6,
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL
);
"""

CREATE_WORKFLOWS_SQL = """
CREATE TABLE IF NOT EXISTS custom_workflows (
  name TEXT PRIMARY KEY,
  description TEXT,
  nodes TEXT NOT NULL DEFAULT '[]',
  edges TEXT NOT NULL DEFAULT '[]',
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL
);
"""

CREATE_MCP_SQL = """
CREATE TABLE IF NOT EXISTS custom_mcp_servers (
  name TEXT PRIMARY KEY,
  transport TEXT NOT NULL,
  description TEXT,
  command TEXT,
  args TEXT NOT NULL DEFAULT '[]',
  env TEXT NOT NULL DEFAULT '{}',
  url TEXT,
  tool_descriptions TEXT NOT NULL DEFAULT '{}',
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL
);
"""


async def init_catalog() -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(CREATE_AGENTS_SQL)
        await db.execute(CREATE_WORKFLOWS_SQL)
        await db.execute(CREATE_MCP_SQL)
        await db.commit()


# ───────── agents ─────────


async def list_custom_agents() -> list[dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT name, kind, model, temperature, prompt, description, "
            "delegates_to, mcp_servers, knowledge, max_iterations, "
            "created_at, updated_at "
            "FROM custom_agents ORDER BY name"
        ) as cur:
            rows = await cur.fetchall()
    return [_decode_agent(dict(r)) for r in rows]


async def upsert_custom_agent(payload: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    name = payload["name"]
    encoded = {
        "name": name,
        "kind": payload.get("kind", "agent"),
        "model": payload["model"],
        "temperature": float(payload.get("temperature", 0)),
        "prompt": payload["prompt"],
        "description": payload.get("description"),
        "delegates_to": json.dumps(payload.get("delegates_to") or []),
        "mcp_servers": json.dumps(payload.get("mcp_servers") or []),
        "knowledge": json.dumps(payload.get("knowledge") or []),
        "max_iterations": int(payload.get("max_iterations", 6)),
    }
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute(
            "SELECT created_at FROM custom_agents WHERE name = ?", (name,)
        ) as cur:
            row = await cur.fetchone()
        created_at = row[0] if row else now
        await db.execute(
            "INSERT OR REPLACE INTO custom_agents "
            "(name, kind, model, temperature, prompt, description, "
            "delegates_to, mcp_servers, knowledge, max_iterations, "
            "created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                encoded["name"],
                encoded["kind"],
                encoded["model"],
                encoded["temperature"],
                encoded["prompt"],
                encoded["description"],
                encoded["delegates_to"],
                encoded["mcp_servers"],
                encoded["knowledge"],
                encoded["max_iterations"],
                created_at,
                now,
            ),
        )
        await db.commit()
    return _decode_agent({**encoded, "created_at": created_at, "updated_at": now})


async def delete_custom_agent(name: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("DELETE FROM custom_agents WHERE name = ?", (name,))
        await db.commit()
        return (cur.rowcount or 0) > 0


def _decode_agent(row: dict[str, Any]) -> dict[str, Any]:
    return {
        **row,
        "delegates_to": json.loads(row.get("delegates_to") or "[]"),
        "mcp_servers": json.loads(row.get("mcp_servers") or "[]"),
        "knowledge": json.loads(row.get("knowledge") or "[]"),
    }


# ───────── workflows ─────────


async def list_custom_workflows() -> list[dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT name, description, nodes, edges, created_at, updated_at "
            "FROM custom_workflows ORDER BY name"
        ) as cur:
            rows = await cur.fetchall()
    return [_decode_workflow(dict(r)) for r in rows]


async def upsert_custom_workflow(payload: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    name = payload["name"]
    encoded = {
        "name": name,
        "description": payload.get("description"),
        "nodes": json.dumps(payload.get("nodes") or []),
        "edges": json.dumps(payload.get("edges") or []),
    }
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute(
            "SELECT created_at FROM custom_workflows WHERE name = ?", (name,)
        ) as cur:
            row = await cur.fetchone()
        created_at = row[0] if row else now
        await db.execute(
            "INSERT OR REPLACE INTO custom_workflows "
            "(name, description, nodes, edges, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                encoded["name"],
                encoded["description"],
                encoded["nodes"],
                encoded["edges"],
                created_at,
                now,
            ),
        )
        await db.commit()
    return _decode_workflow({**encoded, "created_at": created_at, "updated_at": now})


async def delete_custom_workflow(name: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("DELETE FROM custom_workflows WHERE name = ?", (name,))
        await db.commit()
        return (cur.rowcount or 0) > 0


def _decode_workflow(row: dict[str, Any]) -> dict[str, Any]:
    return {
        **row,
        "nodes": json.loads(row.get("nodes") or "[]"),
        "edges": json.loads(row.get("edges") or "[]"),
    }


# ───────── MCP servers ─────────


async def list_custom_mcp_servers() -> list[dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT name, transport, description, command, args, env, url, "
            "tool_descriptions, created_at, updated_at "
            "FROM custom_mcp_servers ORDER BY name"
        ) as cur:
            rows = await cur.fetchall()
    return [_decode_mcp(dict(r)) for r in rows]


async def upsert_custom_mcp_server(payload: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    name = payload["name"]
    encoded = {
        "name": name,
        "transport": payload["transport"],
        "description": payload.get("description"),
        "command": payload.get("command"),
        "args": json.dumps(payload.get("args") or []),
        "env": json.dumps(payload.get("env") or {}),
        "url": payload.get("url"),
        "tool_descriptions": json.dumps(payload.get("tool_descriptions") or {}),
    }
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute(
            "SELECT created_at FROM custom_mcp_servers WHERE name = ?", (name,)
        ) as cur:
            row = await cur.fetchone()
        created_at = row[0] if row else now
        await db.execute(
            "INSERT OR REPLACE INTO custom_mcp_servers "
            "(name, transport, description, command, args, env, url, "
            "tool_descriptions, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                encoded["name"],
                encoded["transport"],
                encoded["description"],
                encoded["command"],
                encoded["args"],
                encoded["env"],
                encoded["url"],
                encoded["tool_descriptions"],
                created_at,
                now,
            ),
        )
        await db.commit()
    return _decode_mcp({**encoded, "created_at": created_at, "updated_at": now})


async def delete_custom_mcp_server(name: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("DELETE FROM custom_mcp_servers WHERE name = ?", (name,))
        await db.commit()
        return (cur.rowcount or 0) > 0


def _decode_mcp(row: dict[str, Any]) -> dict[str, Any]:
    return {
        **row,
        "args": json.loads(row.get("args") or "[]"),
        "env": json.loads(row.get("env") or "{}"),
        "tool_descriptions": json.loads(row.get("tool_descriptions") or "{}"),
    }
