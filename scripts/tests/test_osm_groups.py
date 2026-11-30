"""scripts/osm_groups.py: the relations grouping an object's pieces (type=site,
type=building), made a shape of from their members."""

import json

import osm_groups
from offline_maps import osm_extract

RELATIONS = """<?xml version='1.0' encoding='UTF-8'?>
<osm version="0.6">
  <relation id="2366017">
    <member type="way" ref="11" role=""/>
    <member type="way" ref="12" role=""/>
    <member type="node" ref="5" role="label"/>
    <tag k="type" v="site"/>
    <tag k="name" v="CRS 36"/>
    <tag k="police" v="barracks"/>
  </relation>
  <relation id="9">
    <member type="way" ref="13" role="outer"/>
    <tag k="type" v="multipolygon"/>
  </relation>
</osm>
"""


def square(x: float) -> dict:
    return {
        "type": "Polygon",
        "coordinates": [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 0]]],
    }


def features(*found: tuple[str, int, dict]) -> str:
    return "\n".join(
        json.dumps(
            {
                "type": "Feature",
                "geometry": geometry,
                "properties": {"@type": kind, "@id": i},
            }
        )
        for kind, i, geometry in found
    )


def test_each_group_with_its_tags_and_members_other_relations_not(tmp_path):
    relations = tmp_path / "groups.osm"
    relations.write_text(RELATIONS)
    ((osm_id, tags, members),) = osm_groups.group_relations(relations)
    assert osm_id == "r2366017" and tags["name"] == "CRS 36"
    assert members == ["w11", "w12", "n5"]


def test_a_members_area_kept_over_its_line(tmp_path):
    members = tmp_path / "members.geojsonseq"
    line = {"type": "LineString", "coordinates": [[0, 0], [1, 0], [1, 1], [0, 0]]}
    members.write_text(features(("way", 11, line), ("way", 11, square(0))))
    assert json.loads(osm_groups.member_shapes(members)["w11"])["type"] == "Polygon"


def test_its_members_with_a_shape(tmp_path):
    relations, members = tmp_path / "groups.osm", tmp_path / "members.geojsonseq"
    relations.write_text(RELATIONS)
    # w12 isn't in the cut (outside the region): left out; the node has no shape.
    members.write_text(features(("way", 11, square(0))))
    rows = list(osm_groups.member_rows(relations, members))
    assert [row[:2] for row in rows] == [["r2366017", "w11"]]


def test_cut_from_the_objects_untagged_members_too(tmp_path, monkeypatch):
    ran = []
    monkeypatch.setattr(
        osm_extract.docker,
        "run_service",
        lambda service, args, mount, at: ran.append(args),
    )
    osm_groups.cut_groups(tmp_path / "kept.osm.pbf", tmp_path)
    groups, relations, export = ran
    assert groups[1:4] == ["tags-filter", "/w/kept.osm.pbf", "r/type=site,building"]
    assert relations[1:5] == ["cat", "/w/groups.osm.pbf", "-t", "relation"]
    assert (
        "--keep-untagged" in export and "--geometry-types=linestring,polygon" in export
    )
