"""MCP catalog loader — YAML built-ins + DB user catalog merge.

Reads `backend/config/mcp.yaml` and overlays the DB `custom_mcp_servers`
table on top (DB wins on name collision). If the YAML file is missing
the catalog starts empty (MCP is opt-in — agents simply have no extra
tools).

NOTE — unlike agents/workflows, MCP servers cannot be hot-swapped: the
manager owns subprocess lifecycles, so a newly added/removed server
only takes effect on the next process restart. The mutating API
endpoints document this and return a `requires_restart` hint.
"""
from __future__ import annotations

from pathlib import Path

import yaml

from app.mcp.schema import MCPCatalog, MCPServerConfig
from app.persistence.catalog import list_custom_mcp_servers

DEFAULT_MCP_PATH = Path("config/mcp.yaml")

_cache: MCPCatalog | None = None


def _load_yaml_catalog(path: Path) -> MCPCatalog:
    if not path.exists():
        return MCPCatalog()
    data = yaml.safe_load(path.read_text()) or {}
    return MCPCatalog.model_validate(data)


def _row_to_server(row: dict) -> MCPServerConfig:
    return MCPServerConfig.model_validate(
        {
            "transport": row["transport"],
            "command": row.get("command"),
            "args": row.get("args") or [],
            "env": row.get("env") or {},
            "url": row.get("url"),
            "description": row.get("description"),
            "tool_descriptions": row.get("tool_descriptions") or {},
        }
    )


async def load_mcp_catalog_async(path: Path | None = None) -> MCPCatalog:
    """Async load: YAML overlaid with DB (DB wins). Refreshes cache.

    Does NOT touch the running MCP manager — its subprocesses stay
    connected to whatever was active at startup. Use this only to
    surface the merged catalog in API responses; restart the process
    to pick up server changes.
    """
    global _cache
    yaml_part = _load_yaml_catalog(path or DEFAULT_MCP_PATH)
    db_rows = await list_custom_mcp_servers()
    servers = dict(yaml_part.servers)
    for row in db_rows:
        servers[row["name"]] = _row_to_server(row)
    merged = MCPCatalog(servers=servers)
    _cache = merged
    return merged


def load_mcp_catalog(path: Path | None = None) -> MCPCatalog:
    """Sync accessor — returns cached snapshot (warmed by lifespan).
    Falls back to YAML-only if never warmed."""
    global _cache
    if _cache is not None:
        return _cache
    _cache = _load_yaml_catalog(path or DEFAULT_MCP_PATH)
    return _cache
