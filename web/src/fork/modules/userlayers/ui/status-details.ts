// Fork: the "Status" section of a map feature's details (docs/plans/statuses.md): what
// your layer says of it, set and changed there, and what the other layers shown say.
// Goes into the layer new items go into; sent with Save, like any item.
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { el } from 'redom'
import { t } from '../../../core/i18n.ts'
import { buildingId, buildingNames, copiedBuildingName, isBuildingLayer } from '../../../core/buildings.ts'
import { addDetailsExtra } from '../../../ui/details.ts'
import { pylonOf, statusSubject, wholeShape } from '../map/map-feature.ts'
import type { Tools } from '../map/tools.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { seenWords, statusIn, statusesIn, statusWords, subjectKey } from '../model/status.ts'
import type { FeatureStatus, StatusState, StatusSubject } from '../model/status.types.ts'
import type { Store } from '../state/store.ts'
import { formRow, select } from './editor/controls.ts'
import { LinePylons, shownLayers } from './status-line.ts'
import { newState, stateChips, statusRows, type StatusChanges } from './status-form.ts'

/** Whether the map shows the statuses (the Data layers panel's "Statuses"). */
export interface StatusDisplay {
  shown(): boolean
  show(): void
}

export interface StatusDetailsContext {
  map: Map
  store: Store
  tools: Tools
  display: StatusDisplay
  /** My layers' Save, when its own button isn't on screen (null: it is). */
  save(): (() => void) | null
}

// The tile layer of OpenStreetMap's power lines.
const POWER_LINE_LAYER = 'power_line'

/** Adds the section to the details; returns what draws it again. */
export function connectStatusDetails(c: StatusDetailsContext): () => void {
  let section: StatusSection | LinePylons | undefined
  const show = (shown: StatusSection | LinePylons, content: HTMLElement) => {
    section = shown
    // Under what the feature is, above its circuits and the like (often long).
    const rows = content.querySelector('table.item_info')
    if (rows) rows.after(section.el)
    else content.append(section.el)
  }
  addDetailsExtra(async (feature, content) => {
    if (feature.sourceLayer === POWER_LINE_LAYER) {
      show(new LinePylons(c, Number(feature.properties.osm_id)), content)
      return
    }
    const about = await statusSubject(c.map, feature)
    // Other details opened meanwhile.
    if (!about || !content.isConnected) return
    show(new StatusSection(c, feature, about, content), content)
  })
  const redraw = () => section?.el.isConnected && section.draw()
  c.store.onChange(redraw)
  return redraw
}

class StatusSection {
  readonly el = el('section.oim-ul-status')
  private readonly key: string
  // What it was last drawn from, so typing isn't interrupted by what doesn't matter here.
  private drawnFrom = ''
  // A first status being put in (its state lit at once): its shape is asked from the backend.
  private adding: StatusState | null = null

  constructor(
    private readonly c: StatusDetailsContext,
    private readonly feature: MapGeoJSONFeature,
    private readonly about: StatusSubject,
    private readonly content: HTMLElement
  ) {
    this.key = subjectKey(about)
    this.draw()
  }

  draw() {
    const { store, display } = this.c
    this.el.hidden = !store.view.live
    const layer = this.targetLayer()
    const mine = layer && statusIn(layer, this.key)
    const others = this.otherStatuses(layer)
    const save = store.unsavedCount > 0 ? this.c.save() : null
    const from = JSON.stringify([
      layer?.id,
      this.adding,
      this.openLayers().map((l) => [l.id, l.name]),
      mine,
      others.map((o) => [o.layer.name, o.status]),
      display.shown(),
      Boolean(save)
    ])
    if (from === this.drawnFrom) return
    this.drawnFrom = from
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.field
    this.el.replaceChildren(
      el('h4', t('userlayers.status.title', 'Status in My layers')),
      stateChips(
        mine?.properties.status?.state ?? this.adding ?? undefined,
        (state) => void this.setState(state)
      ),
      el('.oim-ul-form', ...this.rows(layer, mine)),
      ...others.map(otherLine),
      ...this.hints(save)
    )
    if (mine?.properties.locked) this.disable()
    if (focused) this.el.querySelector<HTMLElement>(`[data-field="${CSS.escape(focused)}"]`)?.focus()
  }

  /** The layers a status can go into now. */
  private openLayers(): UserLayer[] {
    const { store } = this.c
    return [...store.layers.values()].filter((l) => store.view.canEdit(l))
  }

  /** The layer it goes into: the active one, else the first that can be changed (none:
   * one is made with the first status, as for any item: Tools.activeLayer). */
  private targetLayer(): UserLayer | undefined {
    const open = this.openLayers()
    return open.find((l) => l.id === this.c.store.activeLayer) ?? open[0]
  }

  private rows(layer: UserLayer | undefined, mine: UserFeature | undefined): HTMLElement[] {
    const status = mine?.properties.status
    const own =
      layer && mine && status
        ? [...statusRows(status, (changes) => this.change(layer, mine, changes)), this.noteRow(layer, mine)]
        : []
    return layer ? [...own, this.layerRow(layer)] : own
  }

  private noteRow(layer: UserLayer, mine: UserFeature): HTMLElement {
    const note = el('textarea', mine.properties.notes ?? '', {
      rows: 2,
      'data-field': 'status-note'
    }) as HTMLTextAreaElement
    note.onchange = () =>
      this.c.store.updateFeature(layer.id, {
        ...mine,
        properties: { ...mine.properties, notes: note.value.trim() || undefined }
      })
    return formRow(t('userlayers.notes', 'Notes'), note)
  }

  private layerRow(layer: UserLayer): HTMLElement {
    const choice = select(
      this.openLayers().map((l): [string, string] => [l.id, l.name]),
      layer.id,
      (id) => this.c.store.setActive(id),
      'status-layer'
    )
    return formRow(
      t('userlayers.status.layer', 'In layer'),
      choice,
      undefined,
      t('userlayers.status.layer-help', 'The layer whose status this is: also where new items go')
    )
  }

  /** What the other layers shown say of it, in the list's order. */
  private otherStatuses(target: UserLayer | undefined): OtherStatus[] {
    const { store } = this.c
    const out: OtherStatus[] = []
    for (const layer of shownLayers(store)) {
      if (layer === target) continue
      const item = statusIn(layer, this.key)
      if (item?.properties.status)
        out.push({ layer, status: item.properties.status, notes: item.properties.notes })
    }
    return out
  }

  private hints(save: (() => void) | null): HTMLElement[] {
    const { display } = this.c
    const hints: HTMLElement[] = []
    if (!display.shown())
      hints.push(
        hint(
          t('userlayers.status.hidden', 'Statuses are hidden on the map.'),
          t('userlayers.status.show', 'Show'),
          () => {
            display.show()
            this.draw()
          }
        )
      )
    if (save)
      hints.push(hint(t('userlayers.status.unsaved', 'Not saved yet.'), t('userlayers.save', 'Save'), save))
    return hints
  }

  private disable() {
    this.el
      .querySelectorAll<HTMLButtonElement | HTMLInputElement>(
        '.oim-chip, input, textarea, .oim-ul-control button'
      )
      .forEach((control) => (control.disabled = true))
  }

  private change(layer: UserLayer, mine: UserFeature, changes: StatusChanges) {
    const status = { ...mine.properties.status, ...changes } as FeatureStatus
    this.c.store.updateFeature(layer.id, { ...mine, properties: { ...mine.properties, status } })
  }

  /** A state clicked: the status made or changed, or taken off (null). */
  private async setState(state: StatusState | null) {
    const layer = this.targetLayer()
    const mine = layer && statusIn(layer, this.key)
    if (layer && mine) {
      if (state) this.change(layer, mine, newState(state))
      else this.c.store.deleteFeatures(statusesIn(layer, this.key).map((item) => item.id))
    } else if (state && !this.adding) {
      this.adding = state
      this.draw()
      try {
        await this.add(state)
      } finally {
        this.adding = null
        this.draw()
      }
    }
  }

  private async add(state: StatusState) {
    const { map, store, tools } = this.c
    const [geometry, title, pylon] = await Promise.all([
      wholeShape(map, this.feature),
      this.name(),
      pylonOf(this.feature)
    ])
    const name = pylon?.number ? `${title} ${pylon.number}` : title
    const layerId = tools.activeLayer()
    store.addFeature(layerId, geometry, {
      kind: 'status',
      ...(name ? { name } : {}),
      status: {
        state,
        seen_at: new Date().toISOString(),
        about: this.about,
        ...(pylon?.lines.length ? { lines: pylon.lines } : {})
      }
    })
  }

  /** What it's called: a building's name and number, else its details' title. */
  private async name(): Promise<string | undefined> {
    const title = this.content.querySelector('.oim-popup-header h3')?.textContent?.trim()
    if (!isBuildingLayer(this.feature.layer.id) || buildingId(this.feature) === undefined) return title
    return copiedBuildingName(await buildingNames(this.feature)) ?? title
  }
}

interface OtherStatus {
  layer: UserLayer
  status: FeatureStatus
  notes?: string
}

/** "Red side: Destroyed, not confirmed · seen 2 h ago". */
function otherLine({ layer, status, notes }: OtherStatus): HTMLElement {
  return el(
    'p.oim-ul-status-other',
    { title: notes ?? '' },
    el('strong', layer.name),
    `: ${statusWords(status)} · ${seenWords(status)}`
  )
}

function hint(text: string, action: string, run: () => void): HTMLElement {
  const button = el('button.oim-ul-button', action, { type: 'button' }) as HTMLButtonElement
  button.onclick = run
  return el('p.oim-ul-hint.oim-ul-status-hint', text, button)
}
