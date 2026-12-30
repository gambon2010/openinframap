"""What an item becomes from the changes known of it (userdata/exchange/fold.py, made.py)."""

import random

from src.fork.userdata.exchange.fold import fold, newly_lost
from src.fork.userdata.exchange.made import Made, layer_story, limited_to
from src.fork.userdata.merge import ABSENT, DELETED

ITEM = "11111111-1111-1111-1111-111111111111"


def item(name: str = "Alpha", layer: str = "L", **more: object) -> dict:
    point = {"type": "Point", "coordinates": [7, 48]}
    return {
        "type": "Feature",
        "id": ITEM,
        "layer_id": layer,
        "geometry": point,
        "properties": {"name": name, **more},
    }


def made(origin: str, stamp: int, before: dict | None, after: dict | None) -> Made:
    return Made(origin, stamp, stamp, None, ITEM, before, after, "", origin)


def test_the_later_of_two_unaware_changes_stays_and_the_other_is_kept_to_check():
    start = made("A", 1, None, item())
    ours, theirs = made("A", 2, item(), item("Bravo")), made("B", 3, item(), item("Charlie", notes="n"))
    folded = fold([start, theirs, ours])
    assert folded.state == item("Charlie", notes="n")
    assert list(folded.lost) == ["properties.name"]
    lost = folded.lost["properties.name"]
    assert (lost.value, lost.kept, lost.lost) == ("Bravo", theirs, ours)


def test_a_change_made_knowing_the_other_is_no_conflict():
    folded = fold([made("A", 1, None, item()), made("B", 2, item(), item("Bravo"))])
    assert folded.state == item("Bravo") and folded.lost == {}


def test_different_fields_are_both_kept():
    start = made("A", 1, None, item())
    folded = fold([start, made("A", 2, item(), item("Bravo")), made("B", 3, item(), item(notes="n"))])
    assert folded.state == item("Bravo", notes="n") and folded.lost == {}


def test_deleted_here_and_changed_there_it_stays_whichever_came_first():
    start, renamed = made("A", 1, None, item()), made("A", 2, item(), item("Bravo"))
    for deletion, change in [(3, 4), (4, 3)]:
        gone = made("A", deletion, item("Bravo"), None)
        changed = made("B", change, item(), item(notes="n"))
        folded = fold([start, renamed, gone, changed])
        assert folded.state == item("Bravo", notes="n")
        assert folded.lost[DELETED].lost == gone and folded.lost[DELETED].kept == changed


def test_putting_the_other_value_back_settles_it_everywhere():
    start = made("A", 1, None, item())
    ours, theirs = made("A", 2, item(), item("Bravo")), made("B", 3, item(), item("Charlie"))
    chosen = made("A", 4, item("Charlie"), item("Delta"))
    folded = fold([start, ours, theirs, chosen])
    assert folded.state == item("Delta") and folded.lost == {}


def test_only_what_has_just_arrived_is_to_check_and_only_if_it_differs():
    start = made("A", 1, None, item())
    ours, theirs = made("A", 2, item(), item("Bravo")), made("B", 3, item(), item("Charlie"))
    folded = fold([start, ours, theirs])
    assert list(newly_lost(folded, {theirs.id})) == ["properties.name"]
    assert newly_lost(folded, {("C", 9)}) == {}
    back = fold([start, ours, theirs, made("C", 4, item("Charlie"), item("Bravo"))])
    assert newly_lost(back, {theirs.id}) == {}


def test_a_field_one_added_and_the_other_did_not_have():
    start = made("A", 1, None, item())
    folded = fold([start, made("A", 2, item(), item(notes="a")), made("B", 3, item(), item(notes="b"))])
    assert folded.lost["properties.notes"].value == "a"
    assert folded.lost["properties.notes"].value is not ABSENT


def test_whatever_the_order_the_changes_arrive_in_the_item_is_the_same():
    """Three computers change one item at random, hearing of each other now and then."""
    for seed in range(60):
        chance = random.Random(seed)
        known: dict[str, list[Made]] = {origin: [made("A", 1, None, item())] for origin in "ABC"}
        for stamp in range(2, 14):
            origin = chance.choice("ABC")
            if chance.random() < 0.4:
                known[origin] = list({c.id: c for o in "ABC" for c in known[o]}.values())
            now = fold(known[origin]).state
            after = None if now and chance.random() < 0.15 else item(chance.choice("abcd"))
            if now or after:
                known[origin] = [*known[origin], made(origin, stamp, now, after)]
        everything = list({c.id: c for o in "ABC" for c in known[o]}.values())
        in_order = fold(everything)
        added = fold([])
        for change in chance.sample(everything, len(everything)):
            added.add(change)
        assert added.state == in_order.state and added.lost == in_order.lost


def test_an_item_that_leaves_the_layers_is_gone_and_one_that_comes_is_new():
    move = made("A", 2, item(layer="L"), item(layer="M"))
    gone, new = limited_to(move, {"L"}), limited_to(move, {"M"})
    assert gone and (gone.before, gone.after) == (item(layer="L"), None)
    assert new and (new.before, new.after) == (None, item(layer="M"))
    assert limited_to(move, {"L", "M"}) == move and limited_to(move, {"N"}) is None


def test_a_layers_lock_and_its_deletion_stay_here():
    def layer(name: str, **style: object) -> dict:
        return {"id": "L", "name": name, "style": style}

    def change(number: int, before: dict | None, after: dict | None) -> Made:
        return Made("A", number, number, "L", None, before, after, "", None)

    units, locked = layer("Units", symbolScale=5), layer("Units", symbolScale=5, locked=True)
    story = layer_story(
        [
            change(1, None, units),
            change(2, units, locked),
            change(3, locked, None),
            change(4, None, locked),
            change(5, locked, layer("Ours", symbolScale=5, locked=True)),
        ]
    )
    told = [(each.number, each.before, each.after) for each in story]
    assert told == [(1, None, units), (5, units, layer("Ours", symbolScale=5))]
