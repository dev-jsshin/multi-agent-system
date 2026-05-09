"""Compile and cache workflow graphs.

For Step 3 every agent gets a single-node graph (entry → agent → END).
Step 4 will add multi-node graphs (supervisor + sub-agents) and Step 5
will compile a YAML DAG into the same shape; the call site stays the
same: `get_workflow(<agent_name>)` returns a `CompiledStateGraph` that
the API streams via `.astream_events(...)`.
"""
from __future__ import annotations

from functools import lru_cache

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.graph.state import CompiledStateGraph

from app.agent_core.registry import get_agent
from app.graph.nodes import agent_node
from app.graph.state import WorkflowState

# Single in-process checkpointer shared by every compiled workflow.
# Threads are isolated by `thread_id`, so this is safe across agents.
_checkpointer = MemorySaver()


@lru_cache(maxsize=None)
def get_workflow(agent_name: str) -> CompiledStateGraph:
    definition = get_agent(agent_name)

    graph = StateGraph(WorkflowState)
    graph.add_node("agent", agent_node(definition))
    graph.set_entry_point("agent")
    graph.add_edge("agent", END)
    return graph.compile(checkpointer=_checkpointer)
