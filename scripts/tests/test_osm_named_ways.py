"""scripts/osm_named_ways.py: which named objects the search finds as streets,
waterways, lakes, bridges, peaks and passes."""

from osm_named_ways import named_way_kind, named_way_row


def kind(tags: dict, geometry_type: str = "LineString") -> str | None:
    return named_way_kind(tags, geometry_type)


def test_a_named_road_or_path_is_a_street_an_unnamed_one_nothing():
    assert kind({"highway": "residential", "name": "Rue de la Gare"}) == "street"
    assert kind({"highway": "path", "name": "Sentier des Douaniers"}) == "street"
    assert kind({"highway": "residential"}) is None


def test_a_square_mapped_as_an_area_is_a_street():
    assert (
        kind({"highway": "pedestrian", "name": "Place Kléber"}, "Polygon") == "street"
    )


def test_a_platform_or_works_are_not_streets():
    assert kind({"highway": "platform", "name": "Quai 1"}) is None
    assert kind({"highway": "construction", "name": "Rue Neuve"}) is None


def test_a_railway_only_on_a_bridge_or_in_a_tunnel():
    assert kind({"railway": "rail", "name": "LGV Est"}) is None
    viaduct = {"railway": "rail", "name": "Viaduc de Garabit", "bridge": "viaduct"}
    assert kind(viaduct) == "railway"
    # bridge=no says it isn't on one.
    assert kind({"railway": "rail", "name": "LGV Est", "bridge": "no"}) is None


def test_waters_by_their_shape():
    assert kind({"waterway": "river", "name": "Rhin"}) == "waterway"
    assert kind({"waterway": "weir", "name": "Barrage"}) is None
    assert kind({"natural": "water", "name": "Lac de Gérardmer"}, "Polygon") == "water"
    # A lake's name on a point: the area is what's searched.
    assert kind({"natural": "water", "name": "Lac"}, "Point") is None


def test_peaks_and_passes_are_points():
    assert kind({"natural": "peak", "name": "Mont Blanc"}, "Point") == "peak"
    assert kind({"natural": "saddle", "name": "Col de la Schlucht"}, "Point") == "pass"
    assert (
        kind({"highway": "crossing", "mountain_pass": "yes", "name": "Col"}, "Point")
        == "pass"
    )


def test_a_bridge_s_outline():
    assert (
        kind({"man_made": "bridge", "name": "Pont de Normandie"}, "Polygon") == "bridge"
    )


def test_a_row_says_what_a_line_is_on_and_its_own_name():
    tags = {
        "highway": "primary",
        "name": "Route du Havre",
        "bridge": "yes",
        "bridge:name": "Pont de Normandie",
    }
    row = named_way_row("w9", tags, "street", "{}")
    assert row[:7] == [
        "w9",
        "Route du Havre",
        "street",
        "primary",
        "bridge",
        "Pont de Normandie",
        "",
    ]


def test_a_peak_keeps_its_altitude():
    row = named_way_row(
        "n1", {"natural": "peak", "name": "Mont Blanc", "ele": "4806"}, "peak", "{}"
    )
    assert row[3] == "peak" and row[6] == "4806"


def test_natural_features_of_their_kind_s_shape():
    assert kind({"natural": "wood", "name": "Forêt de Haguenau"}, "Polygon") == "nature"
    assert (
        kind({"landuse": "forest", "name": "Forêt de Haguenau"}, "MultiPolygon")
        == "nature"
    )
    assert kind({"natural": "cliff", "name": "Falaise d'Étretat"}) == "nature"
    assert (
        kind({"natural": "spring", "name": "Source de la Seine"}, "Point") == "nature"
    )
    # A wood's name on a point: the area is what's searched; a nameless one nothing.
    assert kind({"natural": "wood", "name": "Bois"}, "Point") is None
    assert kind({"natural": "wood"}, "Polygon") is None


def test_a_forest_is_a_wood_to_the_search():
    forest = {"landuse": "forest", "name": "Forêt de Haguenau"}
    assert named_way_row("w1", forest, "nature", "{}")[3] == "wood"
    assert (
        named_way_row("n1", {"natural": "spring", "name": "Source"}, "nature", "{}")[3]
        == "spring"
    )
