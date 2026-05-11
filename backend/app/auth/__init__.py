"""Admin-token gate (Phase 3A stopgap).

We're shipping the dynamic catalog API to external users before Phase 4
real auth lands, so any endpoint that mutates platform state (creates /
edits / deletes agents, workflows, MCP servers) MUST depend on
`require_admin` to keep random callers from reshaping the catalog.

Mechanism:
- Set `ADMIN_TOKEN` in `backend/.env`.
- Mutating requests must send `Authorization: Bearer <ADMIN_TOKEN>`.
- If `ADMIN_TOKEN` is unset, mutations are refused entirely (closed by
  default — better to break a misconfigured deploy than to expose a
  blank-token write surface).

Phase 4 replaces this with real per-user identity + RBAC.
"""
from __future__ import annotations

import os

from fastapi import Header, HTTPException, status


def require_admin(authorization: str | None = Header(default=None)) -> None:
    """FastAPI dependency: refuse the request unless the bearer token
    in the `Authorization` header matches `ADMIN_TOKEN`."""
    expected = os.environ.get("ADMIN_TOKEN", "").strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "ADMIN_TOKEN is not configured on this server. "
                "Mutating endpoints are disabled until an admin token is set."
            ),
        )
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or malformed Authorization header (expected 'Bearer <token>').",
            headers={"WWW-Authenticate": "Bearer"},
        )
    presented = authorization.split(" ", 1)[1].strip()
    if presented != expected:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin token.",
        )


__all__ = ["require_admin"]
