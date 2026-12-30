// Fork: what setting a status shows around its form, for one thing (status-details.tsx)
// or several (status-picks.tsx): the layer it goes into, and that the statuses or notes are
// hidden or still in your draft.
import { t } from '../../../core/i18n.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { UserLayer } from '../model/model.ts'
import type { Store } from '../state/store.ts'
import { ActionButton } from './buttons.tsx'
import { FormRow, type Option, Select } from '../../../ui/form.tsx'
import { type MarkDisplay, type StatusContext, openLayers } from './status-set.ts'

export function LayerRow({ store, layer }: { store: Store; layer: UserLayer }) {
  return (
    <FormRow
      label={t('userlayers.status.layer', 'In layer')}
      help={t('userlayers.status.layer-help', 'The layer these are in: also where new items go')}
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

/** That the map doesn't show the statuses; that it's in your draft, when My layers'
 * Publish isn't on screen. */
export function Hints({ context: { ws, display } }: { context: StatusContext }) {
  useChanges(display)
  const inDraft = ws.canPublish() && !ws.isOpen
  return (
    <>
      {!display.shown() && (
        <Hint
          text={t('userlayers.status.hidden', 'Statuses are hidden on the map.')}
          action={t('userlayers.status.show', 'Show')}
          onClick={() => display.show()}
        />
      )}
      {inDraft && (
        <Hint
          text={t('userlayers.status.in-draft', 'In your draft: only you see it.')}
          action={t('userlayers.publish', 'Publish')}
          onClick={() => void ws.publish()}
        />
      )}
    </>
  )
}

/** That the map doesn't show the notes. */
export function NotesHidden({ display }: { display: MarkDisplay }) {
  useChanges(display)
  if (display.shown()) return null
  return (
    <Hint
      text={t('userlayers.note.hidden', 'Notes are hidden on the map.')}
      action={t('userlayers.status.show', 'Show')}
      onClick={() => display.show()}
    />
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
