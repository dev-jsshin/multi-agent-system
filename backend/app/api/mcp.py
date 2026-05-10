"""GET /mcp — read-only MCP catalog for the frontend Tools section.

Surfaces what's connected, what tools each server provides (name +
description), and which agents are wired to each server. Editing isn't
exposed here — config still comes from `backend/config/mcp.yaml`.
"""
from __future__ import annotations

from fastapi import APIRouter

from app.agent_core import load_agents
from app.mcp.manager import _tools_by_server, _errors  # noqa: PLC2701 — internal access ok in same package
from app.mcp.registry import load_mcp_catalog

router = APIRouter()


@router.get("/mcp")
async def list_mcp() -> dict:
    catalog = load_mcp_catalog()
    agents = load_agents()

    # Reverse index: which agents declare each server in their whitelist?
    consumers: dict[str, list[str]] = {}
    for agent_name, definition in agents.items():
        for server in definition.config.mcp_servers:
            consumers.setdefault(server, []).append(agent_name)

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
            }
        )

    return {"servers": servers}
