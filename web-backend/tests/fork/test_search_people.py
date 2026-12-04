"""search/people.py: the order of the people found together."""

from src.fork.search.people import people_order


def officer(match_rank: int, closed: str | None = None) -> dict:
    company = {"head_office": {"company": {"closed": closed}}}
    return {"kind": "officer", "match_rank": match_rank, "officer": {"companies": [company]}}


def elected(match_rank: int) -> dict:
    return {"kind": "elected", "match_rank": match_rank}


def test_the_best_match_first():
    exact, loose = officer(0, closed="1995-06-30"), elected(3)
    assert sorted([loose, exact], key=people_order) == [exact, loose]


def test_equally_good_matches_officials_then_open_companies_then_closed():
    expected = [elected(0), officer(0), officer(0, closed="1995-06-30")]
    assert sorted(reversed(expected), key=people_order) == expected
