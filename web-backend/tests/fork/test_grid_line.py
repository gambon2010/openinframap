"""GET /grid/line/<osm_id> (src/fork/grid/line.py): what it answers for a traced line
(a made-up trace; the tracing itself: test_line_trace.py), and for a line outside the
network, from a fake database."""

import asyncio
import json
from types import SimpleNamespace

import pytest
from starlette.exceptions import HTTPException

from src.fork import line_trace as lt
import importlib

line_module = importlib.import_module("src.fork.grid.line")

# Two substations and a junction between them; a stub off the junction.
BEVERCE, JUNCTION, AUBANGE, STUB_END = 1, 2, 3, 4
WAY, PARALLEL_WAY, STUB_WAY = 10, 11, 12


def edge(edge_id: int, way: int, source: int, target: int, length_m: float) -> lt.Edge:
    return lt.Edge(edge_id, way, source, target, frozenset({225000}), None, length_m, (1, 0), (-1, 0))


def made_up_index() -> lt.GridIndex:
    index = lt.GridIndex()
    index.nodes = {
        BEVERCE: lt.Node("substation", 101, "Bévercé"),
        JUNCTION: lt.Node("junction", None, None),
        AUBANGE: lt.Node("substation", 103, "Aubange"),
        STUB_END: lt.Node("junction", None, None),
    }
    for e in [
        edge(0, WAY, BEVERCE, JUNCTION, 1000),
        edge(1, WAY, JUNCTION, AUBANGE, 1500),
        # A second circuit beside the first, a little longer: counted once, the shorter.
        edge(2, PARALLEL_WAY, BEVERCE, JUNCTION, 1200),
        edge(3, STUB_WAY, JUNCTION, STUB_END, 800),
    ]:
        index.add(e)
    return index


def made_up_trace() -> lt.Trace:
    return lt.Trace(
        voltage=225000, edges={0, 1, 2, 3}, stubs={STUB_WAY}, stations={BEVERCE, AUBANGE}, complete=False
    )


def shape(x: float) -> str:
    return json.dumps({"type": "LineString", "coordinates": [[x, 50], [x + 1, 50]]})


# Each way's voltages, as tagged.
VOLTAGE_TAGS = {WAY: "225000;63000", PARALLEL_WAY: "63000;225000"}


class FakeDatabase:
    """Answers line.py's queries: whether there's a grid, the ways and the grid's
    stretches asked for, the line alone (`alone`: its pieces' lengths)."""

    def __init__(self, has_grid: bool = True, alone: list[float] | None = None):
        self.has_grid = has_grid
        self.alone = alone or []

    async def execute(self, statement, params=None):
        sql = str(statement)
        if "to_regclass('grid_edge')" in sql:
            return SimpleNamespace(scalar=lambda: self.has_grid)
        if "osm_id = ANY(:ids)" in sql:
            return [(shape(way), VOLTAGE_TAGS[way]) for way in sorted(params["ids"])]
        if "FROM grid_edge" in sql:
            return [(shape(100 + e), "225000") for e in sorted(params["ids"])]
        if "osm_id = :osm_id" in sql:
            return [
                SimpleNamespace(_mapping={"geometry": shape(i), "length_m": length})
                for i, length in enumerate(self.alone)
            ]
        raise AssertionError(f"unexpected query: {sql}")


def answer(monkeypatch, osm_id: str, database: FakeDatabase, trace: lt.Trace | None = None) -> dict:
    async def load_index(_database):
        return made_up_index()

    monkeypatch.setattr(line_module, "load_index", load_index)
    monkeypatch.setattr(line_module, "trace_line", lambda index, way: trace)
    request = SimpleNamespace(path_params={"osm_id": osm_id}, scope={"db_connection": database})
    response = asyncio.run(line_module.line(request))
    return json.loads(response.body)


def test_a_traced_line_its_stations_by_name(monkeypatch):
    found = answer(monkeypatch, "10", FakeDatabase(), made_up_trace())
    assert found["stations"] == [
        {"kind": "substation", "osm_id": 103, "name": "Aubange"},
        {"kind": "substation", "osm_id": 101, "name": "Bévercé"},
    ]
    assert (found["voltages_kv"], found["complete"]) == ([225], False)


def test_a_traced_line_s_length_parallel_circuits_once(monkeypatch):
    found = answer(monkeypatch, "10", FakeDatabase(), made_up_trace())
    assert found["length_km"] == 3.3


def test_a_traced_line_s_parts_whole_ways_and_stubs_on_their_circuit(monkeypatch):
    found = answer(monkeypatch, "10", FakeDatabase(), made_up_trace())
    circuits = sorted((p["coordinates"][0][0], p["index"], p["count"]) for p in found["parts"])
    assert circuits == [(WAY, 1, 2), (PARALLEL_WAY, 2, 2), (103, 1, 1)]
    assert found["geometry"]["coordinates"] == [p["coordinates"] for p in found["parts"]]


def test_a_line_outside_the_network_alone(monkeypatch):
    found = answer(monkeypatch, "10", FakeDatabase(alone=[1200, 850]), trace=None)
    assert found == {
        "stations": [],
        "length_km": 2.0,
        "voltages_kv": [],
        "complete": True,
        "geometry": {
            "type": "MultiLineString",
            "coordinates": [[[0, 50], [1, 50]], [[1, 50], [2, 50]]],
        },
    }


def test_no_grid_built_the_line_alone(monkeypatch):
    found = answer(monkeypatch, "10", FakeDatabase(has_grid=False, alone=[500]), made_up_trace())
    assert (found["stations"], found["length_km"]) == ([], 0.5)


def test_an_unknown_line(monkeypatch):
    with pytest.raises(HTTPException) as error:
        answer(monkeypatch, "10", FakeDatabase())
    assert error.value.status_code == 404


def test_not_a_line_id(monkeypatch):
    with pytest.raises(HTTPException) as error:
        answer(monkeypatch, "ten", FakeDatabase())
    assert error.value.status_code == 400


def test_which_circuit_of_a_way_a_line_is():
    assert line_module.circuit_of("63000;20000", 63000) == {"index": 1, "count": 2}
    assert line_module.circuit_of("400000;225000", 225000) == {"index": 2, "count": 2}
    assert line_module.circuit_of("225000", 225000) == {"index": 1, "count": 1}
    assert line_module.circuit_of(None, 225000) == {"index": 1, "count": 1}
