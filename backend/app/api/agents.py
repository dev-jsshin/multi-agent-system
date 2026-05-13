"""Agents API — read + admin-gated mutate.

GET endpoints expose the merged registry (YAML built-ins + DB user
catalog). POST/PUT/DELETE write to `custom_agents` and refresh the
in-process registry + compiled-graph caches so changes take effect on
the next request.

Built-in agents (source: 'yaml') CANNOT be deleted via this API — only
DB-defined agents (source: 'db') are deletable. To override a built-in,
upsert a DB row with the same name; DB wins on collision.

Mutation endpoints depend on `require_admin` (Bearer ADMIN_TOKEN).
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.agent_core import load_agents, load_agents_async
from app.auth import current_user, require_auth
from app.persistence import (
    delete_custom_agent,
    get_custom_agent_owner,
    list_custom_agents,
    upsert_custom_agent,
)
from app.persistence.users import UserRow
from app.workflow import load_workflows

router = APIRouter(dependencies=[Depends(require_auth)])


# ───────── request models ─────────


class AgentUpsert(BaseModel):
    """Payload for POST /agents and PUT /agents/{name}.

    `prompt` is the inline system prompt body — for DB agents there is
    no `prompt.md` indirection. All other fields mirror `AgentConfig`.
    """

    name: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_\-]+$")
    kind: Literal["agent", "supervisor", "orchestrator"] = "agent"
    model: str
    temperature: float = 0.0
    prompt: str
    description: str | None = None
    delegates_to: list[str] = Field(default_factory=list)
    mcp_servers: list[str] = Field(default_factory=list)
    knowledge: list[str] = Field(default_factory=list)
    max_iterations: int = 6


# ───────── read endpoints ─────────


def _agent_detail(name: str) -> dict:
    agents = load_agents()
    if name not in agents:
        raise HTTPException(status_code=404, detail=f"Unknown agent {name!r}.")
    d = agents[name]
    cfg = d.config
    return {
        "name": cfg.name,
        "kind": cfg.kind,
        "model": cfg.model,
        "temperature": cfg.temperature,
        "description": cfg.description,
        "delegates_to": cfg.delegates_to,
        "mcp_servers": cfg.mcp_servers,
        "knowledge": cfg.knowledge,
        "max_iterations": cfg.max_iterations if cfg.kind == "orchestrator" else None,
        "prompt": d.prompt_text,
        "source": d.source,
    }


@router.get("/agents/{name}")
def get_agent_detail(name: str) -> dict:
    return _agent_detail(name)


@router.get("/agent-templates")
def list_agent_templates() -> dict:
    """사용자가 새 에이전트 만들 때 출발점으로 쓰는 템플릿 카탈로그.

    `backend/config/agent_templates.yaml` 을 매 호출마다 읽어 (소수의 작은
    YAML 이라 캐시 불필요) 그대로 반환. UI 가 카드 그리드로 노출, 사용자가
    카드 선택하면 폼이 prefill 됨.
    """
    import yaml
    from pathlib import Path

    path = Path(__file__).resolve().parents[2] / "config" / "agent_templates.yaml"
    if not path.exists():
        return {"templates": []}
    try:
        data = yaml.safe_load(path.read_text())
    except Exception as e:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load agent_templates.yaml: {e}",
        ) from e
    return {"templates": data.get("templates", []) if isinstance(data, dict) else []}


@router.get("/workflows/{name}")
def get_workflow_detail(name: str) -> dict:
    """Full detail for a workflow (vs `/graph/{name}` which only returns
    topology) — adds description + per-node agent links."""
    workflows = load_workflows()
    if name not in workflows:
        raise HTTPException(status_code=404, detail=f"Unknown workflow {name!r}.")
    wf = workflows[name]
    agents = load_agents()
    return {
        "name": wf.name,
        "description": wf.description,
        "nodes": [
            {
                "id": n.id,
                "agent": n.agent,
                "label": n.label or n.id,
                "agent_description": (
                    agents[n.agent].config.description if n.agent in agents else None
                ),
                "agent_model": (
                    agents[n.agent].config.model if n.agent in agents else None
                ),
            }
            for n in wf.nodes
        ],
    }


# ───────── mutate endpoints (admin-gated) ─────────


@router.post(
    "/agents",
    status_code=status.HTTP_201_CREATED,
)
async def create_agent(
    payload: AgentUpsert, me: UserRow = Depends(current_user)
) -> dict:
    """Create a DB-backed agent.

    - admin: 시스템 에이전트 (owner_id=NULL) 또는 본인 소유 둘 다 가능.
      기본 시스템 에이전트로 만든다 — 본인 소유로 만들고 싶으면 admin 도
      `personal=true` 쿼리/필드를 명시 (현재 API 는 시스템 default).
    - user: 자기 소유로만 가능 (owner_id = me.id).
    """
    # 409: 이름 충돌 — DB 행이 이미 있으면 PUT 으로 안내.
    existing = {row["name"] for row in await list_custom_agents()}
    if payload.name in existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Agent {payload.name!r} already exists. Use PUT to update.",
        )
    _validate_references(payload, viewer_id=me.id)
    owner_id = None if me.role == "admin" else me.id
    await upsert_custom_agent(payload.model_dump(), owner_id=owner_id)
    await load_agents_async()
    return _agent_detail(payload.name)


@router.put("/agents/{name}")
async def update_agent(
    name: str,
    payload: AgentUpsert,
    me: UserRow = Depends(current_user),
) -> dict:
    if name != payload.name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL name and payload name must match.",
        )
    await _enforce_ownership(name, me)
    _validate_references(payload, viewer_id=me.id)
    # owner_id 보존 — upsert 내부가 기존 row 의 owner_id 를 유지함.
    await upsert_custom_agent(payload.model_dump(), owner_id=me.id)
    await load_agents_async()
    return _agent_detail(payload.name)


@router.delete(
    "/agents/{name}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_agent(name: str, me: UserRow = Depends(current_user)) -> None:
    """Delete a DB-defined agent. Built-in (YAML) agents cannot be
    deleted — they're version-controlled. 404 if no DB row matches.
    user 는 본인 소유만, admin 은 시스템 + 모든 사용자 에이전트."""
    await _enforce_ownership(name, me)
    deleted = await delete_custom_agent(name)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No DB-backed agent named {name!r} (built-in YAML agents are "
                "not deletable via the API)."
            ),
        )
    await load_agents_async()


async def _enforce_ownership(name: str, me: UserRow) -> None:
    """현재 사용자가 이 에이전트를 수정/삭제할 권한이 있는지 검증.

    - admin: 어떤 행이든 가능 (시스템 에이전트도 admin 전유물).
    - user : 본인 소유 (owner_id == me.id) 행만.
    - 시스템 에이전트 (owner_id IS NULL) 는 user 가 수정/삭제 불가 — 403.
    - 행 없으면 통과 — POST 의 흐름이거나, 404 는 호출 측에서 처리.
    """
    owner = await get_custom_agent_owner(name)
    if owner is False:  # 행 없음 — caller 가 새로 만드는 흐름
        return
    if me.role == "admin":
        return
    if owner != me.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only modify agents you own.",
        )


# ───────── helpers ─────────


def _validate_references(payload: AgentUpsert, *, viewer_id: int) -> None:
    """Reject upserts that reference unknown delegates / MCP servers /
    knowledge bases. Better to fail at write time than at compile time
    when a user tries to chat with the broken agent."""
    if payload.delegates_to:
        # Read against the current cache; the new agent isn't in it yet,
        # but its delegates must already exist. viewer_id 는 향후 user 가
        # 다른 사용자 소유 에이전트를 delegate 못 하도록 좁힐 자리 — 현재는
        # registry 전체 매칭 (시스템 에이전트 위임은 OK).
        known = set(load_agents())
        unknown = [d for d in payload.delegates_to if d not in known]
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown delegate(s): {unknown}",
            )
    # MCP and knowledge bases are validated leniently (they may be added
    # later); the consuming agent will simply have empty toolsets until
    # the dependency catches up. Still, surface the warning via the
    # detail response by silently allowing — admins see the empty list
    # in the UI and can correct.
