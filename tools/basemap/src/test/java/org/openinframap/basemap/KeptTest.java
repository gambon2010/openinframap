package org.openinframap.basemap;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class KeptTest {

  @Test
  void eachAreasBuildingsInTheOrderTheyCame() {
    Kept kept = new Kept();
    kept.add(10, 7.0, 48.0, 1, false);
    kept.add(11, 7.1, 48.1, 0, true);
    kept.add(12, 7.2, 48.2, 1, false);
    int[][] byArea = kept.byArea(3);
    assertArrayEquals(new int[] {1}, byArea[0]);
    assertArrayEquals(new int[] {0, 2}, byArea[1]);
    // An area with none.
    assertArrayEquals(new int[0], byArea[2]);
    assertEquals(12, kept.id(2));
  }

  @Test
  void growsPastItsFirstSize() {
    Kept kept = new Kept();
    int many = (1 << 16) + 5;
    for (int i = 0; i < many; i++) {
      kept.add(i, 0, 0, 0, false);
    }
    assertEquals(many, kept.byArea(1)[0].length);
    assertEquals(many - 1, kept.id(many - 1));
  }
}
