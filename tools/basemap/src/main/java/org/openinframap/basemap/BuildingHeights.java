package org.openinframap.basemap;

import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.geo.GeoUtils;
import com.onthegomap.planetiler.geo.GeometryException;
import com.onthegomap.planetiler.reader.SourceFeature;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.locationtech.jts.algorithm.locate.SimplePointInAreaLocator;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Envelope;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.Location;

/**
 * Fork (openinframap): the height of buildings OpenStreetMap has none for, from IGN's
 * (HeightFile; France), in the `height` the background map's buildings already have, marked
 * `height_source` "ign". Which of IGN's buildings one is: points spread over its outline, the
 * building holding most of them, if IGN's hold at least half (its own height tag comes first; one
 * worked out from its number of floors doesn't). At zoom 15 only: below, Protomaps merges
 * neighbouring buildings of one height into blocks, which different heights would stop. On only
 * when given the files' folder (-Doim.building.heights=FOLDER). Called from Protomaps'
 * Buildings.java (basemap.patch).
 */
public final class BuildingHeights {

  static final String FOLDER_PROPERTY = "oim.building.heights";
  static final String FILES = "*.heights";
  private static final int ZOOM = 15;
  /** Points tried across an outline's box: more until enough fall inside (a long, slanted one). */
  private static final int[] ACROSS = {6, 12, 24};
  private static final int ENOUGH_POINTS = 6;

  private static final BuildingHeights GIVEN = given();

  private final List<HeightFile> files;

  BuildingHeights(List<HeightFile> files) {
    this.files = files;
  }

  private static BuildingHeights given() {
    String folder = System.getProperty(FOLDER_PROPERTY, "");
    var files = new ArrayList<HeightFile>();
    if (!folder.isEmpty()) {
      try (var found = Files.newDirectoryStream(Path.of(folder), FILES)) {
        for (Path file : found) {
          files.add(new HeightFile(file));
        }
      } catch (IOException e) {
        throw new UncheckedIOException(e);
      }
    }
    return new BuildingHeights(files);
  }

  /** Gives a building IGN's height, unless OpenStreetMap says one (the parts of one: theirs only). */
  public static void addTo(FeatureCollector.Feature feature, SourceFeature sf) {
    if (GIVEN.files.isEmpty() || sf.hasTag("height") || !BuildingNumbers.isNumberedBuilding(sf)) {
      return;
    }
    try {
      Double metres = GIVEN.heightOf(GeoUtils.worldToLatLonCoords(sf.polygon()));
      if (metres != null) {
        feature.setAttrWithMinzoom("height", metres, ZOOM).setAttrWithMinzoom("height_source", "ign", ZOOM);
      }
    } catch (GeometryException e) {
      // A broken outline: Protomaps' profile leaves it out of the map too.
    }
  }

  /** The height of the building of IGN's an outline (degrees) is, null if it's none of them. */
  Double heightOf(Geometry outline) {
    List<Coordinate> points = pointsInside(outline);
    var held = new HashMap<Found, Integer>();
    int total = 0;
    for (Coordinate point : points) {
      Found tallest = tallestAt(point);
      if (tallest != null) {
        held.merge(tallest, 1, Integer::sum);
        total++;
      }
    }
    if (total * 2 < points.size() || total == 0) {
      return null;
    }
    return held.entrySet().stream().max(Map.Entry.comparingByValue()).orElseThrow().getKey().metres();
  }

  /** The tallest of IGN's buildings holding a point, null if none does. */
  private Found tallestAt(Coordinate point) {
    var box = new Envelope(point);
    Found[] tallest = {null};
    for (HeightFile file : files) {
      file.eachNear(box, building -> {
        double metres = file.metres(building);
        if ((tallest[0] == null || metres > tallest[0].metres()) && file.holds(building, point.x, point.y)) {
          tallest[0] = new Found(file, building, metres);
        }
      });
    }
    return tallest[0];
  }

  /** Points spread evenly inside an outline: ENOUGH_POINTS at least, or one if it's too thin. */
  static List<Coordinate> pointsInside(Geometry outline) {
    var locator = new SimplePointInAreaLocator(outline);
    Envelope box = outline.getEnvelopeInternal();
    var inside = new ArrayList<Coordinate>();
    for (int across : ACROSS) {
      inside.clear();
      for (int i = 0; i < across * across; i++) {
        double x = box.getMinX() + box.getWidth() * (i % across + 0.5) / across;
        double y = box.getMinY() + box.getHeight() * (i / across + 0.5) / across;
        var point = new Coordinate(x, y);
        if (locator.locate(point) == Location.INTERIOR) {
          inside.add(point);
        }
      }
      if (inside.size() >= ENOUGH_POINTS) {
        return inside;
      }
    }
    return inside.isEmpty() ? List.of(outline.getInteriorPoint().getCoordinate()) : inside;
  }

  private record Found(HeightFile file, int building, double metres) {}
}
