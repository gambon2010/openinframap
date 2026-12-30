// Fork: the key's rows for the bold roads, railways, trams and metro: each section
// takes its Data layers entry's name, so it unfolds under that entry (ui/data-layers.tsx),
// each kind with its tick box hiding its layers (by their ids' start). Sidings, yards
// and depots start hidden: rarely wanted, and they clutter towns and stations.
import type { ReactNode } from 'react'
import { t } from '../../core/i18n.ts'
import type { KeyRow, KeySection } from '../../types.ts'
import { ROAD_KINDS, roadKindPrefixes } from './layers.ts'
import {
  RAILWAY_SETS,
  SMALL_SETS,
  TRANSIT_SETS,
  type TrackSet,
  railwaySetPrefix,
  smallSetPrefix,
  transitSetPrefix
} from './rail-layers.ts'
import * as look from './roads.constants.ts'

/** A swatch's size, and its line's height in it. */
const WIDTH = 30
const HEIGHT = 16
const LINE_Y = 8

/** A road's or a track's swatch: its line on its edge. */
function LineSwatch({ colour, edge, dashes }: { colour: string; edge: string; dashes?: string }) {
  return (
    <svg width={WIDTH} height={HEIGHT}>
      <line x1={0} y1={LINE_Y} x2={WIDTH} y2={LINE_Y} stroke={edge} strokeWidth={6} />
      <line
        x1={0}
        y1={LINE_Y}
        x2={WIDTH}
        y2={LINE_Y}
        stroke={colour}
        strokeWidth={4}
        strokeDasharray={dashes}
      />
    </svg>
  )
}

/** The roads' layers of these kinds (ROAD_KINDS' names). */
function roadsOf(...names: string[]) {
  const kinds = ROAD_KINDS.filter((road) => names.includes(road.name))
  return { layers: kinds.flatMap(roadKindPrefixes) }
}

function roadRows(): KeyRow[] {
  const road = (label: string, colour: string, names: string[], dashes?: string): KeyRow => [
    label,
    <LineSwatch colour={colour} edge={look.EDGE_COLOUR.bold} dashes={dashes} />,
    roadsOf(...names)
  ]
  return [
    road(t('roads.motorways', 'Motorways'), look.HIGHWAY_COLOUR.bold, ['highway']),
    road(t('roads.trunk', 'Trunk roads (voies express)'), look.TRUNK_COLOUR.bold, ['trunk']),
    road(t('roads.primary', 'Main roads'), look.MAJOR_COLOUR.bold, ['major']),
    road(t('roads.secondary', 'Secondary roads'), look.SECONDARY_COLOUR.bold, ['secondary']),
    road(t('roads.tertiary', 'Tertiary roads'), look.TERTIARY_COLOUR.bold, ['tertiary']),
    road(t('roads.links', 'Slip roads'), look.MAJOR_COLOUR.bold, ['links']),
    road(t('roads.small', 'Small roads'), look.MINOR_COLOUR.bold, ['minor', 'service']),
    road(t('roads.paths', 'Paths and tracks'), look.PATH_COLOUR.bold, ['paths'], '3 1')
  ]
}

/** A set of tracks' row; sidings hidden at first. */
function trackRow(label: string, swatch: ReactNode, set: TrackSet, prefix: string): KeyRow {
  const hide = { layers: [prefix] }
  return set.name === 'sidings' ? [label, swatch, hide, { hiddenAtFirst: true }] : [label, swatch, hide]
}

function railwayRows(): KeyRow[] {
  const labels: Record<string, string> = {
    main: t('railways.main', 'Main lines'),
    branch: t('railways.branch', 'Branch lines'),
    minor: t('railways.minor', 'Other lines (industrial, military)'),
    sidings: t('railways.sidings', 'Sidings and yards')
  }
  const swatch = <LineSwatch colour={look.RAIL_COLOUR.bold} edge={look.RAIL_EDGE_COLOUR.bold} />
  // Most important first, as the key reads.
  return [...RAILWAY_SETS]
    .reverse()
    .map((set) => trackRow(labels[set.name], swatch, set, railwaySetPrefix(set)))
}

function smallRows(): KeyRow[] {
  const labels: Record<string, string> = {
    narrow_gauge: t('railways.narrow-gauge', 'Narrow-gauge lines'),
    tourist: t('railways.tourist', 'Tourist and heritage lines'),
    funicular: t('railways.funicular', 'Funiculars and monorails'),
    sidings: t('railways.sidings', 'Sidings and yards')
  }
  const swatch = <LineSwatch colour={look.RAIL_COLOUR.bold} edge={look.RAIL_EDGE_COLOUR.bold} />
  return [...SMALL_SETS].reverse().map((set) => trackRow(labels[set.name], swatch, set, smallSetPrefix(set)))
}

function transitRows(): KeyRow[] {
  const labels: Record<string, string> = {
    tram: t('railways.tram', 'Trams'),
    metro: t('railways.metro', 'Metro'),
    light_rail: t('railways.light-rail', 'Light rail'),
    sidings: t('railways.depots', 'Sidings and depots')
  }
  const swatch = <LineSwatch colour={look.TRAM_COLOUR.bold} edge={look.RAIL_EDGE_COLOUR.bold} />
  return [...TRANSIT_SETS]
    .reverse()
    .map((set) => trackRow(labels[set.name], swatch, set, transitSetPrefix(set)))
}

/** The sections, each named as its Data layers entry (index.ts). */
export function roadsKey(entries: Record<'roads' | 'railways' | 'small' | 'transit', string>): KeySection[] {
  return [
    { title: entries.roads, rows: roadRows() },
    { title: entries.railways, rows: railwayRows() },
    { title: entries.small, rows: smallRows() },
    { title: entries.transit, rows: transitRows() }
  ]
}
