package org.openinframap.basemap;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.GeometryFactory;

class SliversTest {

  private static final GeometryFactory FACTORY = new GeometryFactory();

  /** A rectangle `widthM` by `lengthM` metres near Strasbourg (48.58°N). */
  private static Geometry rectangle(double widthM, double lengthM) {
    double lat = 48.58;
    double across = Serpentine.METRES_PER_DEGREE * Math.cos(Math.toRadians(lat));
    double dx = lengthM / across;
    double dy = widthM / Serpentine.METRES_PER_DEGREE;
    return FACTORY.createPolygon(new Coordinate[] {
      new Coordinate(7.75, lat), new Coordinate(7.75 + dx, lat), new Coordinate(7.75 + dx, lat + dy),
      new Coordinate(7.75, lat + dy), new Coordinate(7.75, lat)
    });
  }

  @Test
  void aStaircaseStepIsASliver() {
    assertTrue(Slivers.isSliver(rectangle(0.4, 6)));
  }

  @Test
  void aShedIsNotOnlyATinyOneIs() {
    assertFalse(Slivers.isSliver(rectangle(3, 4)));
    assertTrue(Slivers.isSliver(rectangle(1.2, 1.2)));
  }
}
