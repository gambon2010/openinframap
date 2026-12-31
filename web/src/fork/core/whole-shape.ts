// Fork: the whole of a street, road, railway, river... the map only has in pieces, by
// its name or number and a place on it (web-backend background/whole.py).
import type { Geometry, Position } from 'geojson'

export interface WholeShape {
  geometry: Geometry
  /** Metres along it (0 for an area). */
  length: number
}

/** What the backend finds one by: "road" and "railway" by number, the rest by name. */
export type WholeKind = 'street' | 'road' | 'railway' | 'bridge' | 'tunnel' | 'waterway' | 'water' | 'nature'

interface Named {
  name?: string
  ref?: string
}

/** The question for one, as the backend takes it. */
export function wholeQuery(kind: WholeKind, { name, ref }: Named, [lon, lat]: Position): string {
  const query = new URLSearchParams({ kind, lon: lon.toFixed(6), lat: lat.toFixed(6) })
  if (name) query.set('name', name)
  if (ref) query.set('ref', ref)
  return query.toString()
}

// The last one asked for: the highlight and the details ask for the same.
let last: { query: string; answer: Promise<WholeShape | null> } | undefined

/** The whole shape a question finds ('': no question); null when there's none, or no
 * backend to ask. */
export function wholeShape(query: string): Promise<WholeShape | null> {
  if (!query) return Promise.resolve(null)
  if (last?.query !== query) last = { query, answer: ask(query) }
  return last.answer
}

async function ask(query: string): Promise<WholeShape | null> {
  try {
    const response = await fetch(`/background/whole?${query}`)
    if (response.status === 404) return null
    if (!response.ok) throw new Error(response.statusText)
    const { geometry, properties } = await response.json()
    return { geometry, length: properties.length_m }
  } catch {
    // Offline from the backend: what's on screen stays lit; asked again the next time.
    last = undefined
    return null
  }
}
