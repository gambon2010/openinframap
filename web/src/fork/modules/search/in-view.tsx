// Fork: "Only what's in view": a chip in the search box; on, the backend keeps the
// results inside the map's bounds (web-backend search/__init__.py). Remembered in this
// browser (core/storage.ts).
import './search.css'
import { useState } from 'react'
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { readText, writeText } from '../../core/storage.ts'
import { Chip } from '../../ui/chip.tsx'
import { IN_VIEW_KEY } from './search.constants.ts'

/** Whether only what's in view is searched. */
export function inViewOnly(): boolean {
  return readText(IN_VIEW_KEY) === 'on'
}

/** The map's bounds as the backend reads them ("west,south,east,north"). */
export function boundsParam(map: Map): string {
  const b = map.getBounds()
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((v) => v.toFixed(4)).join(',')
}

/** The chip, in the search box beside its text; `onChange` runs the search again. */
export function InViewChip({ onChange }: { onChange: () => void }) {
  const [on, setOn] = useState(inViewOnly)
  const toggle = (chosen: boolean) => {
    writeText(IN_VIEW_KEY, chosen ? 'on' : 'off')
    setOn(chosen)
    onChange()
  }
  return (
    <span className="oim-search-in-view">
      <Chip on={on} title={t('search.in-view', 'Search only what is in view')} onToggle={toggle}>
        {t('search.in-view-short', 'In view')}
      </Chip>
    </span>
  )
}
