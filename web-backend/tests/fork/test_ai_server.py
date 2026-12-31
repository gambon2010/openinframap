"""The AI programs' MCP server (ai/server.py), asked as a program asks it."""

import asyncio
import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from mcp.server.mcpserver.exceptions import ToolError

from src.fork.ai import server
from src.fork.ai.refusal import Refused
from src.fork.auth.programs import Program
from src.fork.userdata.users import User


class Database:
    async def execute(self, *_: object) -> None:
        """The searches' settings: nothing to set here."""


def asked_by(**rights: bool):
    allowed = {"may_read": False, "may_change": False, "may_delete": False, **rights}
    program = Program(User("3", "Claude"), made_by=1, **allowed)
    request = SimpleNamespace(scope={"program": program, "db_connection": Database()})
    return SimpleNamespace(request_context=SimpleNamespace(request=request))


def test_the_tools_and_what_they_take():
    tools = {tool.name: tool for tool in asyncio.run(server.server.list_tools())}
    assert tools.keys() == {
        "find", "around", "details", "terrain", "my_layers", "change_layers", "show",
    }  # fmt: skip
    assert set(tools["find"].input_schema["properties"]) == {"query", "limit"}
    assert "substation" in (tools["around"].description or "")
    # What the model has to keep in mind: about 4 characters a word-piece.
    assert sum(len(tool.description or "") for tool in tools.values()) < 3500


def test_the_depots_uses_are_the_maps():
    constants = Path(__file__).parents[3] / "web/src/fork/modules/depots/depots.constants.ts"
    listed = constants.read_text().partition("export const USES = [")[2].partition("]")[0]
    assert set(server.DEPOT_USES.split(", ")) == set(re.findall(r"'(\w+)'", listed))


def test_a_program_without_the_right_is_refused():
    with pytest.raises(ToolError, match="hasn't allowed"):
        asyncio.run(server.find(asked_by(may_change=True), query="Molsheim"))


def test_a_refusal_is_said_in_words(monkeypatch):
    async def nowhere(*_: object) -> None:
        raise Refused("No such place.")

    monkeypatch.setattr(server, "find_everything", nowhere)
    with pytest.raises(ToolError, match="No such place"):
        asyncio.run(server.find(asked_by(may_read=True), query="Atlantis"))
    with pytest.raises(ToolError, match="Give lat and lon, or an area"):
        asyncio.run(server.around(asked_by(may_read=True), lat=48.5))
    with pytest.raises(ToolError, match="km goes with lat and lon"):
        asyncio.run(server.around(asked_by(may_read=True), area="Molsheim", km=10))


def test_a_result_is_said_briefly():
    found = {
        "type": "feature", "source": "site", "kind": "hospital", "subtype": None, "name": "Hôpital",
        "local_name": "Hôpital", "operator": None, "town": "Molsheim",
        "geometry": {"type": "Point", "coordinates": [7.491234567, 48.54]},
    }  # fmt: skip
    assert server.result_said(found) == {
        "name": "Hôpital", "is": "hospital", "town": "Molsheim", "lat": 48.54, "lon": 7.49123,
    }  # fmt: skip
