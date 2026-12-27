"""Who else has My layers open (userdata/presence.py)."""

import pytest
from starlette.exceptions import HTTPException

from src.fork.userdata.presence import GONE_AFTER, Presence, Selected, coordinate, people_json, read_selected
from src.fork.userdata.users import User

ANN, BOB = User("1", "Ann"), User("2", "Bob")
SHARED, PRIVATE = Selected("shared", "a"), Selected("private", "b")


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


def test_here_until_it_leaves_or_is_silent_too_long():
    clock = Clock()
    here = Presence(clock)
    assert here.say(ANN, "p1", ())
    assert not here.say(ANN, "p1", ())  # again: nothing new
    assert here.say(ANN, "p1", (SHARED,))
    assert [each.name for each in here.others(BOB)] == ["Ann"]
    assert here.others(ANN) == []
    assert not here.leave(BOB, "p1")  # someone else's page
    clock.now = GONE_AFTER + 1
    assert here.others(BOB) == []
    here.say(ANN, "p1", ())
    assert here.leave(ANN, "p1")
    assert here.others(BOB) == []


def test_only_what_is_in_a_layer_both_see_is_told():
    here = Presence()
    here.say(ANN, "p1", (SHARED, PRIVATE))
    here.say(ANN, "p2", (SHARED,))
    others = here.others(BOB)
    assert people_json(others, {"shared", "bobs"}, {"1": {"shared", "private"}}) == [
        {"id": "1", "name": "Ann", "selected": [{"layer": "shared", "item": "a"}]}
    ]
    assert people_json(others, {"bobs"}, {"1": {"shared", "private"}}) == []


def test_points_are_told_once_and_not_to_who_points():
    here = Presence()
    here.point(ANN, 7.75, 48.58)
    assert [point.lat for point in here.points_after(BOB, 0)] == [48.58]
    assert here.points_after(BOB, here.last_point) == []
    assert here.points_after(ANN, 0) == []


@pytest.mark.parametrize("value", ["a", [1], [{"layer": "x"}], [{"layer": "x", "item": "i" * 65}]])
def test_a_selection_that_is_not_one_is_refused(value):
    with pytest.raises(HTTPException):
        read_selected(value)


@pytest.mark.parametrize("value", [None, "7", True, 181, float("nan")])
def test_a_position_that_is_not_one_is_refused(value):
    with pytest.raises(HTTPException):
        coordinate(value, 180)
