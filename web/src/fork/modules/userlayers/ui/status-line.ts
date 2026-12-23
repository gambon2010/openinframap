// Fork: a power line's details say what's wrong at its pylons (model/status.ts), layer
// by layer, each one a click away: a line has no status of its own.
import type { Map } from 'maplibre-gl'
import { el } from 'redom'
import { t } from '../../../core/i18n.ts'
import { geometryCentre } from '../map/geometry.ts'
import { badge } from '../map/status-badge.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { pylonStatuses, seenWords, statusWords } from '../model/status.ts'
import type { Store } from '../state/store.ts'
import { layerOrder, sortLayers } from './outliner/order.ts'

// Close enough to tell a pylon from the next.
const PYLON_ZOOM = 16

/** The layers the map shows, in the list's order. */
export function shownLayers(store: Store): UserLayer[] {
  const layers = [...store.layers.values()].filter((layer) => !store.hidden.has(layer.id))
  return sortLayers(layers, layerOrder([...store.layers.values()], store.personal))
}

export class LinePylons {
  readonly el = el('section.oim-ul-status')

  /** `way`: the OpenStreetMap way clicked. */
  constructor(
    private readonly c: { map: Map; store: Store },
    private readonly way: number
  ) {
    this.draw()
  }

  draw() {
    const { store } = this.c
    this.el.hidden = !store.view.live
    const found = shownLayers(store).flatMap((layer) =>
      pylonStatuses(layer, this.way).map((item) => this.pylon(layer, item))
    )
    this.el.replaceChildren(
      el('h4', t('userlayers.status.title', 'Status in My layers')),
      ...found,
      el(
        'p.oim-ul-hint',
        t('userlayers.status.line-hint', 'To say where the line is damaged, click the pylon and mark it.')
      )
    )
  }

  /** "Tower 48: Destroyed · Ours · seen 2 h ago"; clicked, the map goes there. */
  private pylon(layer: UserLayer, item: UserFeature): HTMLElement {
    const status = item.properties.status!
    const name = item.properties.name ?? t('userlayers.status.pylon', 'Pylon')
    const button = el(
      'button.oim-ul-button.oim-ul-status-pylon',
      { type: 'button', title: t('userlayers.status.go-to-pylon', 'Go to this pylon') },
      badge(status.state, status, 18),
      el('span', el('strong', name), `: ${statusWords(status)} · ${layer.name} · ${seenWords(status)}`)
    ) as HTMLButtonElement
    button.onclick = () => {
      const { map } = this.c
      map.flyTo({ center: geometryCentre(item.geometry), zoom: Math.max(map.getZoom(), PYLON_ZOOM) })
    }
    return button
  }
}
