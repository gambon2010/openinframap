package org.openinframap.basemap;

import static com.onthegomap.planetiler.geo.GeoUtils.latLonToWorldCoords;

import com.onthegomap.planetiler.geo.GeoUtils;
import com.onthegomap.planetiler.geo.GeometryException;
import com.onthegomap.planetiler.reader.SourceFeature;
import com.onthegomap.planetiler.reader.geojson.GeoJson;
import java.nio.file.Path;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.prep.PreparedGeometry;
import org.locationtech.jts.geom.prep.PreparedGeometryFactory;
import org.locationtech.jts.geom.util.PolygonExtracter;
import org.locationtech.jts.operation.overlayng.OverlayNG;
import org.locationtech.jts.operation.overlayng.OverlayNGRobust;

/**
 * Fork (openinframap): the sea and the land cut to the map's area as they're read. Protomaps cuts
 * each finished tile to the area (Clip.java), but Planetiler reuses a finished tile for the next
 * ones made of the same features, without cutting them (TileArchiveWriter, hasSameContents): past
 * a tile of open sea the area's edge goes through, whole stretches of sea had that tile's cut.
 * Cut beforehand, the edge's tiles aren't made of the same as the open sea's.
 */
public final class CutToArea {

  private static final double TILE_PIXELS = 256;

  private static PreparedGeometry area; // none: the whole world is kept

  private CutToArea() {}

  /** The area, from the GeoJSON file Clip.java reads, enlarged as it does. */
  public static void to(Path geoJson, double bufferPixels) {
    Geometry outline = latLonToWorldCoords(GeoJson.from(geoJson).iterator().next().geometry());
    var box = outline.getEnvelopeInternal();
    to(outline.buffer(Math.max(box.getWidth(), box.getHeight()) * bufferPixels / TILE_PIXELS));
  }

  static void to(Geometry inWorldCoords) {
    area = PreparedGeometryFactory.prepare(inWorldCoords);
  }

  /** A feature's polygon in the area (world coordinates), empty if it's outside. */
  public static Geometry cut(SourceFeature feature) {
    try {
      return cut(feature.polygon());
    } catch (GeometryException e) {
      // A shape too broken to draw: left out and counted in the log, as Planetiler does.
      e.log("Error cutting " + feature + " to the area");
      return GeoUtils.EMPTY_POLYGON;
    }
  }

  static Geometry cut(Geometry polygon) {
    if (area == null || area.contains(polygon)) {
      return polygon;
    }
    if (!area.intersects(polygon)) {
      return polygon.getFactory().createPolygon();
    }
    var inside = OverlayNGRobust.overlay(polygon, area.getGeometry(), OverlayNG.INTERSECTION);
    // Where they only touch, a line or a point is left: polygons only.
    return polygon.getFactory().buildGeometry(PolygonExtracter.getPolygons(inside));
  }
}
