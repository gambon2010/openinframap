// Fork: the "Status" section of a map feature's details (docs/plans/statuses.md): what
// your layer says of it, set and changed there, and what the other layers shown say.
// Goes into the layer new items go into; sent with Save, like any item.
import { type RefObject, useRef, useState } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { buildingId, buildingNames, copiedBuildingName, isBuildingLayer } from '../../../core/buildings.ts'
import type { Changing } from '../../../core/changes.ts'
import { t } from '../../../core/i18n.ts'
import { addDetailsExtra } from '../../../ui/details.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { useLoaded } from '../../../ui/react/use-loaded.ts'
import { pylonOf, statusSubject, wholeShape } from '../map/map-feature.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { seenWords, statusIn, statusWords, statusesIn, subjectKey } from '../model/status.ts'
import type { FeatureStatus, StatusState, StatusSubject } from '../model/status.types.ts'
import type { Store } from '../state/store.ts'
import { ActionButton } from './buttons.tsx'
import { FormRow, NoteField, type Option, Select } from './editor/controls.tsx'
import { StateChips, type StatusChanges, StatusRows, newState } from './status-form.tsx'
import { LinePylons, shownLayers } from './status-line.tsx'
import type { Workspace } from './workspace.tsx'

/** Whether the map shows the statuses (the Data layers panel's "Statuses"). */
export interface StatusDisplay extends Changing {
  shown: () => boolean
  show: () => void
}

interface StatusContext {
  ws: Workspace
  display: StatusDisplay
  /** What a status on a feature is about (null: it can't have one). */
  subjectOf: (feature: MapGeoJSONFeature) => Promise<StatusSubject | null>
}

// The tile layer of OpenStreetMap's power lines.
const POWER_LINE_LAYER = 'power_line'

/** Adds the section to the details: under what the feature is, above its circuits and
 * the like (often long). */
export function connectStatusDetails(ws: Workspace, display: StatusDisplay) {
  const context: StatusContext = { ws, display, subjectOf: (feature) => statusSubject(ws.map, feature) }
  addDetailsExtra('under-rows', ({ feature }) =>
    feature.sourceLayer === POWER_LINE_LAYER ? (
      <LinePylons map={ws.map} store={ws.store} way={Number(feature.properties.osm_id)} />
    ) : (
      <FeatureStatuses context={context} feature={feature} />
    )
  )
}

interface FeatureStatusesProps {
  context: StatusContext
  feature: MapGeoJSONFeature
}

function FeatureStatuses({ context, feature }: FeatureStatusesProps) {
  const about = useLoaded(context.subjectOf, feature)
  return about && <StatusSection context={context} feature={feature} about={about} />
}

function StatusSection({ context, feature, about }: FeatureStatusesProps & { about: StatusSubject }) {
  const { ws, display } = context
  const { store } = ws
  useChanges(ws)
  const section = useRef<HTMLElement>(null)
  const layer = targetLayer(store)
  const key = subjectKey(about)
  const mine = layer && statusIn(layer, key)
  const status = mine?.properties.status
  const { adding, pick } = useStatePicked({ ws, feature, about, section })
  if (!store.view.live) return null
  return (
    <section className="oim-ul-status" ref={section}>
      <h4>{t('userlayers.status.title', 'Status in My layers')}</h4>
      <fieldset className="oim-slot" disabled={Boolean(mine?.properties.locked)}>
        <StateChips current={status?.state ?? adding ?? undefined} onPick={pick} />
      </fieldset>
      <div className="oim-ul-form">
        {layer && mine && status && <OwnRows store={store} layer={layer} mine={mine} status={status} />}
        {layer && <LayerRow store={store} layer={layer} />}
      </div>
      {otherStatuses(store, layer, key).map((other) => (
        <OtherLine key={other.layer.id} {...other} />
      ))}
      <Hints ws={ws} display={display} />
    </section>
  )
}

/** The layers a status can go into now. */
function openLayers(store: Store): UserLayer[] {
  return [...store.layers.values()].filter((layer) => store.view.canEdit(layer))
}

/** The layer it goes into: the active one, else the first that can be changed (none:
 * one is made with the first status, as for any item: Tools.activeLayer). */
function targetLayer(store: Store): UserLayer | undefined {
  const open = openLayers(store)
  return open.find((layer) => layer.id === store.activeLayer) ?? open[0]
}

interface NewStatus {
  ws: Workspace
  feature: MapGeoJSONFeature
  about: StatusSubject
  /** The section, among the details that name the feature. */
  section: RefObject<HTMLElement | null>
}

/** A state clicked: the status made or changed, or taken off (null). `adding`: a first
 * status being put in, its state lit at once (its shape is asked from the backend). */
function useStatePicked(status: NewStatus) {
  const { ws, about } = status
  const { store } = ws
  const [adding, setAdding] = useState<StatusState | null>(null)
  const add = async (state: StatusState) => {
    setAdding(state)
    try {
      await addStatus(status, state)
    } finally {
      setAdding(null)
    }
  }
  const pick = (state: StatusState | null) => {
    const layer = targetLayer(store)
    const key = subjectKey(about)
    const mine = layer && statusIn(layer, key)
    if (layer && mine) {
      if (state) changeStatus(store, layer, mine, newState(state))
      else store.deleteFeatures(statusesIn(layer, key).map((item) => item.id))
    } else if (state && !adding) void add(state)
  }
  return { adding, pick }
}

function changeStatus(store: Store, layer: UserLayer, mine: UserFeature, changes: StatusChanges) {
  const status = { ...mine.properties.status, ...changes } as FeatureStatus
  store.updateFeature(layer.id, { ...mine, properties: { ...mine.properties, status } })
}

async function addStatus({ ws, feature, about, section }: NewStatus, state: StatusState) {
  const details = section.current?.closest('.oim-popup-content')
  const title = details?.querySelector('.oim-popup-header h3')?.textContent?.trim()
  const [geometry, called, pylon] = await Promise.all([
    wholeShape(ws.map, feature),
    nameOf(feature, title),
    pylonOf(feature)
  ])
  const name = pylon?.number ? `${called} ${pylon.number}` : called
  ws.store.addFeature(ws.tools.activeLayer(), geometry, {
    kind: 'status',
    ...(name ? { name } : {}),
    status: {
      state,
      seen_at: new Date().toISOString(),
      about,
      ...(pylon?.lines.length ? { lines: pylon.lines } : {})
    }
  })
}

/** What it's called: a building's name and number, else its details' title. */
async function nameOf(feature: MapGeoJSONFeature, title: string | undefined): Promise<string | undefined> {
  if (!isBuildingLayer(feature.layer.id) || buildingId(feature) === undefined) return title
  return copiedBuildingName(await buildingNames(feature)) ?? title
}

interface OwnRowsProps {
  store: Store
  layer: UserLayer
  mine: UserFeature
  status: FeatureStatus
}

/** The status in your layer: confirmed, seen at, notes. */
function OwnRows({ store, layer, mine, status }: OwnRowsProps) {
  const setNotes = (notes: string) =>
    store.updateFeature(layer.id, {
      ...mine,
      properties: { ...mine.properties, notes: notes || undefined }
    })
  return (
    <fieldset className="oim-slot" disabled={Boolean(mine.properties.locked)}>
      <StatusRows status={status} onChange={(changes) => changeStatus(store, layer, mine, changes)} />
      <FormRow label={t('userlayers.notes', 'Notes')}>
        <NoteField value={mine.properties.notes ?? ''} onChange={setNotes} field="status-note" />
      </FormRow>
    </fieldset>
  )
}

function LayerRow({ store, layer }: { store: Store; layer: UserLayer }) {
  return (
    <FormRow
      label={t('userlayers.status.layer', 'In layer')}
      help={t('userlayers.status.layer-help', 'The layer whose status this is: also where new items go')}
    >
      <Select
        options={openLayers(store).map((each): Option => [each.id, each.name])}
        value={layer.id}
        onChange={(id) => store.setActive(id)}
        field="status-layer"
      />
    </FormRow>
  )
}

interface OtherStatus {
  layer: UserLayer
  status: FeatureStatus
  notes?: string
}

/** What the other layers shown say of it, in the list's order. */
function otherStatuses(store: Store, target: UserLayer | undefined, key: string): OtherStatus[] {
  return shownLayers(store)
    .filter((layer) => layer !== target)
    .flatMap((layer) => {
      const { status, notes } = statusIn(layer, key)?.properties ?? {}
      return status ? [{ layer, status, notes }] : []
    })
}

/** "Red side: Destroyed, not confirmed · seen 2 h ago". */
function OtherLine({ layer, status, notes }: OtherStatus) {
  return (
    <p className="oim-ul-status-other" title={notes}>
      <strong>{layer.name}</strong>
      {`: ${statusWords(status)} · ${seenWords(status)}`}
    </p>
  )
}

/** That the map doesn't show the statuses; that it isn't saved, when My layers' Save
 * isn't on screen. */
function Hints({ ws, display }: { ws: Workspace; display: StatusDisplay }) {
  useChanges(display)
  const unsaved = ws.store.unsavedCount > 0 && !ws.isOpen
  return (
    <>
      {!display.shown() && (
        <Hint
          text={t('userlayers.status.hidden', 'Statuses are hidden on the map.')}
          action={t('userlayers.status.show', 'Show')}
          onClick={() => display.show()}
        />
      )}
      {unsaved && (
        <Hint
          text={t('userlayers.status.unsaved', 'Not saved yet.')}
          action={t('userlayers.save', 'Save')}
          onClick={() => ws.save()}
        />
      )}
    </>
  )
}

function Hint({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <p className="oim-ul-hint oim-ul-status-hint">
      {text}
      <ActionButton onClick={onClick}>{action}</ActionButton>
    </p>
  )
}
