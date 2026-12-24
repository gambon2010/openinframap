// Fork: the contour lines' key rows: the section takes the Data layers entry's name,
// so it unfolds under it (ui/data-layers.tsx), each part of the lines with its tick box
// hiding its layer (the parts not needed can go: supplementary lines, ticks, heights).
import type { ReactNode } from 'react'
import { t } from '../../core/i18n.ts'
import type { KeyRow, KeySection } from '../../types.ts'
import { INDEX_LAYER, INTERMEDIATE_LAYER, LABEL_LAYER, SUPPLEMENTARY_LAYER, TICKS_LAYER } from './contours.ts'
import { CONTOUR_COLOUR, CONTOUR_LABEL_COLOUR } from './terrain.constants.ts'

const WIDTH = 30
const HEIGHT = 16

/** Where its line runs, and where the ticks on it start and end. */
const LINE_Y = 6
const TICK_END_Y = 11
const TICKS_X = [6, 15, 24]

interface LineSwatchProps {
  width: number
  dashes?: string
  ticks?: boolean
}

/** A contour's swatch: a brown line, thick or thin, dashed or not, ticked or not. */
function LineSwatch({ width, dashes, ticks }: LineSwatchProps) {
  const colour = CONTOUR_COLOUR.map
  return (
    <svg width={WIDTH} height={HEIGHT}>
      <line
        x1={0}
        y1={LINE_Y}
        x2={WIDTH}
        y2={LINE_Y}
        stroke={colour}
        strokeWidth={width}
        strokeDasharray={dashes}
      />
      {ticks &&
        TICKS_X.map((x) => (
          <line key={x} x1={x} y1={LINE_Y} x2={x} y2={TICK_END_Y} stroke={colour} strokeWidth={1.2} />
        ))}
    </svg>
  )
}

/** The heights' swatch: a number in their brown. */
function HeightSwatch() {
  return (
    <svg width={WIDTH} height={HEIGHT}>
      <text x={3} y={12} fontSize={10} fill={CONTOUR_LABEL_COLOUR}>
        500
      </text>
    </svg>
  )
}

export function contoursKey(entryName: string): KeySection {
  const row = (label: string, swatch: ReactNode, layer: string): KeyRow => [
    label,
    swatch,
    { layers: [layer] }
  ]
  return {
    title: entryName,
    rows: [
      row(t('contours.index', 'Index contours (every fifth)'), <LineSwatch width={1.8} />, INDEX_LAYER),
      row(t('contours.heights', 'Heights on index contours'), <HeightSwatch />, LABEL_LAYER),
      row(
        t('contours.intermediate', 'Intermediate contours'),
        <LineSwatch width={0.9} />,
        INTERMEDIATE_LAYER
      ),
      row(
        t('contours.supplementary', 'Supplementary contours (level ground)'),
        <LineSwatch width={0.9} dashes="4 3" />,
        SUPPLEMENTARY_LAYER
      ),
      row(
        t('contours.depressions', 'Depression ticks (hollows)'),
        <LineSwatch width={0.9} ticks />,
        TICKS_LAYER
      )
    ]
  }
}
