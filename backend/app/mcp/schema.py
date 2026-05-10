"""MCP server catalog schema (loaded from `backend/config/mcp.yaml`).

Each server is a launchable subprocess (stdio) or a remote endpoint
(sse / http). Agents reference servers by name via `mcp_servers` in
their `config.yaml`; tools from those servers are passed to the
ReAct agent at compile time.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class MCPServerConfig(BaseModel):
    transport: Literal["stdio", "sse", "streamable_http"] = "stdio"

    # stdio
    command: str | None = None
    args: list[str] = Field(default_factory=list)
    env: dict[str, str] = Field(default_factory=dict)

    # sse / streamable_http
    url: str | None = None

    description: str | None = None

    # Optional Korean overrides for individual tool descriptions. Keyed
    # by tool name. When present, takes precedence over the description
    # the MCP server itself supplies (which is usually English).
    tool_descriptions: dict[str, str] = Field(default_factory=dict)


class MCPCatalog(BaseModel):
    servers: dict[str, MCPServerConfig] = Field(default_factory=dict)
