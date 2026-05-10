"""MCP catalog loader.

Reads `backend/config/mcp.yaml` and returns an `MCPCatalog`. If the file
is missing the catalog is empty (MCP is opt-in — agents simply have no
tools beyond their LLM).
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml

from app.mcp.schema import MCPCatalog

DEFAULT_MCP_PATH = Path("config/mcp.yaml")


@lru_cache(maxsize=1)
def load_mcp_catalog(path: Path | None = None) -> MCPCatalog:
    path = path or DEFAULT_MCP_PATH
    if not path.exists():
        return MCPCatalog()
    data = yaml.safe_load(path.read_text()) or {}
    return MCPCatalog.model_validate(data)
