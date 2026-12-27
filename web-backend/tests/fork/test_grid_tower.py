"""GET /grid/tower/<osm_id>/lines (src/fork/grid/tower.py): the lines a tower carries,
each once, with a made-up network (the tracing itself: test_line_trace.py)."""

import asyncio
import importlib
import json
from types import SimpleNamespace

import pytest
from starlette.exceptions import HTTPException

tower_module = importlib.import_module("src.fork.grid.tower")

SHAPE = {"type": "MultiLineString", "coordinates": [[[7, 47], [8, 48]]]}


def carried(monkeypatch, passing: list[int], traced: dict[int, set[int]], tower: str = "5") -> list[dict]:
    """The answer for a tower these ways pass by, of which some are followed to these."""

    class Database:
        async def execute(self, statement, params=None):
            if "tower_number" in f"{statement} {params}":
                # Whether there are numbers, then this tower's.
                return SimpleNamespace(scalar=lambda: "48")
            assert "osm_power_tower" in str(statement)
            return [(way,) for way in passing]

    async def trace(_database, way):
        return ("index", SimpleNamespace(ways=lambda _index: traced[way])) if way in traced else None

    async def shape(*_arguments):
        return {"geometry": SHAPE}

    monkeypatch.setattr(tower_module, "trace", trace)
    monkeypatch.setattr(tower_module, "traced_line", shape)
    monkeypatch.setattr(tower_module, "line_alone", shape)
    request = SimpleNamespace(path_params={"osm_id": tower}, scope={"db_connection": Database()})
    answer = json.loads(asyncio.run(tower_module.tower_lines(request)).body)
    assert answer["number"] == "48"
    return answer["lines"]


def test_two_ways_of_one_line_are_one_line(monkeypatch):
    lines = carried(monkeypatch, [1, 2, 3], {1: {1, 2, 9}, 3: {3}})
    assert lines == [{"ways": [1, 2, 9], "geometry": SHAPE}, {"ways": [3], "geometry": SHAPE}]


def test_a_line_outside_the_network_alone(monkeypatch):
    assert carried(monkeypatch, [4], {}) == [{"ways": [4], "geometry": SHAPE}]


def test_no_line(monkeypatch):
    assert carried(monkeypatch, [], {}) == []


def test_not_a_tower_id(monkeypatch):
    with pytest.raises(HTTPException) as error:
        carried(monkeypatch, [], {}, tower="five")
    assert error.value.status_code == 400
