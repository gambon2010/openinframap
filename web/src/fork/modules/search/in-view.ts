// Fork: "Only what's in view": a chip in the search box; on, the backend keeps the
// results inside the map's bounds (web-backend search/__init__.py). Remembered in this
// browser (core/storage.ts).
import './search.css'
import type { Map } from 'maplibre-gl'
import { el } from 'redom'
import { t } from '../../core/i18n.ts'
import { readText, writeText } from '../../core/storage.ts'
import { toggleChip } from '../../ui/chip.ts'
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

/** The chip, put in the search box beside its text; `changed` runs the search again. */
export function inViewToggle(changed: () => void): HTMLElement {
  const holder = el('span.oim-search-in-view')
  const show = () =>
    holder.replaceChildren(
      toggleChip(
        t('search.in-view-short', 'In view'),
        inViewOnly(),
        (on) => {
          writeText(IN_VIEW_KEY, on ? 'on' : 'off')
          show()
          changed()
        },
        t('search.in-view', 'Search only what is in view')
      )
    )
  show()
  return holder
}
