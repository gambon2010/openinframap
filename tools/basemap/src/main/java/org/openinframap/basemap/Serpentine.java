package org.openinframap.basemap;

import java.util.Arrays;
import java.util.Comparator;

/**
 * Fork (openinframap): the order an area's buildings are numbered in, as a gridded reference
 * graphic numbers them (ArcGIS's military tools, ATAK's GRG): from the north, in bands of
 * BAND_METRES across the area, west to east then east to west, so buildings side by side get
 * numbers close together. The rule the backend used (web-backend building_numbers/numbering.py,
 * before it was moved here). Pure.
 */
public final class Serpentine {

  /** A band's height: about a block, so a band reads as a row of buildings. */
  static final double BAND_METRES = 100.0;
  static final double METRES_PER_DEGREE = 111_320.0;

  private Serpentine() {}

  /**
   * The order of points (lon, lat): by band from the north, each band west to east, the next
   * east to west; ties by `ids`. Returns their indexes in that order.
   */
  public static int[] order(double[] lons, double[] lats, long[] ids) {
    int count = lons.length;
    if (count == 0) {
      return new int[0];
    }
    double north = Arrays.stream(lats).max().orElse(0);
    int[] bands = new int[count];
    for (int i = 0; i < count; i++) {
      bands[i] = (int) Math.floor((north - lats[i]) * METRES_PER_DEGREE / BAND_METRES);
    }
    // Odd bands run back east to west.
    Comparator<Integer> byBand = Comparator.comparingInt(i -> bands[i]);
    Comparator<Integer> along = Comparator.comparingDouble(i -> bands[i] % 2 == 0 ? lons[i] : -lons[i]);
    Comparator<Integer> byId = Comparator.comparingLong(i -> ids[i]);
    return java.util.stream.IntStream.range(0, count).boxed()
      .sorted(byBand.thenComparing(along).thenComparing(byId))
      .mapToInt(Integer::intValue)
      .toArray();
  }
}
