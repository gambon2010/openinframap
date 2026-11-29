package org.openinframap.basemap;

import java.util.Arrays;

/**
 * Fork (openinframap): the buildings kept while Planetiler reads OpenStreetMap (BuildingNumbers):
 * each one's id, point, area, whether it's a sliver; in growing arrays (France: about 50
 * million, a few hundred megabytes, not as many objects), added to from Planetiler's threads.
 */
final class Kept {

  private long[] ids = new long[1 << 16];
  private double[] lons = new double[1 << 16];
  private double[] lats = new double[1 << 16];
  private int[] areas = new int[1 << 16];
  private boolean[] slivers = new boolean[1 << 16];
  private int size = 0;

  synchronized void add(long id, double lon, double lat, int area, boolean sliver) {
    if (size == ids.length) {
      int grown = ids.length * 2;
      ids = Arrays.copyOf(ids, grown);
      lons = Arrays.copyOf(lons, grown);
      lats = Arrays.copyOf(lats, grown);
      areas = Arrays.copyOf(areas, grown);
      slivers = Arrays.copyOf(slivers, grown);
    }
    ids[size] = id;
    lons[size] = lon;
    lats[size] = lat;
    areas[size] = area;
    slivers[size] = sliver;
    size++;
  }

  /**
   * The buildings of each area (by index), in the order they came: plain int arrays, grouped
   * by counting (France: about 50 million, so no boxed Integer each).
   */
  int[][] byArea(int count) {
    int[] sizes = new int[count];
    for (int i = 0; i < size; i++) {
      sizes[areas[i]]++;
    }
    int[][] found = new int[count][];
    for (int area = 0; area < count; area++) {
      found[area] = new int[sizes[area]];
    }
    int[] filled = new int[count];
    for (int i = 0; i < size; i++) {
      int area = areas[i];
      found[area][filled[area]++] = i;
    }
    return found;
  }

  long id(int i) {
    return ids[i];
  }

  double lon(int i) {
    return lons[i];
  }

  double lat(int i) {
    return lats[i];
  }

  int area(int i) {
    return areas[i];
  }

  boolean sliver(int i) {
    return slivers[i];
  }
}
