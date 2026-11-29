package org.openinframap.basemap;

import com.onthegomap.planetiler.reader.geojson.GeoJson;
import com.onthegomap.planetiler.reader.geojson.GeoJsonFeature;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.prep.PreparedGeometry;
import org.locationtech.jts.geom.prep.PreparedGeometryFactory;
import org.locationtech.jts.index.strtree.STRtree;

/**
 * Fork (openinframap): the areas buildings are numbered in: a commune's neighbourhoods, or the
 * commune itself when it has none (France's, exported from the extra data by
 * scripts/offline_maps/basemap.py: a GeoJSON file, each feature's "prefix" its label's start,
 * "STR-NEU"). Which one a point is in.
 */
public final class NumberingAreas {

  private final List<String> prefixes = new ArrayList<>();
  private final STRtree index = new STRtree();

  public NumberingAreas(Path file) {
    for (GeoJsonFeature feature : GeoJson.from(file)) {
      int area = prefixes.size();
      prefixes.add(String.valueOf(feature.tags().get("prefix")));
      PreparedGeometry outline = PreparedGeometryFactory.prepare(feature.geometry());
      index.insert(feature.geometry().getEnvelopeInternal(), new Indexed(area, outline));
    }
    index.build();
  }

  /** The area a point (longitude, latitude) is in, -1 if none. */
  public int areaOf(Point point) {
    for (Object found : index.query(point.getEnvelopeInternal())) {
      Indexed candidate = (Indexed) found;
      if (candidate.outline().contains(point)) {
        return candidate.area();
      }
    }
    return -1;
  }

  /** An area's prefix ("STR-NEU"). */
  public String prefix(int area) {
    return prefixes.get(area);
  }

  public int count() {
    return prefixes.size();
  }

  private record Indexed(int area, PreparedGeometry outline) {}
}
