// Fork: the "Status and note" section of a map feature's details
// (docs/plans/archive/statuses.md; the note: note-row.tsx): what your layer says of it,
// set and changed there, and what the other layers shown say.
// Goes into the layer new items go into; sent like any item.
import { useMemo } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../../core/i18n.ts'
import { addDetailsExtra } from '../../../ui/details.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { useLoaded } from '../../../ui/react/use-loaded.ts'
import { featureSubject } from '../map/map-feature.ts'
import type { Thing } from '../map/tools/pick-things.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { noteIn } from '../model/notes.ts'
import { seenWords, statusIn, statusWords, subjectKey } from '../model/status.ts'
import type { FeatureStatus, FeatureSubject } from '../model/status.types.ts'
import type { Store } from '../state/store.ts'
import { FormRow, NoteField } from '../../../ui/form.tsx'
import { NoteRow, OtherNotes } from './note-row.tsx'
import { StateChips, StatusRows } from './status-form.tsx'
import { LinePylons, shownLayers } from './status-line.tsx'
import { Hints, LayerRow, NotesHidden } from './status-rows.tsx'
import { type StatusContext, changeStatuses, targetLayer, useStatePicked } from './status-set.ts'

/** What a status on a feature is about (null: it can't have one). */
type SubjectOf = (feature: MapGeoJSONFeature) => Promise<FeatureSubject | null>

// The tile layer of OpenStreetMap's power lines.
const POWER_LINE_LAYER = 'power_line'

/** Adds the section to the details: under what the feature is, above its circuits and
 * the like (often long). */
export function connectStatusDetails(context: StatusContext) {
  const { map, store } = context.ws
  const subjectOf: SubjectOf = (feature) => featureSubject(map, feature)
  addDetailsExtra('under-rows', ({ feature }) =>
    feature.sourceLayer === POWER_LINE_LAYER ? (
      <LinePylons map={map} store={store} way={Number(feature.properties.osm_id)} />
    ) : (
      <FeatureStatuses context={context} subjectOf={subjectOf} feature={feature} />
    )
  )
}

interface FeatureStatusesProps {
  context: StatusContext
  subjectOf: SubjectOf
  feature: MapGeoJSONFeature
}

function FeatureStatuses({ context, subjectOf, feature }: FeatureStatusesProps) {
  const about = useLoaded(subjectOf, feature)
  const thing = useMemo(() => about && { about, feature }, [about, feature])
  return thing && <StatusSection context={context} thing={thing} />
}

function StatusSection({ context, thing }: { context: StatusContext; thing: Thing }) {
  const { store } = context.ws
  useChanges(context.ws)
  const layer = targetLayer(store)
  const key = subjectKey(thing.about)
  const mine = layer && statusIn(layer, key)
  const status = mine?.properties.status
  const { setting, pick } = useStatePicked(context, [thing])
  if (!store.view.live) return null
  return (
    <section className="oim-ul-status">
      <h4>{t('userlayers.status.title-with-note', 'Status and note in My layers')}</h4>
      <fieldset className="oim-slot" disabled={Boolean(mine?.properties.locked)}>
        <StateChips current={setting ?? status?.state} onPick={pick} />
      </fieldset>
      <div className="oim-form">
        {layer && mine && status && (
          <OwnRows store={store} layer={layer} thing={thing} mine={mine} status={status} />
        )}
        <NoteRow context={context} thing={thing} />
        {layer && <LayerRow store={store} layer={layer} />}
      </div>
      {otherStatuses(store, layer, key).map((other) => (
        <OtherLine key={other.layer.id} {...other} />
      ))}
      <OtherNotes store={store} target={layer} about={thing.about} />
      <Hints context={context} />
      {layer && noteIn(layer, key) && <NotesHidden display={context.noteDisplay} />}
    </section>
  )
}

interface OwnRowsProps {
  store: Store
  layer: UserLayer
  thing: Thing
  mine: UserFeature
  status: FeatureStatus
}

/** The status in your layer: confirmed, seen at, notes. */
function OwnRows({ store, layer, thing, mine, status }: OwnRowsProps) {
  const setNotes = (notes: string) =>
    store.updateFeature(layer.id, {
      ...mine,
      properties: { ...mine.properties, notes: notes || undefined }
    })
  return (
    <fieldset className="oim-slot" disabled={Boolean(mine.properties.locked)}>
      <StatusRows status={status} onChange={(changes) => changeStatuses(store, [thing], changes)} />
      <FormRow label={t('userlayers.status.notes', 'About the status')}>
        <NoteField value={mine.properties.notes ?? ''} onChange={setNotes} field="status-note" />
      </FormRow>
    </fieldset>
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
