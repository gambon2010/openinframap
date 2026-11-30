"""scripts/extradata/checked.py: the extra data's check against OpenStreetMap skipped
when nothing it depends on changed (France: 77 minutes)."""

from extradata import checked, cli


class Cursor:
    """A cursor answering each query, in order, with the next of `answers`."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.queries: list[str] = []

    def execute(self, sql, values=None):
        self.queries.append(sql)

    def fetchone(self):
        return self.answers.pop(0)


def test_checked_against_the_datas_date_and_the_rules():
    stamp = checked.checked_stamp(Cursor((True,), ("2026-10-14T20:21:12Z",)))
    assert stamp == f"2026-10-14T20:21:12Z {checked.rules_fingerprint()}"


def test_no_build_info_no_stamp_checked_again_next_time():
    assert checked.checked_stamp(Cursor((False,))) is None
    assert checked.checked_stamp(Cursor((True,), ("unknown",))) is None


def test_other_rules_another_stamp(tmp_path, monkeypatch):
    rules = tmp_path / "extra.sql"
    rules.write_text("-- one rule")
    monkeypatch.setattr(checked, "RULES", rules)
    before = checked.rules_fingerprint()
    rules.write_text("-- another rule")
    assert checked.rules_fingerprint() != before


def test_dedupe_skipped_when_every_source_was_checked_against_it(capsys):
    # The build info's date, then: no source checked against anything else.
    cur = Cursor((True,), ("2026-10-14T20:21:12Z",), (0,))
    cli.command_dedupe(None, cur, again=False)
    assert "Already checked" in capsys.readouterr().out
    # Nothing read from the sources: no check ran.
    assert not any("FROM extra.source ORDER BY" in q for q in cur.queries)
