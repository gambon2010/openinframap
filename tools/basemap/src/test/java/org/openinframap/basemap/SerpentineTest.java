package org.openinframap.basemap;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;

import org.junit.jupiter.api.Test;

class SerpentineTest {

  // About 100 m of latitude: one band.
  private static final double BAND = 100.0 / Serpentine.METRES_PER_DEGREE;

  @Test
  void westToEastThenBackEastToWest() {
    // Two in the first band (east one first given), two in the next.
    double[] lons = {7.02, 7.01, 7.01, 7.02};
    double[] lats = {48.0, 48.0, 48.0 - 1.5 * BAND, 48.0 - 1.5 * BAND};
    assertArrayEquals(new int[] {1, 0, 3, 2}, Serpentine.order(lons, lats, new long[] {1, 2, 3, 4}));
  }

  @Test
  void tiesByTheirIds() {
    double[] lons = {7.0, 7.0};
    double[] lats = {48.0, 48.0};
    assertArrayEquals(new int[] {1, 0}, Serpentine.order(lons, lats, new long[] {9, 3}));
  }

  @Test
  void nothingToNumber() {
    assertArrayEquals(new int[0], Serpentine.order(new double[0], new double[0], new long[0]));
  }
}
