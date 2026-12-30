"""Merging two installations' changes (userdata/merge.py). merge-cases.json is the
browser's too (state/merge.test.ts)."""

import json
from pathlib import Path

import pytest

from src.fork.userdata.merge import DELETED, fields_of, from_fields, merge, same

CASES = json.loads(
    (
        Path(__file__).parents[3] / "web/src/fork/modules/userlayers/state/merge-cases.json"
    ).read_text()
)  # fmt: skip


def item(name: str, **more: object) -> dict:
    return {
        "type": "Feature",
        "id": "f",
        "layer_id": "L",
        "geometry": {"type": "Point", "coordinates": [7.75, 48.58]},
        "properties": {"name": name, **more},
    }


def mine_stays(_field: str) -> bool:
    return False


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
def test_the_cases_shared_with_the_browser(case):
    merged = merge(case["base"], case["mine"], case["theirs"], mine_stays)
    assert merged.conflicts == case["conflicts"]
    if "merged" in case:
        result = merged.result
        assert result is None if case["merged"] is None else fields_of(result) == fields_of(case["merged"])


def test_the_caller_says_whose_stays_of_each_field():
    base, mine, theirs = item("Alpha", notes="a"), item("Bravo", notes="b"), item("Charlie", notes="c")
    merged = merge(base, mine, theirs, lambda field: field == "properties.notes")
    assert merged.result == item("Bravo", notes="c")
    assert merged.conflicts == ["properties.name", "properties.notes"]


def test_what_one_side_changed_is_not_lost_when_the_other_deletes_it():
    base, changed = item("Alpha"), item("Bravo")
    for mine, theirs in [(None, changed), (changed, None)]:
        merged = merge(base, mine, theirs, mine_stays)
        assert (merged.result, merged.conflicts) == (changed, [DELETED])


def test_fields_go_back_into_an_item_unchanged():
    whole = item("Alpha", sidc="SFGPUCI----D---", modifiers={"T": "1"}, about=None)
    assert from_fields("f", fields_of(whole)) == whole


def test_a_yes_is_not_a_one_and_a_field_that_holds_nothing_is_there():
    assert not same({"locked": True}, {"locked": 1}) and not same([True], [1])
    assert not same({"about": None}, {}) and same([1.0, {"a": 2}], [1, {"a": 2.0}])
