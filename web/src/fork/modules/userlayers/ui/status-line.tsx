// Fork: a power line's details say what's wrong at its pylons (model/status.ts), layer
// by layer, each one a click away: a line has no status of its own.
import type { Map } from 'maplibre-gl'
import { t } from '../../../core/i18n.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { geometryCentre } from '../map/geometry.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { pylonStatuses, seenWords, statusWords } from '../model/status.ts'
import type { Store } from '../state/store.ts'
import { ActionButton } from './buttons.tsx'
import { layerOrder, sortLayers } from './outliner/order.ts'
import { StatusBadge } from './status-badge.tsx'

// Close enough to tell a pylon from the next.
const PYLON_ZOOM = 16
const BADGE_SIZE = 18

/** The layers the map shows, in the list's order. */
export function shownLayers(store: Store): UserLayer[] {
  const layers = [...store.layers.values()].filter((layer) => !store.hidden.has(layer.id))
  return sortLayers(layers, layerOrder([...store.layers.values()], store.personal))
}

interface LinePylonsProps {
  map: Map
  store: Store
  /** The OpenStreetMap way clicked. */
  way: number
}

export function LinePylons({ map, store, way }: LinePylonsProps) {
  useChanges(store)
  if (!store.view.live) return null
  const found = shownLayers(store).flatMap((layer) =>
    pylonStatuses(layer, way).map((item) => ({ layer, item }))
  )
  const goTo = (item: UserFeature) =>
    map.flyTo({ center: geometryCentre(item.geometry), zoom: Math.max(map.getZoom(), PYLON_ZOOM) })
  return (
    <section className="oim-ul-status">
      <h4>{t('userlayers.status.title', 'Status in My layers')}</h4>
      {found.map(({ layer, item }) => (
        <PylonButton key={item.id} layer={layer} item={item} onGo={() => goTo(item)} />
      ))}
      <p className="oim-ul-hint">
        {t('userlayers.status.line-hint', 'To say where the line is damaged, click the pylon and mark it.')}
      </p>
    </section>
  )
}

interface PylonButtonProps {
  layer: UserLayer
  item: UserFeature
  onGo: () => void
}

/** "Tower 48: Destroyed · Ours · seen 2 h ago"; clicked, the map goes there. */
function PylonButton({ layer, item, onGo }: PylonButtonProps) {
  const { status, name } = item.properties
  if (!status) return null
  return (
    <ActionButton
      className="oim-ul-status-pylon"
      title={t('userlayers.status.go-to-pylon', 'Go to this pylon')}
      onClick={onGo}
    >
      <StatusBadge state={status.state} marks={status} size={BADGE_SIZE} />
      <span>
        <strong>{name ?? t('userlayers.status.pylon', 'Pylon')}</strong>
        {`: ${statusWords(status)} · ${layer.name} · ${seenWords(status)}`}
      </span>
    </ActionButton>
  )
}
