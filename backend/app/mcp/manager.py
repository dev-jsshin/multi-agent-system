"""MCP client manager — lifecycle + tool fetching.

A single `MultiServerMCPClient` is shared by the whole app. It is
established at FastAPI startup (`startup()`) and closed at shutdown
(`shutdown()`). Tools are discovered once per server during startup and
cached in `_tools_by_server`; per-agent filtering happens at agent
compile time via `tools_for([server_names])`.

If a server fails to start (e.g. `npx` cannot find the package), we log
and continue — the affected agents simply receive no tools from that
server. Other servers and the rest of the system stay healthy.
"""
from __future__ import annotations

import logging
import os
from contextlib import AsyncExitStack
from pathlib import Path
from typing import Any

from langchain_core.tools import BaseTool
from langchain_mcp_adapters.client import MultiServerMCPClient

from app.mcp.registry import load_mcp_catalog

logger = logging.getLogger(__name__)

_exit_stack: AsyncExitStack | None = None
_clients: dict[str, MultiServerMCPClient] = {}
_tools_by_server: dict[str, list[BaseTool]] = {}
_errors: dict[str, str] = {}


def _expand(s: str) -> str:
    """Expand `~` and `$VAR` in a path / arg string.

    Used so YAML can stay portable (e.g. `~/agent-workspace`) while the
    MCP subprocess receives a fully-resolved absolute path.
    """
    return os.path.expanduser(os.path.expandvars(s))


def _build_connection(cfg: Any) -> dict[str, Any]:
    """Translate our YAML schema into langchain-mcp-adapters' connection dict."""
    if cfg.transport == "stdio":
        # Merge inherited env so the subprocess sees PATH, HOME, etc.
        merged_env = {**os.environ, **(cfg.env or {})}
        return {
            "transport": "stdio",
            "command": cfg.command,
            "args": [_expand(a) for a in (cfg.args or [])],
            "env": merged_env,
        }
    if cfg.transport == "sse":
        return {"transport": "sse", "url": cfg.url}
    if cfg.transport == "streamable_http":
        return {"transport": "streamable_http", "url": cfg.url}
    raise ValueError(f"Unsupported MCP transport: {cfg.transport!r}")


def _ensure_workspace_for_filesystem(args: list[str]) -> None:
    """If the filesystem MCP server is configured, make sure its target
    directory exists — otherwise the server exits immediately.
    """
    for i, a in enumerate(args):
        if "filesystem" in a and i + 1 < len(args):
            target = Path(_expand(args[i + 1]))
            try:
                target.mkdir(parents=True, exist_ok=True)
                # Seed a sample file so demos have something to read
                readme = target / "README.md"
                if not readme.exists():
                    readme.write_text(
                        "# Agent Workspace\n\n"
                        "This directory is exposed to agents that have the "
                        "filesystem MCP tool. Anything written here persists "
                        "across runs.\n",
                        encoding="utf-8",
                    )
            except Exception as e:  # noqa: BLE001
                logger.warning(f"MCP: could not prepare workspace {target}: {e}")
            return


async def startup() -> None:
    """Connect to every configured MCP server and load its tools."""
    global _exit_stack
    catalog = load_mcp_catalog()
    if not catalog.servers:
        logger.info("MCP: no servers configured (config/mcp.yaml missing or empty)")
        return

    _exit_stack = AsyncExitStack()

    for name, cfg in catalog.servers.items():
        try:
            if cfg.transport == "stdio":
                _ensure_workspace_for_filesystem(list(cfg.args or []))

            connection = _build_connection(cfg)
            # langchain-mcp-adapters MultiServerMCPClient is constructed
            # synchronously; tool discovery is async via get_tools().
            client = MultiServerMCPClient({name: connection})
            tools = await client.get_tools(server_name=name)
            _clients[name] = client
            _tools_by_server[name] = list(tools)
            logger.info(f"MCP: connected to {name} ({len(tools)} tools)")
        except Exception as e:  # noqa: BLE001
            _errors[name] = str(e)
            logger.warning(f"MCP: failed to start {name!r}: {e}", exc_info=False)


async def shutdown() -> None:
    global _exit_stack
    if _exit_stack:
        await _exit_stack.aclose()
        _exit_stack = None
    _clients.clear()
    _tools_by_server.clear()
    _errors.clear()


def tools_for(server_names: list[str]) -> list[BaseTool]:
    """Return tools from the named servers, in declaration order.

    Unknown / failed servers are silently skipped so a partial outage
    cannot take a whole agent offline.
    """
    out: list[BaseTool] = []
    for name in server_names:
        out.extend(_tools_by_server.get(name, []))
    return out


def server_status() -> list[dict[str, Any]]:
    """For `/health` — one entry per declared server with availability."""
    catalog = load_mcp_catalog()
    out: list[dict[str, Any]] = []
    for name, cfg in catalog.servers.items():
        out.append(
            {
                "name": name,
                "transport": cfg.transport,
                "description": cfg.description,
                "available": name in _tools_by_server,
                "tool_count": len(_tools_by_server.get(name, [])),
                "tools": [t.name for t in _tools_by_server.get(name, [])],
                "error": _errors.get(name),
            }
        )
    return out
