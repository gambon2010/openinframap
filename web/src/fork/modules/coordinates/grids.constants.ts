/** Lambert-93 (EPSG:2154), as the EPSG registry defines it (proj4's form). */
export const LAMBERT_93 =
  '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'

/** Lambert-93's coordinates over metropolitan France and Corsica (EPSG:2154's area,
 * in metres, a little wider): others aren't read as Lambert-93. */
export const LAMBERT_93_X = [50_000, 1_300_000] as const
export const LAMBERT_93_Y = [6_000_000, 7_150_000] as const

/** UTM's easting and northing (metres) within a zone. */
export const UTM_EASTING = [100_000, 900_000] as const
export const UTM_NORTHING = [0, 10_000_000] as const
