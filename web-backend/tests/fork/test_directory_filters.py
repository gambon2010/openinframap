"""directory/filters.py and query.py: the address's parameters read into a search's
filters, and those into SQL."""

import datetime

import pytest

from src.fork.directory.filters import Filters, Near, Period, WrongFilter, read_filters, search_key
from src.fork.directory.query import box_around, companies_query


def test_every_filter_is_read():
    filters = read_filters(
        {
            "name": "Boulangerie  Paul",
            "activity": "56.10A,I",
            "area": "departement:67,commune:67300",
            "near": "7.5~48.5~10",
            "inside": "7~48~8~48~8~49",
            "state": "all",
            "opened": "2010..2015-06",
            "closed": "..2020",
            "employees": "11..",
            "form": "57,1000",
            "category": "GE,ETI",
            "head_offices": "1",
            "exact_places": "1",
        }
    )
    assert filters == Filters(
        name="boulangerie paul",
        activity=("56.10A", "I"),
        area=("commune:67300", "departement:67"),
        near=Near(7.5, 48.5, 10),
        inside=((7, 48), (8, 48), (8, 49)),
        state="all",
        opened=Period("2010", "2015-06"),
        closed=Period("", "2020"),
        employees=("11", ""),
        form=("1000", "57"),
        category=("ETI", "GE"),
        head_offices=True,
        exact_places=True,
    )


@pytest.mark.parametrize(
    "wrong",
    [
        {"nme": "paul"},
        {"name": "pa"},
        {"activity": "56.10A,'; DROP"},
        {"area": "67"},
        {"near": "7.5~48.5"},
        {"near": "7.5~48.5~9999"},
        {"near": "7.5~95~1"},
        {"inside": "7~48~8~48"},
        {"state": "maybe"},
        {"opened": "2010"},
        {"opened": ".."},
        {"opened": "2010-13.."},
        {"form": "SARL"},
        {"head_offices": "yes"},
    ],
)
def test_what_isn_t_a_filter_is_refused(wrong):
    with pytest.raises(WrongFilter):
        read_filters(wrong)


def test_an_empty_parameter_isn_t_used():
    assert read_filters({"name": "", "area": ""}) == Filters()


def test_only_a_filter_that_leaves_companies_out_makes_a_search():
    assert not read_filters({"state": "all", "head_offices": "1"}).narrowed
    assert read_filters({"activity": "56"}).narrowed


def test_the_same_search_has_the_same_key_whatever_the_order():
    one = read_filters({"activity": "56,I", "area": "departement:67"})
    other = read_filters({"area": "departement:67", "activity": "I,56"})
    assert search_key(one) == search_key(other)
    assert search_key(one) != search_key(read_filters({"activity": "56"}))


def test_a_period_takes_its_first_and_last_year_or_month_whole():
    day = datetime.date
    assert (Period("2010", "2015").first_day, Period("2010", "2015").day_after) == (
        day(2010, 1, 1),
        day(2016, 1, 1),
    )
    assert Period("", "2015-06").day_after == day(2015, 7, 1)
    assert Period("", "2015-12").day_after == day(2016, 1, 1)


def test_the_values_are_bound_never_written_in_the_sql():
    filters = read_filters({"name": "paul", "area": "commune:67300,postcode:67120", "form": "57"})
    sql, values = companies_query(filters)
    assert values == ["paul:*", ["67300%"], ["67120"], ["57%"]]
    for number in range(1, 5):
        assert f"${number}" in sql
    assert "67300" not in sql and "{}" not in sql


def test_paris_is_its_arrondissements():
    _, values = companies_query(read_filters({"area": "commune:75056"}))
    assert values[0] == ["751%"]


def test_near_and_inside_look_in_the_box_both_share():
    filters = read_filters({"near": "7~48~111.32", "inside": "7~47.5~9~47.5~9~48.5"})
    west, south, east, north = box_around(filters)
    assert (west, south, north) == (7, 47.5, 48.5)
    assert east == pytest.approx(7 + 1.4945, abs=0.001)
