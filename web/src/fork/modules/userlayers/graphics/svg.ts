// Fork: a tactical graphic drawn small, as SVG (a printed legend's picture: ui/legend.ts).
// The real renderer draws it from made-up points in its usual shape (an arrow from
// left to right, a square graphic square, an area as a box), and its lines, areas
// and labels become an SVG fitted to them.
import { graphicKey } from './labels.ts'
import { SQUARE } from './graphics.constants.ts'
import {
  axisControlPoints,
  graphicsLibrary,
  isAxis,
  pointCount,
  renderGraphic,
  squareUp
} from './graphics.ts'
import { mapScale } from '../../../core/geo.ts'

type LonLat = [number, number]

/** Made-up points a graphic is drawn from, by how many it takes and how. */
export function samplePoints(
  sidc: string,
  count: { min: number; max: number },
  axis: boolean,
  square: { base: [number, number]; free: number } | undefined
): LonLat[] {
  const [w, h] = [0.02, 0.012]
  if (axis)
    return axisControlPoints([
      [0, 0],
      [w, 0]
    ])
  if (square) {
    const points: LonLat[] = []
    points[square.base[0]] = [0, 0]
    points[square.base[1]] = [w, 0]
    points[square.free] = [w / 2, h]
    return squareUp(sidc, points)
  }
  if (count.min <= 1) return [[w / 2, h / 2]]
  if (count.min === 2)
    return [
      [0, h / 2],
      [w, h / 2]
    ]
  if (count.max >= 4)
    return [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h]
    ]
  return [
    [0, 0],
    [w, 0],
    [w / 2, h]
  ]
}

/** The picture's longest side for the graphic itself, the margin around it, and its
 * labels' size (pixels). */
const GRAPHIC_PX = 56
const MARGIN_PX = 4
const FONT_PX = 9
/** A letter's width, about, for its height of 1. */
const LETTER_WIDTH = 0.65

/** Labels stay readable over the graphic's lines. */
const HALO = 'stroke="#ffffff" stroke-width="2.5" paint-order="stroke"'

type XY = [x: number, y: number]
type Properties = Record<string, unknown>

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** A geometry's lines and outlines. */
function linesOf(geometry: GeoJSON.Geometry): number[][][] {
  switch (geometry.type) {
    case 'LineString':
      return [geometry.coordinates]
    case 'MultiLineString':
    case 'Polygon':
      return geometry.coordinates
    case 'MultiPolygon':
      return geometry.coordinates.flat()
    default:
      return []
  }
}

/** The text a piece writes (none: '', and for a field nobody filled in: "MIN ALT:"). */
function writtenBy(piece: GeoJSON.Feature): string {
  const label = String(piece.properties?.label ?? '').trim()
  return label.endsWith(':') ? '' : label
}

/** What a piece covers, in pixels: its points, and its text's corners. */
function covered(piece: GeoJSON.Feature, at: (position: number[]) => XY): XY[] {
  if (piece.geometry.type !== 'Point') return linesOf(piece.geometry).flat().map(at)
  const [x, y] = at(piece.geometry.coordinates)
  const halfWidth = (writtenBy(piece).length * FONT_PX * LETTER_WIDTH) / 2
  return [
    [x - halfWidth, y - FONT_PX / 2],
    [x + halfWidth, y + FONT_PX / 2]
  ]
}

function extentOf(points: XY[]) {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
}

/** Where the map's positions go in the picture: the graphic's lines fit GRAPHIC_PX. */
function fitted(pieces: GeoJSON.Feature[]): (position: number[]) => XY {
  const positions = pieces.flatMap(({ geometry }) =>
    geometry.type === 'Point' ? [geometry.coordinates] : linesOf(geometry).flat()
  )
  // Latitudes go up, a picture's y down.
  const { left, top, width, height } = extentOf(positions.map(([lon, lat]): XY => [lon, -lat]))
  const scale = GRAPHIC_PX / (Math.max(width, height) || 1)
  return ([lon, lat]) => [(lon - left) * scale, (-lat - top) * scale]
}

function textSvg(piece: GeoJSON.Feature<GeoJSON.Point>, at: (position: number[]) => XY, colour: string) {
  const [x, y] = at(piece.geometry.coordinates)
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${FONT_PX}" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle" ${HALO} fill="${colour}">${escape(writtenBy(piece))}</text>`
}

function linesSvg({ geometry, properties }: GeoJSON.Feature, at: (position: number[]) => XY, colour: string) {
  const p = (properties ?? {}) as Properties
  const polygon = geometry.type === 'Polygon' || geometry.type === 'MultiPolygon'
  const tag = polygon ? 'polygon' : 'polyline'
  const fill = polygon && p.fill ? `fill="${p.fill}" fill-opacity="${p.fillOpacity ?? 0.3}"` : 'fill="none"'
  const dashes = p.dashed ? ' stroke-dasharray="4 3"' : ''
  const pointsOf = (line: number[][]) =>
    line
      .map((position) =>
        at(position)
          .map((value) => value.toFixed(1))
          .join(',')
      )
      .join(' ')
  return linesOf(geometry)
    .map(
      (line) =>
        `<${tag} points="${pointsOf(line)}" ${fill} stroke="${p.stroke ?? colour}" stroke-width="1.6" stroke-linejoin="round"${dashes}/>`
    )
    .join('')
}

function pieceSvg(piece: GeoJSON.Feature, at: (position: number[]) => XY, colour: string): string {
  if (piece.geometry.type !== 'Point') return linesSvg(piece, at, colour)
  if (!writtenBy(piece)) return ''
  const textColour = (piece.properties?.color as string | undefined) ?? colour
  return textSvg(piece as GeoJSON.Feature<GeoJSON.Point>, at, textColour)
}

/** The renderer's pieces of a graphic drawn from made-up points (null: it can't). */
async function samplePieces(sidc: string, color?: string): Promise<GeoJSON.Feature[] | null> {
  const lib = await graphicsLibrary()
  const count = pointCount(lib, sidc)
  if (!count) return null
  const points = samplePoints(sidc, count, isAxis(lib, sidc), SQUARE[graphicKey(sidc)])
  try {
    return renderGraphic(lib, { sidc, points, ...(color ? { color } : {}), scale: mapScale(13, 0) })
  } catch {
    // A heading of the catalogue, or a graphic needing more than points.
    return null
  }
}

/** A graphic drawn small in `colour` (none: the renderer's, as on the map), as SVG,
 * and the labels written on it (null: the renderer can't draw it). */
export async function graphicSvg(
  sidc: string,
  colour?: string
): Promise<{ svg: string; labels: string[] } | null> {
  const pieces = await samplePieces(sidc, colour)
  if (!pieces?.length) return null
  const at = fitted(pieces)
  const { left, top, width, height } = extentOf(pieces.flatMap((piece) => covered(piece, at)))
  const size = [width + 2 * MARGIN_PX, height + 2 * MARGIN_PX].map((side) => side.toFixed(1))
  const box = `${(left - MARGIN_PX).toFixed(1)} ${(top - MARGIN_PX).toFixed(1)} ${size.join(' ')}`
  const [labels, lines] = [true, false].map((isLabel) =>
    pieces.filter((piece) => (piece.geometry.type === 'Point') === isLabel)
  )
  const body = [...lines, ...labels].map((piece) => pieceSvg(piece, at, colour ?? '#000000')).join('')
  return {
    labels: [...new Set(pieces.map(writtenBy).filter(Boolean))],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="${box}">${body}</svg>`
  }
}
