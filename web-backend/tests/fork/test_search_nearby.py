"""search/nearby.py: a kind near a place, and the search's bounds ("in view")."""

from src.fork.search import inside, nearby
from src.fork.search.nearby import NearbyQuery, parse


def test_a_kind_near_a_place_in_french_and_english():
    assert parse("pharmacie près de Molsheim") == NearbyQuery("pharmacie", "Molsheim", None)
    assert parse("hospital near Colmar") == NearbyQuery("hospital", "Colmar", None)
    assert parse("gendarmerie à Sélestat") == NearbyQuery("gendarmerie", "Sélestat", None)
    assert parse("Hôpital autour de Strasbourg") == NearbyQuery("hopital", "Strasbourg", None)


def test_a_distance_typed_overrides_the_setting():
    assert parse("pharmacie à 5 km de Molsheim") == NearbyQuery("pharmacie", "Molsheim", 5.0)
    assert parse("hospital within 2,5 km of Colmar") == NearbyQuery("hospital", "Colmar", 2.5)
    # Further than "near" means anything: the farthest.
    assert parse("hospital within 900 km of Colmar").km == nearby.MAX_KM  # type: ignore[union-attr]


def test_a_name_alone_is_not_one():
    assert parse("rue de la gare") is None
    assert parse("molsheim") is None


def test_the_box_around_a_place_is_wider_in_longitude_further_north():
    assert nearby.degrees_around(111, 0) == 1.0
    assert nearby.degrees_around(111, 60) > 1.9


def test_in_view_keeps_what_is_inside_the_bounds():
    row = {"geometry": {"type": "Point", "coordinates": [7.49, 48.54]}}
    assert inside(row, (7.4, 48.5, 7.6, 48.6))
    assert not inside(row, (7.5, 48.5, 7.6, 48.6))


def test_a_radio_site_s_number_a_support_s_or_a_station_s():
    from src.fork.search.radio import number_column

    assert number_column("1502603") == "r.support"
    assert number_column("0670031153") == "r.stations"
    assert number_column("RESEAU PRIVE") is None
