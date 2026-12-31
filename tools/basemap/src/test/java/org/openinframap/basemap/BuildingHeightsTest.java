package org.openinframap.basemap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Envelope;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.GeometryFactory;

/** On two.heights, which building_heights.py writes (its test checks it's the same). */
class BuildingHeightsTest {

  private static final GeometryFactory SHAPES = new GeometryFactory();

  /** 12.3 m tall from 7.7501 to 7.7504, 30 m from 7.7519 to 7.7522; both 48.5801 to 48.5804. */
  private static BuildingHeights two() throws Exception {
    return new BuildingHeights(
      List.of(new HeightFile(Path.of(BuildingHeightsTest.class.getResource("/two.heights").toURI()))));
  }

  private static Geometry box(double west, double south, double east, double north) {
    return SHAPES.toGeometry(new Envelope(west, east, south, north));
  }

  @Test
  void theSameBuildingDrawnALittleElsewhere() throws Exception {
    assertEquals(12.3, two().heightOf(box(7.75012, 48.58012, 7.75042, 48.58042)));
  }

  @Test
  void oneOverTwoCells() throws Exception {
    assertEquals(30.0, two().heightOf(box(7.7519, 48.5801, 7.7522, 48.5804)));
  }

  @Test
  void noneWhereTheyBarelyOverlap() throws Exception {
    assertNull(two().heightOf(box(7.75035, 48.5801, 7.75065, 48.5804)));
    assertNull(two().heightOf(box(9.0, 45.0, 9.0003, 45.0003)));
  }

  @Test
  void theHeightCoveringTheMostOfABlock() throws Exception {
    // From the first's last third to the second's end: all of the 30 m one.
    assertNull(two().heightOf(box(7.7501, 48.5801, 7.7522, 48.5804)));
    assertEquals(30.0, two().heightOf(box(7.7517, 48.5801, 7.7522, 48.5804)));
  }

  @Test
  void aThinSlantedBuildingGetsPointsToo() {
    Geometry thin = SHAPES.createPolygon(new Coordinate[] {new Coordinate(0, 0), new Coordinate(1, 1),
      new Coordinate(1, 1.02), new Coordinate(0, 0.02), new Coordinate(0, 0)});
    var points = BuildingHeights.pointsInside(thin);
    assertTrue(!points.isEmpty() && points.stream().allMatch(p -> thin.contains(SHAPES.createPoint(p))));
  }
}
