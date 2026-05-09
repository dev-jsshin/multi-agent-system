"""Backwards-compatible adapter for the API layer.

Step 3 moved actual graph construction into `app.graph.runner`. This module
stays so `from app.agent_core import get_runner` keeps working — it now
just delegates. Step 4 (dynamic) and Step 5 (static) plug into the same
indirection: the API still calls `get_runner(name)` and receives a
streamable CompiledStateGraph regardless of how the graph was assembled.
"""
from __future__ import annotations

from langgraph.graph.state import CompiledStateGraph

from app.graph.runner import get_workflow


def get_runner(agent_name: str) -> CompiledStateGraph:
    return get_workflow(agent_name)
