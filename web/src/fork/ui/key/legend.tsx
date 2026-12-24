// Fork: the key on a printed map (ui/legend.ts): the key's rows (upstream's and the
// fork modules', as in the Key panel) whose features are drawn in the printed area,
// under the key's own headings, with their swatches. A row says what it draws the
// way unticking it hides it (feature-hider.ts specConditions): the map layers, and
// for each the features it's about (this colour, this icon).
import type { ReactNode } from 'react'
import type { ExpressionSpecification, FilterSpecification, Map } from 'maplibre-gl'
import type { LegendArea, LegendEntry, LegendSection } from '../../services/legend.ts'
import { type HideSpec, type StyleLayer, specConditions } from './feature-hider.ts'
import { elementOf } from '../react/mount.tsx'
import { type KeyLine, mapKey } from './key-data.tsx'

/** The query filter for a row's features in a layer: its "keep if" turned round. */
function drawnFilter(condition: ExpressionSpecification | false): FilterSpecification | undefined {
  if (condition === false) return undefined
  // Conditions are ['!=', expr, value]: the row's features are where it's equal.
  const [op, expr, value] = condition as unknown as [string, unknown, unknown]
  return (op === '!=' ? ['==', expr, value] : ['!', condition]) as FilterSpecification
}

/** Whether any feature a row draws is drawn in an area of the map. */
function drawnIn(map: Map, spec: HideSpec, layers: StyleLayer[], area: LegendArea): boolean {
  const box: [[number, number], [number, number]] = [
    [area.x, area.y],
    [area.x + area.w, area.y + area.h]
  ]
  for (const [id, condition] of specConditions(spec, layers)) {
    if (map.getLayoutProperty(id, 'visibility') === 'none') continue
    try {
      const filter = drawnFilter(condition)
      if (map.queryRenderedFeatures(box, { layers: [id], ...(filter ? { filter } : {}) }).length) return true
    } catch {
      // A filter the query can't take: this layer says nothing.
    }
  }
  return false
}

const svgs = new globalThis.Map<string, Promise<string | null>>()

/** A swatch as SVG: an inline <svg> as it is, an <img> (a sprite) fetched. */
async function swatchSvg(swatch: ReactNode): Promise<string | null> {
  const drawn = elementOf(<div>{swatch}</div>).querySelector('svg, img')
  if (!drawn) return null
  if (drawn instanceof HTMLImageElement) return spriteSvg(drawn.src)
  drawn.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return drawn.outerHTML
}

/** A sprite's file, fetched once. */
function spriteSvg(src: string): Promise<string | null> {
  const known = svgs.get(src)
  if (known) return known
  const asked = fetch(src)
    .then((r) => (r.ok ? r.text() : null))
    // Out of reach: the row without its picture.
    .catch(() => null)
  svgs.set(src, asked)
  return asked
}

/** The key's rows drawn in `area`, by the key's headings. */
export async function keyLegend(map: Map, area: LegendArea, order = 0): Promise<LegendSection[]> {
  const layers = ((map.getStyle()?.layers ?? []) as unknown as StyleLayer[]).filter(
    (l) => !l.id.startsWith('user_')
  )
  const sections: LegendSection[] = []
  for (const part of mapKey.parts) {
    const drawn = part.lines.filter((line) => line.hides && drawnIn(map, line.hides, layers, area))
    const entries = await Promise.all(drawn.map(legendEntry))
    if (entries.length) sections.push({ title: part.title, entries, order })
  }
  return sections
}

async function legendEntry(line: KeyLine): Promise<LegendEntry> {
  const svg = await swatchSvg(line.swatch)
  return svg ? { label: line.name, svg } : { label: line.name }
}
