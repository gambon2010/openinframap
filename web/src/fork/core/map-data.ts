// Fork: map data the tiles don't give (backend: web-backend/src/fork/map_data.py).
// A relative URL: the dev server proxies /userdata to the backend (vite.config.ts).

/**
 * The whole geometry of a map feature, by its tile layer and id: tiles have big
 * areas and long lines cut at their edges, and simplified at low zoom. `piece`: the
 * part of it on screen, whose first point tells the backend where it is (Agence
 * ORE's lines are joined from their tiles around it). Null if the backend doesn't
 * have it (or can't be reached).
 */
export async function sourceGeometry(
  layer: string,
  id: number,
  piece: GeoJSON.Geometry
): Promise<GeoJSON.Geometry | null> {
  const query = new URLSearchParams({ layer, id: String(id) })
  const at = firstPosition(piece)
  if (at) {
    query.set('lon', String(at[0]))
    query.set('lat', String(at[1]))
  }
  try {
    const response = await fetch(`/userdata/source-feature?${query}`)
    if (!response.ok) return null
    return (await response.json()).geometry
  } catch {
    return null
  }
}

/** A geometry's first position, null for an empty one. */
export function firstPosition(g: GeoJSON.Geometry): GeoJSON.Position | null {
  switch (g.type) {
    case 'Point':
      return g.coordinates
    case 'LineString':
    case 'MultiPoint':
      return g.coordinates[0] ?? null
    case 'Polygon':
    case 'MultiLineString':
      return g.coordinates[0]?.[0] ?? null
    case 'MultiPolygon':
      return g.coordinates[0]?.[0]?.[0] ?? null
    case 'GeometryCollection':
      return g.geometries.length ? firstPosition(g.geometries[0]) : null
  }
}
