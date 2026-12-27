// Fork: a panel opened with one of the buttons on the right of the map (Data layers,
// Companies and people): on a click, next to the buttons rather than over them.
import { type ComponentType, type ReactNode, useEffect, useState } from 'react'
import type { Map } from 'maplibre-gl'
import { Changes } from '../core/changes.ts'
import { slotIn } from './react/mount.tsx'
import { useChanges } from './react/use-changes.ts'
import './panel.css'

/** Room between the panel and the buttons, and kept above and below it. */
const BUTTONS_GAP = 6
const EDGES = 20

/** A panel docked on the right: it draws a <Panel>, `onClose` closes it. */
type DockedPanel = ComponentType<{ onClose: () => void }>

/** The panel opened last. */
let inPlace: Opened | undefined

/** Whether a docked panel is open. */
export class Opened extends Changes {
  open = false

  set(open: boolean) {
    if (open === this.open) return
    this.open = open
    this.notify()
  }
}

/** Docks a panel: `button` opens and closes it, as does what it returns. */
export function dockPanel(map: Map, button: HTMLElement, DockedPanel: DockedPanel): Opened {
  const opened = new Opened()
  // Capture phase, so upstream's own click handler on the button doesn't run.
  const toggle = (event: Event) => {
    event.stopImmediatePropagation()
    event.preventDefault()
    opened.set(!opened.open)
  }
  button.addEventListener('click', toggle, true)
  const showState = () => {
    button.classList.toggle('oim-pressed', opened.open)
    button.setAttribute('aria-expanded', String(opened.open))
  }
  opened.onChange(showState)
  opened.onChange(() => closeOther(opened))
  showState()
  slotIn(map.getContainer(), <Dock map={map} opened={opened} DockedPanel={DockedPanel} />)
  return opened
}

/** Only one at a time in the dock's place. */
function closeOther(opened: Opened) {
  if (!opened.open || inPlace === opened) return
  inPlace?.set(false)
  inPlace = opened
}

function Dock({ map, opened, DockedPanel }: { map: Map; opened: Opened; DockedPanel: DockedPanel }) {
  useChanges(opened)
  if (!opened.open) return null
  return (
    <DockPlace map={map}>
      <DockedPanel onClose={() => opened.set(false)} />
    </DockPlace>
  )
}

/** The dock's place: left of the buttons (their column can change width), as high as the
 * map allows. */
function DockPlace({ map, children }: { map: Map; children: ReactNode }) {
  const [place, setPlace] = useState(() => placeIn(map))
  useEffect(() => {
    const move = () => setPlace(placeIn(map))
    map.on('resize', move)
    return () => {
      map.off('resize', move)
    }
  }, [map])
  // The wheel scrolls the panel, not the map's zoom.
  return (
    <div className="oim-dock" style={place} onWheel={(event) => event.stopPropagation()}>
      {children}
    </div>
  )
}

function placeIn(map: Map): { right: number; maxHeight: number } {
  const container = map.getContainer()
  const buttons = container.querySelector('.maplibregl-ctrl-top-right')?.getBoundingClientRect()
  return { right: (buttons?.width ?? 0) + BUTTONS_GAP, maxHeight: container.clientHeight - EDGES }
}
