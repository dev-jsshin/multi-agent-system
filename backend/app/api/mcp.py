"""MCP API — read + admin-gated mutate.

GET /mcp surfaces the merged catalog (YAML + DB) along with live
subprocess status from the manager. POST/PUT/DELETE write to
`custom_mcp_servers` and refresh the catalog cache, but DO NOT touch
running subprocesses — restart the process for server-set changes to
take effect on tool discovery.

Mutation endpoints depend on `require_admin` (Bearer ADMIN_TOKEN).
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.agent_core import load_agents
from app.auth import require_admin, require_auth
from app.mcp.manager import (  # noqa: PLC2701 — internal access ok in same package
    _errors,
    _tools_by_server,
)
from app.mcp.registry import load_mcp_catalog, load_mcp_catalog_async
from app.persistence import (
    delete_custom_mcp_server,
    list_custom_mcp_servers,
    upsert_custom_mcp_server,
)

router = APIRouter(dependencies=[Depends(require_auth)])


# ───────── request models ─────────


class MCPServerUpsert(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_\-]+$")
    transport: Literal["stdio", "sse", "streamable_http"] = "stdio"

    # stdio
    command: str | None = None
    args: list[str] = Field(default_factory=list)
    env: dict[str, str] = Field(default_factory=dict)

    # sse / streamable_http
    url: str | None = None

    description: str | None = None
    tool_descriptions: dict[str, str] = Field(default_factory=dict)


# ───────── read ─────────


@router.get("/mcp")
async def list_mcp() -> dict:
    catalog = load_mcp_catalog()
    agents = load_agents()

    consumers: dict[str, list[str]] = {}
    for agent_name, definition in agents.items():
        for server in definition.config.mcp_servers:
            consumers.setdefault(server, []).append(agent_name)

    # Provenance lookup — DB rows by name, so the merged catalog can be
    # tagged source: 'db' vs 'yaml' for the admin UI.
    db_names = {row["name"] for row in await list_custom_mcp_servers()}

    servers: list[dict] = []
    for name, cfg in catalog.servers.items():
        tools = _tools_by_server.get(name, [])
        overrides = cfg.tool_descriptions or {}
        servers.append(
            {
                "name": name,
                "transport": cfg.transport,
                "description": cfg.description,
                "available": name in _tools_by_server,
                "error": _errors.get(name),
                "command": cfg.command if cfg.transport == "stdio" else None,
                "args": list(cfg.args or []) if cfg.transport == "stdio" else None,
                "url": getattr(cfg, "url", None) if cfg.transport != "stdio" else None,
                "tools": [
                    {
                        "name": t.name,
                        "description": (
                            overrides.get(t.name) or (t.description or "").strip()
                        ),
                    }
                    for t in tools
                ],
                "consumers": consumers.get(name, []),
                "source": "db" if name in db_names else "yaml",
            }
        )

    return {"servers": servers}


# ───────── mutate (admin) ─────────


def _restart_hint() -> dict:
    return {
        "requires_restart": True,
        "note": (
            "MCP server changes only affect connected subprocesses on the "
            "next process restart. Restart `uvicorn` to pick up the new "
            "server set."
        ),
    }


@router.post(
    "/mcp",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
async def create_mcp(payload: MCPServerUpsert) -> dict:
    _validate(payload)
    existing = {row["name"] for row in await list_custom_mcp_servers()}
    if payload.name in existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"MCP server {payload.name!r} already exists. Use PUT to update.",
        )
    await upsert_custom_mcp_server(payload.model_dump())
    await load_mcp_catalog_async()
    return {"server": payload.model_dump(), **_restart_hint()}


@router.put(
    "/mcp/{name}",
    dependencies=[Depends(require_admin)],
)
async def update_mcp(name: str, payload: MCPServerUpsert) -> dict:
    if name != payload.name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL name and payload name must match.",
        )
    _validate(payload)
    await upsert_custom_mcp_server(payload.model_dump())
    await load_mcp_catalog_async()
    return {"server": payload.model_dump(), **_restart_hint()}


@router.delete(
    "/mcp/{name}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def remove_mcp(name: str) -> None:
    deleted = await delete_custom_mcp_server(name)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No DB-backed MCP server named {name!r} (built-in YAML "
                "servers are not deletable via the API)."
            ),
        )
    await load_mcp_catalog_async()


# ───────── helpers ─────────


def _validate(payload: MCPServerUpsert) -> None:
    if payload.transport == "stdio":
        if not payload.command:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="stdio transport requires `command`.",
            )
    else:
        if not payload.url:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{payload.transport} transport requires `url`.",
            )
