from src.fork.userdata.access import Level, at_least, level_of
from src.fork.userdata.situations import may_change, visible
from src.fork.userdata.users import ANYONE, User

alice = User(id="1", name="Alice")
admin = User(id="2", name="Root", is_admin=True)


def test_the_owner_and_what_is_shared():
    assert level_of(alice, 1, None) == "owner"
    assert level_of(alice, 3, "view") == "view"
    assert level_of(alice, 3, "modify") == "modify"
    assert level_of(alice, 3, None) == "none"
    # Admins see nothing more of other people's layers.
    assert level_of(admin, 3, None) == "none"


def test_a_layer_without_an_owner_is_nobodys():
    # Every layer has an owner (migration 003); one without is out of reach, not
    # open to everyone. Without the login (tests, scripts): everything.
    assert level_of(alice, None, None) == "none"
    assert level_of(admin, None, None) == "none"
    assert level_of(alice, None, "modify") == "modify"
    assert level_of(ANYONE, 3, None) == "owner"


def test_levels_are_ordered():
    assert at_least("owner", "modify") and at_least("modify", "view")
    assert not at_least("view", "modify") and not at_least("none", "view")


def test_a_situation_is_seen_by_who_can_view_all_its_layers():
    levels: dict[str, Level] = {"a": "view", "b": "owner", "c": "none"}
    assert visible(["a", "b"], levels)
    assert not visible(["a", "c"], levels) and not visible(["a", "gone"], levels)
    assert visible(None, {})


def test_a_situation_is_changed_by_its_author_or_an_owner_of_its_layers():
    viewer: dict[str, Level] = {"a": "view", "b": "modify", "c": "owner"}
    assert may_change(alice, 1, ["a"], viewer)
    assert not may_change(alice, 3, ["a", "b"], viewer) and not may_change(alice, None, ["a"], viewer)
    assert may_change(alice, 3, ["a", "c"], viewer)
    # From before situations had layers: an admin.
    assert may_change(admin, None, None, {}) and not may_change(alice, None, None, viewer)
    assert may_change(ANYONE, 3, ["a"], {})
