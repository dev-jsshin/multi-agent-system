"""Compile and cache workflow graphs.

Three shapes of graph are supported, all chosen by `get_workflow(name)`:

1. **simple**     — single-node graph for an agent whose `kind` is `"agent"`.
                    `START → agent → END`.

2. **supervisor** — routing graph for an agent whose `kind` is `"supervisor"`.
                    `START → supervisor → {leaf} → END`. The supervisor picks
                    a leaf at runtime via `Command(goto=…)`.

3. **workflow**   — declarative DAG loaded from `workflows/<name>.yaml`. Wires
                    leaf agents together by id; edges may reference the
                    sentinels `__start__` and `__end__`.

Names live in a single namespace: workflows take precedence over agents on
collision (workflows are intentionally explicit). Step 6 will reuse the same
compiler outputs to publish a `/graph/<name>` snapshot for the trace UI.
"""
from __future__ import annotations

from functools import lru_cache

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.graph.state import CompiledStateGraph

from app.agent_core.registry import AgentDefinition, get_agent
from app.graph.nodes import agent_node, orchestrator_node, supervisor_node
from app.graph.state import WorkflowState
from app.workflow.registry import load_workflows
from app.workflow.schema import (
    END_SENTINEL,
    START_SENTINEL,
    WorkflowDef,
)

# Default to in-memory; the FastAPI lifespan swaps in an AsyncSqliteSaver
# at startup so threads survive restarts. All compiled graphs cache the
# checkpointer reference, so swapping at runtime requires invalidating
# the cache — see `set_checkpointer`.
_checkpointer: BaseCheckpointSaver = MemorySaver()


def set_checkpointer(cp: BaseCheckpointSaver) -> None:
    """Install a new checkpointer and invalidate compiled graph cache.

    Compiled `StateGraph`s bind their checkpointer at compile time, so
    we have to drop the lru_cache when the checkpointer changes.
    """
    global _checkpointer
    _checkpointer = cp
    get_workflow.cache_clear()


def current_checkpointer() -> BaseCheckpointSaver:
    return _checkpointer


@lru_cache(maxsize=None)
def get_workflow(name: str) -> CompiledStateGraph:
    """Resolve a name → compiled graph. Workflows win on collision."""
    workflows = load_workflows()
    if name in workflows:
        return _compile_yaml_workflow(workflows[name])

    definition = get_agent(name)
    if definition.config.kind == "supervisor":
        return _build_supervisor_workflow(definition)
    if definition.config.kind == "orchestrator":
        return _build_orchestrator_workflow(definition)
    return _build_simple_workflow(definition)


def _build_simple_workflow(definition: AgentDefinition) -> CompiledStateGraph:
    graph = StateGraph(WorkflowState)
    graph.add_node(definition.config.name, agent_node(definition))
    graph.set_entry_point(definition.config.name)
    graph.add_edge(definition.config.name, END)
    return graph.compile(checkpointer=_checkpointer)


def _build_orchestrator_workflow(definition: AgentDefinition) -> CompiledStateGraph:
    """Build the iterative router topology:

        START → orchestrator → worker_i → orchestrator → ... → END

    Each worker returns to the orchestrator (back-edge) instead of going
    directly to END. The orchestrator's `Command(goto=END)` is what ends
    the loop (either by LLM decision or the max-iterations guard).
    """
    name = definition.config.name
    delegates = definition.config.delegates_to

    graph = StateGraph(WorkflowState)
    graph.add_node(name, orchestrator_node(definition))
    graph.set_entry_point(name)

    for sub_name in delegates:
        sub_def = get_agent(sub_name)
        if sub_def.config.kind != "agent":
            raise ValueError(
                f"Orchestrator {name!r} delegates to {sub_name!r}, which is "
                f"not a leaf agent (kind={sub_def.config.kind!r}). "
                "Nested orchestrators / supervisors are not supported.",
            )
        graph.add_node(sub_name, agent_node(sub_def))
        # Back-edge: workers return to the orchestrator for re-evaluation.
        graph.add_edge(sub_name, name)

    return graph.compile(checkpointer=_checkpointer)


def _build_supervisor_workflow(definition: AgentDefinition) -> CompiledStateGraph:
    """Build `START → <supervisor> → {sub_agent} → END`.

    Each node is registered under its agent name so node-level filters in
    the API layer can resolve a node back to its `AgentConfig.kind` via the
    registry.
    """
    name = definition.config.name
    delegates = definition.config.delegates_to

    graph = StateGraph(WorkflowState)
    graph.add_node(name, supervisor_node(definition))
    graph.set_entry_point(name)

    for sub_name in delegates:
        sub_def = get_agent(sub_name)
        if sub_def.config.kind != "agent":
            raise ValueError(
                f"Supervisor {name!r} delegates to {sub_name!r}, which is "
                f"not a leaf agent (kind={sub_def.config.kind!r}). "
                "Nested supervisors are not supported yet.",
            )
        graph.add_node(sub_name, agent_node(sub_def))
        graph.add_edge(sub_name, END)

    return graph.compile(checkpointer=_checkpointer)


def _compile_yaml_workflow(wf: WorkflowDef) -> CompiledStateGraph:
    """Compile a declarative workflow YAML into a LangGraph state graph."""
    graph = StateGraph(WorkflowState)

    # Validate every node references a leaf agent before adding any.
    node_ids: set[str] = set()
    for node in wf.nodes:
        if node.id in node_ids:
            raise ValueError(
                f"Workflow {wf.name!r} has duplicate node id {node.id!r}.",
            )
        node_ids.add(node.id)

        agent_def = get_agent(node.agent)
        if agent_def.config.kind != "agent":
            raise ValueError(
                f"Workflow {wf.name!r} node {node.id!r} references "
                f"{node.agent!r}, which is not a leaf agent "
                f"(kind={agent_def.config.kind!r}).",
            )
        graph.add_node(node.id, agent_node(agent_def))

    # Wire edges, honoring the sentinels.
    has_entry = False
    for edge in wf.edges:
        src, dst = edge.src, edge.dst
        if src == START_SENTINEL:
            if dst not in node_ids:
                raise ValueError(
                    f"Workflow {wf.name!r} has __start__ edge to unknown "
                    f"node {dst!r}.",
                )
            graph.set_entry_point(dst)
            has_entry = True
            continue
        if dst == END_SENTINEL:
            if src not in node_ids:
                raise ValueError(
                    f"Workflow {wf.name!r} has __end__ edge from unknown "
                    f"node {src!r}.",
                )
            graph.add_edge(src, END)
            continue
        if src not in node_ids or dst not in node_ids:
            raise ValueError(
                f"Workflow {wf.name!r} edge {src!r} → {dst!r} references "
                "an unknown node.",
            )
        graph.add_edge(src, dst)

    if not has_entry:
        raise ValueError(
            f"Workflow {wf.name!r} has no edge from {START_SENTINEL!r}.",
        )

    return graph.compile(checkpointer=_checkpointer)
