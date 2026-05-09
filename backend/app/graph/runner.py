"""Compile and cache workflow graphs.

Two shapes are supported:

- **simple**     — single-node graph (`START → agent → END`) for an
                   agent whose `kind` is `"agent"`.
- **supervisor** — routing graph (`START → supervisor → {sub_agent} → END`)
                   for an agent whose `kind` is `"supervisor"`. Each
                   sub-agent listed in `delegates_to` is added as a leaf
                   node; the supervisor returns `Command(goto=…)` to pick
                   one at runtime.

Step 5 (static YAML DAG) will hook in by adding a third builder that
takes a graph definition file and assembles the same primitives.
"""
from __future__ import annotations

from functools import lru_cache

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.graph.state import CompiledStateGraph

from app.agent_core.registry import AgentDefinition, get_agent
from app.graph.nodes import agent_node, supervisor_node
from app.graph.state import WorkflowState

# Single in-process checkpointer shared by every compiled workflow.
# Threads are isolated by `thread_id`, so this is safe across agents.
_checkpointer = MemorySaver()


@lru_cache(maxsize=None)
def get_workflow(agent_name: str) -> CompiledStateGraph:
    definition = get_agent(agent_name)
    if definition.config.kind == "supervisor":
        return _build_supervisor_workflow(definition)
    return _build_simple_workflow(definition)


def _build_simple_workflow(definition: AgentDefinition) -> CompiledStateGraph:
    graph = StateGraph(WorkflowState)
    graph.add_node("agent", agent_node(definition))
    graph.set_entry_point("agent")
    graph.add_edge("agent", END)
    return graph.compile(checkpointer=_checkpointer)


def _build_supervisor_workflow(definition: AgentDefinition) -> CompiledStateGraph:
    """Build `START → <supervisor> → {sub_agent} → END`.

    Each node is registered under its **agent name** (not a generic label
    like "supervisor"), so node-level filters in the API layer can resolve
    a node back to its `AgentConfig.kind` via the registry.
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
