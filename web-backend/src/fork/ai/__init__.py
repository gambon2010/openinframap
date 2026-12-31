"""
Fork: the map for AI models (docs/plans/archive/ai-access.md): an MCP server at /mcp, the common way
to give a model tools, inside the backend. A program (Open WebUI, Claude Code) reaches it with
its key (../auth/programs.py), which says who it is and what it may do.

- server.py: the server and its tools, as the model is told of them;
- kinds.py, areas.py, things.py: what the reading tools look for, where, and what's known of it;
- layers.py: the user's own layers, seen and changed;
- refusal.py: what a tool can't do, said to the model.

The searches, rules and saves are the app's own.
"""

from .server import running, routes

__all__ = ["routes", "running"]
