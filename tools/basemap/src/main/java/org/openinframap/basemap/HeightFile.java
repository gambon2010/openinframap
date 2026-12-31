package org.openinframap.basemap;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.IntBuffer;
import java.nio.ShortBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.function.IntConsumer;
import org.locationtech.jts.geom.Envelope;

/**
 * Fork (openinframap): one département's buildings with their heights (IGN's BD TOPO), read where
 * the file lies (mapped: no memory of ours). Written, and its format described, by
 * web-backend/src/fork/background_build/building_heights.py.
 */
final class HeightFile {

  private static final int MAGIC = 0x484D494F;
  private static final int VERSION = 1;
  private static final int HEADER_FIELDS = 9;
  private static final int CELL = 2_000;
  private static final double MICRO = 1_000_000.0;

  private final int west;
  private final int south;
  private final int columns;
  private final int rows;
  private final IntBuffer cellStarts;
  private final IntBuffer entries;
  private final IntBuffer firstVertex;
  private final IntBuffer baseLon;
  private final IntBuffer baseLat;
  private final ShortBuffer heights;
  private final ShortBuffer vertices;

  HeightFile(Path file) throws IOException {
    ByteBuffer all;
    try (FileChannel channel = FileChannel.open(file, StandardOpenOption.READ)) {
      all = channel.map(FileChannel.MapMode.READ_ONLY, 0, channel.size()).order(ByteOrder.LITTLE_ENDIAN);
    }
    IntBuffer header = ints(all, HEADER_FIELDS);
    if (header.get(0) != MAGIC || header.get(1) != VERSION) {
      throw new IOException(file + ": not a heights file of version " + VERSION);
    }
    int buildings = header.get(2);
    west = header.get(5);
    south = header.get(6);
    columns = header.get(7);
    rows = header.get(8);
    cellStarts = ints(all, columns * rows + 1);
    entries = ints(all, header.get(4));
    firstVertex = ints(all, buildings + 1);
    baseLon = ints(all, buildings);
    baseLat = ints(all, buildings);
    heights = shorts(all, buildings);
    vertices = shorts(all, 2 * header.get(3));
  }

  /** The next `count` 32-bit numbers. */
  private static IntBuffer ints(ByteBuffer all, int count) {
    IntBuffer found = all.slice(all.position(), count * Integer.BYTES).order(ByteOrder.LITTLE_ENDIAN).asIntBuffer();
    all.position(all.position() + count * Integer.BYTES);
    return found;
  }

  private static ShortBuffer shorts(ByteBuffer all, int count) {
    ShortBuffer found = all.slice(all.position(), count * Short.BYTES).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
    all.position(all.position() + count * Short.BYTES);
    return found;
  }

  /** The buildings of each cell a box (degrees) touches: one over two cells comes twice. */
  void eachNear(Envelope box, IntConsumer building) {
    int firstColumn = Math.max(0, cell(box.getMinX()) - west);
    int lastColumn = Math.min(columns - 1, cell(box.getMaxX()) - west);
    int firstRow = Math.max(0, cell(box.getMinY()) - south);
    int lastRow = Math.min(rows - 1, cell(box.getMaxY()) - south);
    for (int row = firstRow; row <= lastRow; row++) {
      for (int column = firstColumn; column <= lastColumn; column++) {
        int cell = row * columns + column;
        for (int i = cellStarts.get(cell); i < cellStarts.get(cell + 1); i++) {
          building.accept(entries.get(i));
        }
      }
    }
  }

  private static int cell(double degrees) {
    return Math.floorDiv((int) Math.floor(degrees * MICRO), CELL);
  }

  double metres(int building) {
    return heights.get(building) / 10.0;
  }

  /** Whether a building's outline holds a point (degrees): a ray's crossings counted. */
  boolean holds(int building, double lon, double lat) {
    double x = lon * MICRO - baseLon.get(building);
    double y = lat * MICRO - baseLat.get(building);
    int first = firstVertex.get(building);
    int end = firstVertex.get(building + 1);
    boolean inside = false;
    for (int i = first, before = end - 1; i < end; before = i++) {
      double yi = vertices.get(2 * i + 1);
      double yb = vertices.get(2 * before + 1);
      if ((yi > y) != (yb > y)) {
        double xi = vertices.get(2 * i);
        double xb = vertices.get(2 * before);
        if (x < (xb - xi) * (y - yi) / (yb - yi) + xi) {
          inside = !inside;
        }
      }
    }
    return inside;
  }
}
