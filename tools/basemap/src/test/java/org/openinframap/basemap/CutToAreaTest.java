package org.openinframap.basemap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Envelope;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.GeometryFactory;

class CutToAreaTest {

  private static Geometry square(double west, double north, double size) {
    return new GeometryFactory().toGeometry(new Envelope(west, west + size, north, north + size));
  }

  @BeforeEach
  void anArea() {
    CutToArea.to(square(0.5, 0.25, 0.25));
  }

  @Test
  void insideItsKeptAsItIs() {
    Geometry sea = square(0.6, 0.3, 0.1);
    assertSame(sea, CutToArea.cut(sea));
  }

  @Test
  void acrossTheEdgeOnlyThePartInside() {
    Geometry inside = CutToArea.cut(square(0.375, 0.125, 0.25));
    assertTrue(square(0.5, 0.25, 0.125).equalsTopo(inside));
  }

  @Test
  void outsideOrOnlyTouchingNothing() {
    assertTrue(CutToArea.cut(square(0.1, 0.1, 0.1)).isEmpty());
    assertEquals(0, CutToArea.cut(square(0.25, 0.25, 0.25)).getNumPoints());
  }
}
