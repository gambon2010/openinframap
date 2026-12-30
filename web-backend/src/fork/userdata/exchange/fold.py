"""Fork: what an item or a layer becomes from all the changes known of it, wherever they
were made: each merged in turn (../merge.py), in the order every computer puts them in. So
two computers that know the same changes have the same item, whatever the way they came. Pure.

A change made without knowing an earlier one shows: it didn't start from what that one left.
Of a field both changed, the later stays, and the other's value is kept to be checked.
"""

from collections.abc import Collection, Iterable
from dataclasses import dataclass, field
from typing import Any

from ..merge import ABSENT, DELETED, fields_of, merge, same
from .made import Made


@dataclass(frozen=True)
class Lost:
    """A value that didn't stay, though whoever changed it after didn't know of it."""

    value: Any
    kept: Made
    lost: Made


@dataclass
class Fold:
    state: dict | None = None
    # Of each field: the values that didn't stay.
    lost: dict[str, Lost] = field(default_factory=dict)
    _changes: list[Made] = field(default_factory=list)
    # What it was when deleted; the last change to each field, and to it.
    _deleted: dict | None = None
    _changed_by: dict[str, Made] = field(default_factory=dict)

    def add(self, change: Made) -> None:
        """One more change, wherever its place is; one there already, as it's told now."""
        if not self._changes or change.key > self._changes[-1].key:
            self._changes.append(change)
            self._merge_in(change, first=len(self._changes) == 1)
            return
        others = [each for each in self._changes if each.id != change.id]
        self.__dict__.update(fold([*others, change]).__dict__)

    def _merge_in(self, change: Made, first: bool) -> None:
        if first:
            # What came before isn't known (it came from a layer not shared).
            self.state = change.before
        was = self.state
        came_back = was is None and change.before is not None and change.after is not None
        if came_back:
            merged = merge(change.before, self._deleted or change.before, change.after, later_stays)
            conflicts = [DELETED]
        else:
            merged = merge(change.before, was, change.after, later_stays)
            conflicts = merged.conflicts
        self.state = merged.result
        if self.state is None:
            self._deleted = was or self._deleted
            self.lost = {}
            self._changed_by = {DELETED: change}
            return
        self._settle(change)
        for name in conflicts:
            self._keep_lost(name, change, was)
        for name in changed_fields(change):
            self._changed_by[name] = change

    def _keep_lost(self, name: str, change: Made, was: dict | None) -> None:
        if name == DELETED:
            # Kept, whichever came first: the deletion is what didn't stay.
            deletion = change if change.after is None else self._changed_by.get(DELETED, change)
            kept = self._last_change() if change.after is None else change
            self.lost[DELETED] = Lost(True, kept or change, deletion)
            return
        value = fields_of(was).get(name, ABSENT) if was else ABSENT
        self.lost[name] = Lost(value, change, self._changed_by.get(name, change))

    def _last_change(self) -> Made | None:
        return max(self._changed_by.values(), key=lambda each: each.key, default=None)

    def _settle(self, change: Made) -> None:
        """A field changed again by whose value was lost: they knew both."""
        for name in changed_fields(change):
            if name in self.lost and self.lost[name].lost.origin == change.origin:
                del self.lost[name]


def fold(changes: Iterable[Made]) -> Fold:
    folded = Fold()
    for change in sorted(changes, key=lambda each: each.key):
        folded.add(change)
    return folded


def later_stays(_field: str) -> bool:
    """The changes are merged in their order: "theirs" is the later."""
    return True


def changed_fields(change: Made) -> list[str]:
    if change.after is None:
        return []
    before = fields_of(change.before) if change.before else {}
    after = fields_of(change.after)
    return [
        name for name in {**before, **after} if not same(before.get(name, ABSENT), after.get(name, ABSENT))
    ]


def newly_lost(folded: Fold, arrived: Collection[tuple[str, int]]) -> dict[str, Lost]:
    """The values lost by changes that have just arrived, still different from what stays."""
    if folded.state is None:
        return {}
    now = fields_of(folded.state)
    return {
        name: lost
        for name, lost in folded.lost.items()
        if (lost.kept.id in arrived or lost.lost.id in arrived)
        and (name == DELETED or not same(now.get(name, ABSENT), lost.value))
    }
