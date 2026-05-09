"""Shared state schema for workflow graphs.

A workflow is a directed graph of nodes; each node reads and writes pieces
of this state. Step 3 keeps the schema minimal — just `messages` with the
LangGraph `add_messages` reducer so node outputs append to the history
instead of replacing it. Step 4 (dynamic) will extend this with routing
fields (e.g. `next_agent`); Step 5 (static) with whatever the YAML DAG
describes.
"""
from __future__ import annotations

from typing import Annotated, TypedDict

from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages


class WorkflowState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]
