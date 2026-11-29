package org.openinframap.basemap;

import org.locationtech.jts.algorithm.MinimumAreaRectangle;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Geometry;
import org.locationtech.jts.geom.util.AffineTransformation;

/**
 * Fork (openinframap): slivers, shapes no one could stand in (a staircase's steps drawn one by
 * one beside a cathedral): narrower than MIN_WIDTH_M (the short side of their smallest
 * enclosing rectangle) or smaller than MIN_AREA_M2. Not numbered; the map leaves them out of
 * its flat buildings. The rule the backend used (building_numbers/buildings.py). Pure.
 */
public final class Slivers {

  static final double MIN_WIDTH_M = 1.5;
  static final double MIN_AREA_M2 = 2.0;

  private Slivers() {}

  /** Whether a building's outline (longitude, latitude) is a sliver. */
  public static boolean isSliver(Geometry outline) {
    Geometry metres = inMetres(outline);
    if (metres.getArea() < MIN_AREA_M2) {
      return true;
    }
    Geometry rectangle = MinimumAreaRectangle.getMinimumRectangle(metres);
    Coordinate[] corners = rectangle.getCoordinates();
    if (corners.length < 4) {
      return true;
    }
    double width = Math.min(corners[0].distance(corners[1]), corners[1].distance(corners[2]));
    return width < MIN_WIDTH_M;
  }

  /** An outline in degrees, in metres around its own latitude (small: flat enough). */
  static Geometry inMetres(Geometry outline) {
    double lat = outline.getCentroid().getY();
    double across = Serpentine.METRES_PER_DEGREE * Math.cos(Math.toRadians(lat));
    return AffineTransformation.scaleInstance(across, Serpentine.METRES_PER_DEGREE).transform(outline);
  }
}
