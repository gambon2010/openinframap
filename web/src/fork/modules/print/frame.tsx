// Fork: while the Print window is open, a frame on the map shows what will be printed
// (layout.ts printedArea: the paper's map's shape, as big as fits); the rest is
// dimmed. The map can still be moved and zoomed under it.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Map } from 'maplibre-gl'
import { mapBox, pageSize, printedArea, type Orientation, type Paper } from './layout.ts'

function canvasSize(map: Map) {
  const canvas = map.getCanvas()
  return { width: canvas.clientWidth, height: canvas.clientHeight }
}

export function PrintFrame({
  map,
  paper,
  orientation
}: {
  map: Map
  paper: Paper
  orientation: Orientation
}) {
  const [size, setSize] = useState(() => canvasSize(map))
  useEffect(() => {
    const resized = () => setSize(canvasSize(map))
    map.on('resize', resized)
    return () => {
      map.off('resize', resized)
    }
  }, [map])
  const area = printedArea(size.width, size.height, mapBox(pageSize(paper, orientation)))
  if (!area) return null
  return createPortal(
    <div className="oim-print-frame" style={{ left: area.x, top: area.y, width: area.w, height: area.h }} />,
    map.getContainer()
  )
}
