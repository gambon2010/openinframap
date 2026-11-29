package org.openinframap.basemap;

import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.ForwardingProfile;
import com.onthegomap.planetiler.geo.GeoUtils;
import com.onthegomap.planetiler.geo.GeometryException;
import com.onthegomap.planetiler.reader.SimpleFeature;
import com.onthegomap.planetiler.reader.SourceFeature;
import com.protomaps.basemap.feature.FeatureId;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.function.Consumer;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;

/**
 * Fork (openinframap): every building's number, made with the background map ("STR-NEU-12":
 * the 12th building of Neudorf, Strasbourg), in a `building_numbers` layer at zoom 15: a point
 * inside each building with its prefix and number, its id the building's (the buildings
 * layer's); slivers marked (`sliver`, no number). While Planetiler reads OpenStreetMap, each
 * numbered building's point and area are kept; once it's all read (finish), each area is
 * numbered in Serpentine's order. Buildings as Protomaps' profile makes them (Buildings.java):
 * kind "building", not a building part. On only when given the areas
 * (-Doim.numbering.areas=FILE): a region without them has no numbers.
 */
public final class BuildingNumbers implements ForwardingProfile.FinishHandler {

  public static final String LAYER_NAME = "building_numbers";
  static final String AREAS_PROPERTY = "oim.numbering.areas";
  private static final int ZOOM = 15;
  private static final GeometryFactory POINTS = new GeometryFactory();

  private final NumberingAreas areas;
  private final Kept kept = new Kept();

  BuildingNumbers(NumberingAreas areas) {
    this.areas = areas;
  }

  /** Registers the numbers with a profile, if the areas are given (else nothing). */
  public static void register(ForwardingProfile profile) {
    String file = System.getProperty(AREAS_PROPERTY, "");
    if (file.isEmpty()) {
      return;
    }
    var numbers = new BuildingNumbers(new NumberingAreas(Path.of(file)));
    profile.registerHandler(numbers);
    profile.registerSourceHandler("osm", numbers::processOsm);
  }

  /** Whether Protomaps' profile makes it a building (kind "building"), as Buildings.java. */
  static boolean isNumberedBuilding(SourceFeature sf) {
    return sf.canBePolygon() && sf.hasTag("building") && !sf.hasTag("building", "no")
      && !sf.hasTag("building:part");
  }

  public void processOsm(SourceFeature sf, FeatureCollector features) {
    if (!isNumberedBuilding(sf)) {
      return;
    }
    try {
      Geometry outline = GeoUtils.worldToLatLonCoords(sf.polygon());
      Point inside = outline.getInteriorPoint();
      int area = areas.areaOf(inside);
      if (area >= 0) {
        kept.add(FeatureId.create(sf), inside.getX(), inside.getY(), area, Slivers.isSliver(outline));
      }
    } catch (GeometryException e) {
      // A broken outline: Protomaps' profile leaves it out of the map too.
    }
  }

  @Override
  public void finish(String source, FeatureCollector.Factory featureCollectors,
    Consumer<FeatureCollector.Feature> emit) {
    if (!"osm".equals(source)) {
      return;
    }
    for (int[] members : kept.byArea(areas.count())) {
      numberArea(members, featureCollectors, emit);
    }
  }

  /** One area's buildings numbered in order from 1, its slivers marked. */
  private void numberArea(int[] members, FeatureCollector.Factory featureCollectors,
    Consumer<FeatureCollector.Feature> emit) {
    for (int member : members) {
      if (kept.sliver(member)) {
        write(member, null, featureCollectors, emit);
      }
    }
    int[] numbered = Arrays.stream(members).filter(member -> !kept.sliver(member)).toArray();
    double[] lons = Arrays.stream(numbered).mapToDouble(kept::lon).toArray();
    double[] lats = Arrays.stream(numbered).mapToDouble(kept::lat).toArray();
    long[] ids = Arrays.stream(numbered).mapToLong(kept::id).toArray();
    int[] order = Serpentine.order(lons, lats, ids);
    for (int rank = 0; rank < order.length; rank++) {
      write(numbered[order[rank]], rank + 1, featureCollectors, emit);
    }
  }

  /** A building's point: its number (null: a sliver). */
  private void write(int member, Integer number, FeatureCollector.Factory featureCollectors,
    Consumer<FeatureCollector.Feature> emit) {
    Point point = POINTS.createPoint(new Coordinate(kept.lon(member), kept.lat(member)));
    FeatureCollector features = featureCollectors.get(SimpleFeature.fromLatLonGeometry(point));
    var feature = features.point(LAYER_NAME)
      .setId(kept.id(member))
      .setZoomRange(ZOOM, ZOOM)
      .setBufferPixels(0);
    if (number == null) {
      feature.setAttr("sliver", true);
    } else {
      feature.setAttr("prefix", areas.prefix(kept.area(member))).setAttr("number", number);
    }
    for (var written : features) {
      emit.accept(written);
    }
  }

}
