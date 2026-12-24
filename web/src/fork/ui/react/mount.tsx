// Fork: where React meets the page. The map's controls, upstream's key, search and
// details are plain elements, so the fork's interface isn't one React app but small
// ones, each mounted at its place on the page:
//   mountIn(element, node)      draws a node in an element of the page
//   slotIn(parent, node)        the same, in a holder of its own added to `parent`
//   mapControl(node, look)      a control for the map's corners (map.addControl)
//   elementOf(node)             an element for upstream's code, which takes only those
//   <PlainElement element>      the other way: an element of upstream's inside React
//   <PlainCopy of>              the same, a copy of it
// Drawn at once (flushSync): the code around reads what it just put on the page.
import { type ReactNode, useCallback, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { IControl } from 'maplibre-gl'
import './mount.css'

/** Something mounted: what takes it off the page. */
export type Unmount = () => void

export function mountIn(container: Element, node: ReactNode): Unmount {
  const root = createRoot(container)
  flushSync(() => root.render(node))
  return () => root.unmount()
}

/** An element that isn't there for the layout: what's in it is laid out as if directly
 * in its parent. */
export function slot(): HTMLElement {
  const holder = document.createElement('div')
  holder.className = 'oim-slot'
  return holder
}

/** Draws a node at the end of an element of the page, beside what's there. */
export function slotIn(parent: Element, node: ReactNode): Unmount {
  const holder = slot()
  parent.append(holder)
  const unmount = mountIn(holder, node)
  return () => {
    unmount()
    holder.remove()
  }
}

/** A control for the map (map.addControl): in a group of buttons, or on its own
 * (`node` then draws its `maplibregl-ctrl` box). */
export function mapControl(node: ReactNode, look: 'buttons' | 'own'): IControl {
  const box = slot()
  if (look === 'buttons') box.className = 'maplibregl-ctrl maplibregl-ctrl-group'
  let unmount: Unmount | undefined
  return {
    onAdd: () => {
      unmount = mountIn(box, node)
      return box
    },
    onRemove: () => {
      unmount?.()
      box.remove()
    }
  }
}

/** A node's own element, for upstream's code to place (a row of its table) or to be
 * read (a swatch as SVG). A still picture: it doesn't change any more, and answers no
 * click. */
export function elementOf(node: ReactNode): HTMLElement {
  const holder = document.createElement('div')
  mountIn(holder, node)
  return holder.firstElementChild as HTMLElement
}

/** An element made elsewhere (upstream's details of a feature), shown where this is. */
export function PlainElement({ element }: { element: Element }) {
  const holder = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    holder.current?.replaceChildren(element)
  }, [element])
  return <span className="oim-slot" ref={holder} />
}

/** A copy of an element made elsewhere (a swatch of upstream's key): it can be shown
 * in several places. */
export function PlainCopy({ of: element }: { of: Element }) {
  const show = useCallback(
    (holder: HTMLSpanElement | null) => holder?.replaceChildren(element.cloneNode(true)),
    [element]
  )
  return <span className="oim-slot" ref={show} />
}
