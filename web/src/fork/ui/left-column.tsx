// Fork: the left column, under the search box (or under the header when the
// search box is in the top bar): panels stacked in a fixed order, whichever
// module adds them and whenever. Also the one details panel and the highlight
// that go with it, for every module (details-panel.tsx, highlight.ts).
//
//   leftColumn.add(node, order)          a panel at its place (lower = higher up)
//   leftColumn.place(element, order)     the same, an element of upstream's
//   leftColumn.details / .highlight      show something in the details panel
import type { ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { Details, DetailsPanel } from './details-panel.tsx'
import { FeatureHighlight } from './highlight.ts'
import { mountIn, slot } from './react/mount.tsx'

export const LEFT_ORDER = { chip: 5, sidebar: 10, details: 20, circuit: 25 } as const

class LeftColumn {
  readonly details = new Details()
  private map?: Map
  private _highlight?: FeatureHighlight

  /** Once the map exists (fork/index.ts, before the modules start). */
  attach(map: Map) {
    this.map = map
    this._highlight = new FeatureHighlight(map)
    this.add(<DetailsPanel details={this.details} />, LEFT_ORDER.details)
  }

  get highlight(): FeatureHighlight {
    if (!this._highlight) throw new Error('leftColumn.attach() first')
    return this._highlight
  }

  /** A panel in the column, at its place. */
  add(panel: ReactNode, order: number) {
    const holder = slot()
    this.place(holder, order)
    mountIn(holder, panel)
  }

  /** An element in the column, at its place. */
  place(element: HTMLElement, order: number) {
    const column = this.map?.getContainer().querySelector('.maplibregl-ctrl-top-left')
    if (!column) return
    element.dataset.leftOrder = String(order)
    // Before the first panel that goes lower; elements without a place (the
    // search box on narrow screens) stay on top.
    const next = [...column.children].find(
      (child) => child !== element && Number((child as HTMLElement).dataset.leftOrder ?? -1) > order
    )
    column.insertBefore(element, next ?? null)
  }
}

export const leftColumn = new LeftColumn()
