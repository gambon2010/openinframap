"""search/radio.py: radio sites by their ANFR numbers."""

from src.fork.search.radio import number_column


def test_a_radio_site_s_number_a_support_s_or_a_station_s():
    assert number_column("1502603") == "r.support"
    assert number_column("0670031153") == "r.stations"
    assert number_column("RESEAU PRIVE") is None
