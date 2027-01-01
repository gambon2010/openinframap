// Fork: the key: upstream's sections (key/key.ts) and the ones the fork's modules add
// (their `key`), as data. The Data layers panel (ui/data-layers.tsx) draws them, each
// row with a tick box that hides those features from the map (feature-hider.ts); the
// printed legend (legend.tsx) takes from them what's in the printed area.
//
// Upstream's rows don't say what they show, so their swatches carry it: svg.ts
// marks lines with their colour (data-colour, data-dash) or layer (data-layer),
// key.ts marks icons with their sprite (data-icon).
import type { ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { manifest } from 'virtual:render-svg'
import { Changes } from '../../core/changes.ts'
import type { KeyRow, KeySection } from '../../types.ts'
import { PlainCopy } from '../react/mount.tsx'
import { FeatureHider, type HideSpec } from './feature-hider.ts'

/** A row of the key: its label (and as plain text), its swatch, what it hides
 * unticked (none: no tick box). */
export interface KeyLine {
  label: ReactNode
  name: string
  swatch: ReactNode
  hides?: HideSpec
}

export interface KeyPart {
  title: string
  lines: KeyLine[]
  /** Over its lines (types.ts KeySection). */
  filter?: ReactNode
}

/** The key, empty until upstream has built its own. */
class Key extends Changes {
  parts: KeyPart[] = []
  hider: FeatureHider | null = null

  show(parts: KeyPart[], hider: FeatureHider) {
    this.parts = parts
    this.hider = hider
    // A row ticked or unticked changes what the key shows.
    hider.onChange(() => this.notify())
    this.notify()
  }
}

export const mapKey = new Key()

// Dashed line swatches stand for line styles, not a colour: what they hide.
const DASHED_LINES: { [colour: string]: string[] } = {
  // Underground power lines, also the open-data ones (fork/extra).
  '#7A7A85': ['power_line_underground', 'extra_power_line_underground']
}

const SPRITE_SIZE = 25

/** An icon from web/src/icons for a key row, as key.ts draws them. */
export function KeySprite({ name, size = SPRITE_SIZE }: { name: string; size?: number }) {
  return (
    <img
      className="oim-key-symbol"
      src={manifest['svg'][name]}
      height={size}
      style={{ maxWidth: size }}
      data-icon={name}
    />
  )
}

/** What unticking an upstream row hides, from its swatch. */
export function swatchSpec(swatch: Element | null): HideSpec | undefined {
  const data = (swatch as HTMLElement | null)?.dataset ?? {}
  if (data.icon) return { icon: data.icon }
  if (data.layer) return { layers: [data.layer] }
  if (!data.colour) return undefined
  if (!data.dash) return { colour: data.colour }
  const layers = DASHED_LINES[data.colour]
  return layers ? { layers } : undefined
}

/** Upstream's sections (each a heading and its table), in order. */
export function upstreamParts(pane: Element): KeyPart[] {
  const parts: KeyPart[] = []
  for (const heading of pane.querySelectorAll('h3')) {
    const table = heading.nextElementSibling
    if (table?.tagName !== 'TABLE') continue
    const lines = [...table.querySelectorAll('tr')].map(upstreamLine)
    parts.push({ title: heading.textContent?.trim() ?? '', lines })
  }
  return parts
}

function upstreamLine(row: Element): KeyLine {
  const [labelCell, swatchCell] = row.children
  const name = labelCell?.textContent?.trim() ?? ''
  const swatch = swatchCell?.firstElementChild ?? null
  return {
    // A few labels are more than text (CO₂).
    label: labelCell?.firstElementChild ? <LabelCopy cell={labelCell} /> : name,
    name,
    swatch: swatch && <PlainCopy of={swatch} />,
    hides: swatchSpec(swatch)
  }
}

function LabelCopy({ cell }: { cell: Element }) {
  return [...cell.childNodes].map((node, at) =>
    node instanceof Element ? <PlainCopy key={at} of={node} /> : node.textContent
  )
}

/** The modules' sections after upstream's, or their rows in the section they name. */
export function withSections(parts: KeyPart[], sections: KeySection[]): KeyPart[] {
  const all = parts.map((part) => ({ ...part }))
  for (const section of sections) {
    const lines = section.rows.map(moduleLine)
    const into = all.find((part) => part.title === section.appendTo)
    if (into) {
      const kept = into.lines.filter((line) => !section.replaces?.includes(line.name))
      into.lines = [...kept, ...lines]
    } else {
      all.push({ title: section.title, lines, filter: section.filter })
    }
  }
  return all
}

function moduleLine([label, swatch, hides]: KeyRow): KeyLine {
  return { label, name: label, swatch, hides }
}

/** What the modules' rows hide at first. */
function hiddenAtFirst(sections: KeySection[]): HideSpec[] {
  const rows = sections.flatMap((section) => section.rows)
  return rows.flatMap(([, , hides, options]) => (hides && options?.hiddenAtFirst ? [hides] : []))
}

/** fork/index.ts: upstream's sections are in the pane, the key is made of them and of
 * the modules'. */
export function buildKey(map: Map, pane: Element, sections: KeySection[]) {
  const hider = new FeatureHider(map)
  if (map.isStyleLoaded()) hider.apply()
  else map.once('load', () => hider.apply())
  for (const spec of hiddenAtFirst(sections)) hider.hideAtFirst(spec)
  mapKey.show(withSections(upstreamParts(pane), sections), hider)
}
