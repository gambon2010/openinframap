// Fork: a map feature's note in its details (status-details.tsx): what your layer says of
// it, written and changed there, and the notes of the other layers shown. Goes into the
// layer new items go into; sent like any item.
import { t } from '../../../core/i18n.ts'
import { FormRow, NoteField } from '../../../ui/form.tsx'
import type { Thing } from '../map/tools/pick-things.ts'
import type { UserLayer } from '../model/model.ts'
import { noteIn, notesIn } from '../model/notes.ts'
import { subjectKey } from '../model/status.ts'
import type { Store } from '../state/store.ts'
import { shownLayers } from './status-line.tsx'
import { type StatusContext, describeThing, targetLayer } from './status-set.ts'

interface NoteRowProps {
  context: StatusContext
  thing: Thing
}

export function NoteRow({ context, thing }: NoteRowProps) {
  const layer = targetLayer(context.ws.store)
  const mine = layer && noteIn(layer, subjectKey(thing.about))
  return (
    <fieldset className="oim-slot" disabled={Boolean(mine?.properties.locked)}>
      <FormRow
        label={t('userlayers.note.label', 'Note')}
        help={t('userlayers.note.help', 'What you want to remember of it; emptied, the note goes')}
      >
        <NoteField
          value={mine?.properties.notes ?? ''}
          onChange={(text) => void writeNote(context, thing, text)}
          field="feature-note"
        />
      </FormRow>
    </fieldset>
  )
}

/** The note as written: changed, made with its first words, gone once emptied. */
export async function writeNote(context: StatusContext, thing: Thing, text: string) {
  const { store, tools } = context.ws
  const key = subjectKey(thing.about)
  const layer = targetLayer(store)
  const existing = layer ? notesIn(layer, key) : []
  if (!text) {
    store.deleteFeatures(existing.map((item) => item.id))
    return
  }
  if (layer && existing.length) {
    const [item] = existing
    store.updateFeature(layer.id, { ...item, properties: { ...item.properties, notes: text } })
    return
  }
  const layerId = tools.activeLayer()
  const { geometry, name } = await describeThing(context, thing)
  const now = store.layers.get(layerId)
  // Deleted or locked while the backend answered.
  if (!now || !store.view.canEdit(now)) return
  store.addFeature(layerId, geometry, { kind: 'note', name, about: thing.about, notes: text })
}

interface OtherNotesProps {
  store: Store
  /** The layer whose note is in the form. */
  target: UserLayer | undefined
  about: Thing['about']
}

/** "Red side: the gate is on the north side", for each other layer shown. */
export function OtherNotes({ store, target, about }: OtherNotesProps) {
  const key = subjectKey(about)
  return shownLayers(store)
    .filter((layer) => layer !== target)
    .flatMap((layer) => notesIn(layer, key).map((item) => ({ layer, item })))
    .map(({ layer, item }) => (
      <p key={item.id} className="oim-ul-status-other oim-ul-note-other">
        <strong>{layer.name}</strong>
        {`: ${item.properties.notes ?? ''}`}
      </p>
    ))
}
