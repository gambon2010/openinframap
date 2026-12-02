"""search/ids.py: OpenStreetMap and Wikidata ids, however given."""

from src.fork.search.ids import element, osm_id, wikidata_id


def test_an_osm_id_written_out_short_or_as_a_link():
    assert osm_id("way 4487769") == "w4487769"
    assert osm_id("W4487769") == "w4487769"
    assert osm_id("node/123") == "n123"
    assert osm_id("https://www.openstreetmap.org/relation/6#map=12/48.5/7.7") == "r6"


def test_a_wikidata_id_or_link():
    assert wikidata_id("q42") == "Q42"
    assert wikidata_id("https://www.wikidata.org/wiki/Q1234") == "Q1234"


def test_other_queries_are_not_ids():
    assert osm_id("rue de la gare") is None
    assert osm_id("way") is None
    assert wikidata_id("quai 12") is None


def test_an_id_said_in_words():
    assert element("w4487769") == "way 4487769"
    assert element("r6") == "relation 6"
