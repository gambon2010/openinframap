// Fork: a layer's symbol scale (its menu: "Symbol scale…"): a slider in fixed steps,
// the same size at every zoom at its left end, then the map scales of SCALE_STEPS
// (map/scale.ts draws them). Opened on a layer drawn the same size at every zoom, it
// turns it to scale at once, on the step nearest the map's scale now. Each step chosen
// is one change of the layer (undoable, shared).
import { useState } from 'react'
import { t } from '../../../core/i18n.ts'
import { showModal } from '../../../ui/modal.tsx'
import { useCommitted } from '../../../ui/react/committed.ts'
import type { UserLayer } from '../model/model.ts'
import type { Store } from '../state/store.ts'
import { nearestStep, scaleLabel } from '../map/scale.ts'
import { SCALE_STEPS } from '../map/scale.constants.ts'

/** Opens the slider for a layer; `mapScale`: the map's scale now (1:n). */
export function openSymbolScale(store: Store, layer: UserLayer, mapScale: number) {
  const scale = layer.style.symbolScale ?? nearestStep(mapScale)
  const choose = (symbolScale: number | undefined) =>
    store.updateLayer(layer.id, { style: { ...layer.style, symbolScale } })
  if (layer.style.symbolScale === undefined) choose(scale)
  showModal(t('userlayers.symbol-scale-of', 'Symbol scale: {{layer}}', { layer: layer.name }), () => (
    <SymbolScale initial={scale} mapScale={mapScale} onChoose={choose} />
  ))
}

interface SymbolScaleProps {
  initial: number
  mapScale: number
  /** A step let go on (undefined: the same size at every zoom). */
  onChoose: (scale: number | undefined) => void
}

function SymbolScale({ initial, mapScale, onChoose }: SymbolScaleProps) {
  // Position 0: the same size at every zoom; then each step.
  const [position, setPosition] = useState(SCALE_STEPS.indexOf(initial) + 1)
  const scaleAt = (at: number) => (at === 0 ? undefined : SCALE_STEPS[at - 1])
  const slider = useCommitted<HTMLInputElement>(String(position), (text) => onChoose(scaleAt(Number(text))))
  return (
    <>
      <p className="oim-ul-hint">
        {t(
          'userlayers.symbol-scale-help',
          'To scale, its symbols shrink as you zoom out and grow as you zoom in (up to 8 times), as on a paper map at that scale; too small, they become dots. The map is at {{now}}.',
          { now: scaleLabel(Math.round(mapScale)) }
        )}
      </p>
      <strong className="oim-ul-scale-value">{sizeText(scaleAt(position))}</strong>
      <input
        type="range"
        className="oim-ul-scale-slider"
        aria-label={t('userlayers.symbol-scale', 'Symbol scale')}
        min={0}
        max={SCALE_STEPS.length}
        step={1}
        defaultValue={position}
        ref={slider}
        onChange={(event) => setPosition(Number(event.target.value))}
      />
      <div className="oim-ul-scale-ticks">
        <span>{t('userlayers.scale-tick-off', 'Off')}</span>
        {SCALE_STEPS.map((step) => (
          <span key={step}>{scaleLabel(step).replace(' 000', 'k')}</span>
        ))}
      </div>
    </>
  )
}

function sizeText(scale: number | undefined): string {
  if (scale === undefined) return t('userlayers.scale-none', 'Same size at every zoom')
  return t('userlayers.scale-at', 'As their size at {{scale}}', { scale: scaleLabel(scale) })
}
