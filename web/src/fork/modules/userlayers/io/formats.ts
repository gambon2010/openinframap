// Fork: My layers to and from files (docs/SPECIFICATIONS.md 10.7): GeoJSON, KML
// and GPX. Exported items keep what they are (kind, symbol code, details) in their
// properties (GeoJSON) or ExtendedData (KML), so a file exported here comes back as
// it was; files from elsewhere become markers (points) and drawings (lines,
// areas), with their name, and their other fields in the notes. Pure, except for
// DOMParser (KML, GPX).
import { gpx, kml } from '@tmcw/togeojson'
import { DEFAULT_COLOR, FeatureProps, UserLayer } from '../model/model.ts'
import { KIND_IDS, kindOf } from '../kinds/index.ts'
import { type Period, hasDates } from '../model/period.ts'
import { statusWords } from '../model/status.ts'
import { STATE_COLOURS } from '../model/status.constants.ts'
import { parseHex } from '../../../core/colour.ts'
import { KML_PERIOD, OWN, NAME_KEYS, NOTE_KEYS, STYLE_KEYS } from './formats.constants.ts'

export type Format = 'geojson' | 'kml' | 'gpx'

export const EXTENSIONS: Record<Format, string> = { geojson: 'geojson', kml: 'kml', gpx: 'gpx' }

export const MIME: Record<Format, string> = {
  geojson: 'application/geo+json',
  kml: 'application/vnd.google-earth.kml+xml',
  gpx: 'application/gpx+xml'
}

/** An item to make on import. */
interface Imported {
  geometry: GeoJSON.Geometry
  properties: FeatureProps
}

/** One GeoJSON file of the layers: each item with its layer's name. */
function toGeoJSON(layers: UserLayer[]): string {
  const features = layers.flatMap((layer) =>
    [...layer.features.values()].map((f) => ({
      type: 'Feature',
      id: f.id,
      geometry: f.geometry,
      properties: { ...f.properties, layer: layer.name }
    }))
  )
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 1)
}

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)

const coords = (c: GeoJSON.Position[]) => c.map((p) => `${p[0]},${p[1]}`).join(' ')

function kmlGeometry(g: GeoJSON.Geometry): string {
  switch (g.type) {
    case 'Point':
      return `<Point><coordinates>${coords([g.coordinates])}</coordinates></Point>`
    case 'LineString':
      return `<LineString><tessellate>1</tessellate><coordinates>${coords(g.coordinates)}</coordinates></LineString>`
    case 'Polygon':
      return (
        '<Polygon>' +
        g.coordinates
          .map(
            (ring, i) =>
              `<${i ? 'innerBoundaryIs' : 'outerBoundaryIs'}><LinearRing><coordinates>${coords(ring)}</coordinates></LinearRing></${i ? 'innerBoundaryIs' : 'outerBoundaryIs'}>`
          )
          .join('') +
        '</Polygon>'
      )
    case 'MultiPoint':
    case 'MultiLineString':
    case 'MultiPolygon':
      return `<MultiGeometry>${explode(g).map(kmlGeometry).join('')}</MultiGeometry>`
    case 'GeometryCollection':
      return `<MultiGeometry>${g.geometries.map(kmlGeometry).join('')}</MultiGeometry>`
  }
}

/** "#d32f2f" → KML's aabbggrr. */
function kmlColour(hex: string, alpha = 'ff'): string {
  // KML writes blue, green, red; not a colour: the default red (#d32f2f).
  const rgb = parseHex(hex)
  if (!rgb) return `${alpha}2f2fd3`
  const two = (n: number) => n.toString(16).padStart(2, '0')
  return `${alpha}${two(rgb[2])}${two(rgb[1])}${two(rgb[0])}`
}

/** The text that describes an item: its notes and details. */
function description(p: FeatureProps): string {
  const lines = Object.entries(p.modifiers ?? {}).map(([k, v]) => `${k}: ${v}`)
  if (p.status) lines.push(statusWords(p.status))
  if (p.notes) lines.unshift(p.notes)
  return lines.join('\n')
}

/** An item's dates, for the time slider of the programs that read KML. */
function kmlPeriod(period: Period): string {
  if (!hasDates(period)) return ''
  const { valid_from, valid_to } = period
  const begin = valid_from ? `<begin>${escapeXml(valid_from)}</begin>` : ''
  const end = valid_to ? `<end>${escapeXml(valid_to)}</end>` : ''
  return `<TimeSpan>${begin}${end}</TimeSpan>`
}

/** One KML file: a folder per layer, each item with its colour. */
function toKML(layers: UserLayer[], title = 'My layers'): string {
  const folders = layers.map((layer) => {
    const placemarks = [...layer.features.values()].map((f) => {
      const p = f.properties
      const colour = p.status ? STATE_COLOURS[p.status.state] : (p.color ?? DEFAULT_COLOR)
      const own = [...OWN, 'notes']
        .filter((k) => p[k] !== undefined)
        .map((k) => {
          const value = typeof p[k] === 'object' ? JSON.stringify(p[k]) : String(p[k])
          return `<Data name="oim:${k}"><value>${escapeXml(value)}</value></Data>`
        })
        .join('')
      const desc = description(p)
      return (
        '<Placemark>' +
        (p.name ? `<name>${escapeXml(p.name)}</name>` : '') +
        (desc ? `<description>${escapeXml(desc)}</description>` : '') +
        `<Style><IconStyle><color>${kmlColour(colour)}</color></IconStyle>` +
        `<LineStyle><color>${kmlColour(colour)}</color><width>${p.width ?? 3}</width></LineStyle>` +
        `<PolyStyle><color>${kmlColour(colour, '40')}</color></PolyStyle></Style>` +
        kmlPeriod(p) +
        (own ? `<ExtendedData>${own}</ExtendedData>` : '') +
        kmlGeometry(f.geometry) +
        '</Placemark>'
      )
    })
    return `<Folder><name>${escapeXml(layer.name)}</name>${placemarks.join('\n')}</Folder>`
  })
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>' +
    `<name>${escapeXml(title)}</name>\n${folders.join('\n')}\n</Document></kml>\n`
  )
}

/** One GPX file: points as waypoints, lines and area outlines as tracks. GPX has no
 * areas, symbols or colours: those are lost. */
function toGPX(layers: UserLayer[]): string {
  const waypoints: string[] = []
  const tracks: string[] = []
  for (const layer of layers) {
    for (const f of layer.features.values()) {
      const p = f.properties
      const name = p.name ? `<name>${escapeXml(p.name)}</name>` : ''
      const desc = description(p) ? `<desc>${escapeXml(description(p))}</desc>` : ''
      const type = `<type>${escapeXml(layer.name)}</type>`
      for (const g of explode(f.geometry)) {
        if (g.type === 'Point') {
          waypoints.push(
            `<wpt lat="${g.coordinates[1]}" lon="${g.coordinates[0]}">${name}${desc}${type}</wpt>`
          )
          continue
        }
        const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates : []
        if (!parts.length) continue
        const segments = parts
          .map(
            (part) => `<trkseg>${part.map((c) => `<trkpt lat="${c[1]}" lon="${c[0]}"/>`).join('')}</trkseg>`
          )
          .join('')
        tracks.push(`<trk>${name}${desc}${type}${segments}</trk>`)
      }
    }
  }
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="Open Infrastructure Map" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    [...waypoints, ...tracks].join('\n') +
    '\n</gpx>\n'
  )
}

export function exportLayers(layers: UserLayer[], format: Format, title?: string): string {
  if (format === 'kml') return toKML(layers, title)
  if (format === 'gpx') return toGPX(layers)
  return toGeoJSON(layers)
}

// ---------------------------------------------------------------------------------
// Import

/** Multi-geometries and collections as single ones. */
export function explode(
  g: GeoJSON.Geometry | null
): (GeoJSON.Point | GeoJSON.LineString | GeoJSON.Polygon)[] {
  if (!g) return []
  switch (g.type) {
    case 'Point':
    case 'LineString':
    case 'Polygon':
      return [g]
    case 'MultiPoint':
      return g.coordinates.map((coordinates) => ({ type: 'Point', coordinates }))
    case 'MultiLineString':
      return g.coordinates.map((coordinates) => ({ type: 'LineString', coordinates }))
    case 'MultiPolygon':
      return g.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }))
    case 'GeometryCollection':
      return g.geometries.flatMap(explode)
  }
}

/** Positions in two dimensions (heights and times dropped). */
function flat<T extends GeoJSON.Point | GeoJSON.LineString | GeoJSON.Polygon>(g: T): T {
  const p2 = (p: GeoJSON.Position) => [p[0], p[1]]
  if (g.type === 'Point') return { ...g, coordinates: p2(g.coordinates) }
  if (g.type === 'LineString') return { ...g, coordinates: g.coordinates.map(p2) }
  return { ...g, coordinates: (g as GeoJSON.Polygon).coordinates.map((r) => r.map(p2)) } as T
}

/** KML's TimeSpan, as togeojson reads it, as an item's dates. */
function periodOf(span: unknown): Period {
  const { begin, end } = (span ?? {}) as { begin?: string; end?: string }
  const iso = (text = '') => (Number.isNaN(Date.parse(text)) ? undefined : new Date(text).toISOString())
  const period = { valid_from: iso(begin), valid_to: iso(end) }
  return hasDates(period) ? period : {}
}

/** A file's feature as an item of My layers. */
export function toItem(geometry: GeoJSON.Geometry, raw: Record<string, unknown>): Imported {
  // KML's ExtendedData (oim:...), as togeojson reads it, or GeoJSON's own keys.
  const read = (key: string): unknown => {
    const value = raw[`oim:${key}`] ?? raw[key]
    if (
      typeof value !== 'string' ||
      ![
        'modifiers',
        'copy',
        'axis',
        'axisWidth',
        'size',
        'width',
        'radii',
        'locked',
        'status',
        'about'
      ].includes(key)
    )
      return value
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  const kind = read('kind')
  const name = NAME_KEYS.map((k) => raw[k]).find((v) => typeof v === 'string' && v.trim()) as
    string | undefined
  const notes = NOTE_KEYS.map((k) => raw[k]).find((v) => typeof v === 'string' && v.trim()) as
    string | undefined
  if (typeof kind === 'string' && KIND_IDS.includes(kind)) {
    // Exported from My layers: as it was. A copy of a map feature keeps all the
    // original's fields (it's drawn from them).
    const properties: FeatureProps =
      kindOf({ kind: kind as FeatureProps['kind'] }).drawn === 'copy'
        ? (Object.fromEntries(
            Object.entries(raw).filter(([k]) => k !== 'layer' && k !== KML_PERIOD && !k.startsWith('oim:'))
          ) as FeatureProps)
        : { kind: kind as FeatureProps['kind'] }
    for (const key of OWN) if (read(key) !== undefined) properties[key] = read(key)
    if (name) properties.name = name
    // Notes: their own field (KML's description also has the details, for other programs).
    const own = raw['oim:notes'] ?? raw.notes
    if (typeof own === 'string' && own) properties.notes = own
    else delete properties.notes
    return { geometry, properties }
  }
  const properties: FeatureProps = { kind: geometry.type === 'Point' ? 'marker' : 'drawing' }
  if (name) properties.name = name
  const colour = [raw.stroke, raw['marker-color'], raw.fill].find(
    (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  )
  if (colour) properties.color = colour as string
  Object.assign(properties, periodOf(raw[KML_PERIOD]))
  // The other fields, in the notes.
  const others = Object.entries(raw)
    .filter(
      ([k, v]) =>
        ![...NAME_KEYS, ...NOTE_KEYS, 'layer', KML_PERIOD].includes(k) &&
        !k.startsWith('oim:') &&
        !STYLE_KEYS.test(k) &&
        v !== null &&
        v !== '' &&
        typeof v !== 'object'
    )
    .map(([k, v]) => `${k}: ${v}`)
  const text = [notes, ...others].filter(Boolean).join('\n')
  if (text) properties.notes = text
  return { geometry, properties }
}

function features(
  data: unknown
): { geometry: GeoJSON.Geometry | null; properties: Record<string, unknown> }[] {
  const d = data as { type?: string; features?: unknown[]; geometry?: unknown; properties?: unknown }
  if (d?.type === 'FeatureCollection' && Array.isArray(d.features)) return d.features.flatMap(features)
  if (d?.type === 'Feature')
    return [
      {
        geometry: (d.geometry ?? null) as GeoJSON.Geometry | null,
        properties: (d.properties ?? {}) as Record<string, unknown>
      }
    ]
  if (typeof d?.type === 'string') return [{ geometry: d as GeoJSON.Geometry, properties: {} }]
  return []
}

/** What format a file is, from its name or its first characters. */
export function formatOf(fileName: string, text: string): Format | null {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'kml') return 'kml'
  if (ext === 'gpx') return 'gpx'
  if (ext === 'geojson' || ext === 'json') return 'geojson'
  const start = text.trimStart().slice(0, 400)
  if (start.startsWith('{')) return 'geojson'
  if (/<kml\b/.test(start)) return 'kml'
  if (/<gpx\b/.test(start)) return 'gpx'
  return null
}

/** A file's items (empty if it has none); throws if it can't be read. */
export function readFile(fileName: string, text: string): Imported[] {
  const format = formatOf(fileName, text)
  if (!format) throw new Error('unknown format')
  let data: unknown
  if (format === 'geojson') data = JSON.parse(text)
  else {
    const doc = new DOMParser().parseFromString(text, 'text/xml')
    if (doc.getElementsByTagName('parsererror').length) throw new Error('not valid XML')
    data = format === 'kml' ? kml(doc) : gpx(doc)
  }
  return features(data).flatMap(({ geometry, properties }) => {
    const items = explode(geometry)
      .filter((g) => valid(g))
      .map((g) => toItem(flat(g), properties))
    return isOnOneFeature(items[0]) ? [inOnePiece(items)] : items
  })
}

/** A status or a note: about one map feature. */
function isOnOneFeature(item: Imported | undefined): boolean {
  return Boolean(item?.properties.status || item?.properties.about)
}

/** Its parts (a site of several areas) as the one item they were: it's about one
 * feature. */
function inOnePiece(items: Imported[]): Imported {
  const [{ geometry: first, properties }] = items
  if (items.length === 1) return items[0]
  const parts = items.map((item) => item.geometry)
  if (first.type === 'Polygon') {
    const areas = parts.filter((part) => part.type === 'Polygon').map((part) => part.coordinates)
    return { geometry: { type: 'MultiPolygon', coordinates: areas }, properties }
  }
  const lines = parts.filter((part) => part.type === 'LineString').map((part) => part.coordinates)
  return lines.length ? { geometry: { type: 'MultiLineString', coordinates: lines }, properties } : items[0]
}

/** Coordinates that are numbers, a line with two points, an area with a ring. */
function valid(g: GeoJSON.Point | GeoJSON.LineString | GeoJSON.Polygon): boolean {
  const ok = (p: GeoJSON.Position) => Number.isFinite(p[0]) && Number.isFinite(p[1])
  if (g.type === 'Point') return ok(g.coordinates)
  if (g.type === 'LineString') return g.coordinates.length >= 2 && g.coordinates.every(ok)
  return g.coordinates.length > 0 && g.coordinates[0].length >= 4 && g.coordinates.every((r) => r.every(ok))
}
