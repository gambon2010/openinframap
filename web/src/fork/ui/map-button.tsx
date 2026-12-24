// Fork: a button of its own among the map's buttons (top right: Settings, your
// account), in MapLibre's control look.
import type { ReactNode } from 'react'
import clsx from 'clsx'
import type { Map } from 'maplibre-gl'
import { mapControl } from './react/mount.tsx'

interface MapButtonProps {
  title: string
  className: string
  /** Its icon, or a short text. */
  children: ReactNode
  onClick: (button: HTMLButtonElement) => void
  disabled?: boolean
  /** Whether what it switches is on, for a button switching something. */
  pressed?: boolean
  /** Whether its panel is open, for a button opening one. */
  expanded?: boolean
}

/** Pressed (its panel open, its mode on), it's a soft grey, sunk in (ui/panel.css
 * `.oim-pressed`). */
export function MapButton(props: MapButtonProps) {
  const { title, className, children, onClick, disabled, pressed, expanded } = props
  return (
    <button
      type="button"
      className={clsx(
        'maplibregl-ctrl-icon oim-map-button',
        className,
        (pressed || expanded) && 'oim-pressed'
      )}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      aria-expanded={expanded}
      disabled={disabled}
      onClick={(event) => onClick(event.currentTarget)}
    >
      {children}
    </button>
  )
}

/** Adds a button (a <MapButton>, or a component that is one) to the map's. */
export function addMapButton(map: Map, button: ReactNode) {
  map.addControl(mapControl(button, 'buttons'), 'top-right')
}
