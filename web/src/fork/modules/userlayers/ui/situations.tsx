// Fork: situations in My layers' sidebar: a selector (live, a saved situation,
// save now as one, delete) and, while one is shown, a banner over the map with
// "Back to live". A situation is shown read-only (store.view).
import { useEffect } from 'react'
import { t, tn } from '../../../core/i18n.ts'
import { askForText, askToConfirm } from '../../../ui/ask.tsx'
import { situationLabel, situationPosition } from '../model/situations.ts'
import { createSituation, deleteSituation, listSituations } from '../state/api.ts'
import type { Situation } from '../state/api.types.ts'
import { ActionButton } from './buttons.tsx'
import type { Workspace } from './workspace.tsx'

/** The selector's lines that aren't a situation. */
const LIVE = 'live'
const SAVE = 'save'
const DELETE = 'delete'

export class Situations {
  list: Situation[] = []
  private asked = false

  constructor(private readonly ws: Workspace) {}

  get viewing(): Situation | null {
    return this.ws.store.view.situation
  }

  /** The situations there are, asked once. */
  loadOnce() {
    if (this.asked) return
    this.asked = true
    void this.load()
  }

  private async load() {
    try {
      this.list = await listSituations()
    } catch {
      // Out of reach: none offered.
      this.list = []
    }
    this.ws.update()
  }

  /** A line of the selector chosen. */
  async choose(value: string) {
    if (value === LIVE) this.backToLive()
    else if (value === SAVE) await this.saveNow()
    else if (value === DELETE) await this.deleteViewed()
    else {
      const situation = this.list.find((s) => String(s.id) === value)
      if (situation) await this.view(situation)
    }
  }

  private async saveNow() {
    const { store } = this.ws
    const name = await askForText(
      t('userlayers.situation-save', 'Save situation'),
      t('userlayers.situation-name', 'Name of the situation'),
      t('userlayers.situation-default', 'Situation {{date}}', { date: new Date().toLocaleString() }),
      t('userlayers.save', 'Save')
    )
    if (!name) return
    // A situation is made of what was sent: a draft is offered to be, the rest goes.
    const inDraft = this.ws.sender.draft && store.unsavedCount > 0
    const included = !inDraft || (await askToPublishFirst(store.unsavedCount))
    await this.ws.run(t('userlayers.saving', 'Saving'), async () => {
      if (included && !(await this.ws.sender.publish()))
        throw new Error(this.ws.sender.trouble || t('userlayers.sending.offline', 'Offline'))
      // The layers shown on the map (saved ones: the server knows them).
      const shown = [...store.layers.values()]
        .filter((l) => !store.hidden.has(l.id) && l.access !== undefined)
        .map((l) => l.id)
      await createSituation(name, shown)
      await this.load()
    })
  }

  private async deleteViewed() {
    const { viewing } = this
    if (!viewing) return
    const sure = await askToConfirm(
      t('userlayers.delete-situation-title', 'Delete situation'),
      t(
        'userlayers.delete-situation-confirm',
        'Delete the situation "{{name}}"? (Your layers stay as they are.)',
        { name: viewing.name }
      ),
      t('userlayers.delete', 'Delete')
    )
    if (!sure) return
    this.backToLive()
    await this.ws.run(t('userlayers.deleting', 'Deleting'), async () => {
      await deleteSituation(viewing.id)
      await this.load()
    })
  }

  /** Show the layers as they were at a situation, read-only. */
  private async view(situation: Situation) {
    const { store, tools, renderer, playback, timeline } = this.ws
    // A draft stays as it is: they come back with "Back to live".
    if (store.view.mode === 'playback') timeline.close()
    this.ws.choice.close()
    await this.ws.run(t('userlayers.loading', 'Loading...'), async () => {
      await playback.load()
      playback.position = situationPosition(playback.changes, situation)
      const snapshot = playback.snapshot()
      tools.setTool({ mode: 'select' })
      tools.select(null)
      store.view.showSituation(situation, snapshot)
      this.ws.toolbox.closePicker()
      await renderer.render(snapshot, new Set())
    })
  }

  backToLive() {
    if (!this.viewing) return
    const { store, renderer } = this.ws
    store.view.goLive()
    void renderer.render(store.layers, store.hidden)
    this.ws.update()
  }
}

function askToPublishFirst(pending: number): Promise<boolean> {
  return askToConfirm(
    t('userlayers.situation-save', 'Save situation'),
    tn(
      'userlayers.situation-include-draft',
      'Publish the change in your draft first, so it is in the situation?',
      'Publish the {{count}} changes in your draft first, so they are in the situation?',
      pending
    ),
    t('userlayers.publish-first', 'Publish first'),
    t('userlayers.leave-out', 'Leave out')
  )
}

/** The selector, in the sidebar's header. */
export function SituationChoice({ situations }: { situations: Situations }) {
  useEffect(() => situations.loadOnce(), [situations])
  const { viewing, list } = situations
  return (
    <div className="oim-ul-situation">
      <select
        title={t(
          'userlayers.situation-title',
          'A situation is a named moment: your layers as they were then'
        )}
        aria-label={t('userlayers.situation', 'Situation')}
        value={viewing ? String(viewing.id) : LIVE}
        onChange={(event) => void situations.choose(event.target.value)}
      >
        <option value={LIVE}>{t('userlayers.live', 'Live (now)')}</option>
        {list.map((situation) => (
          <option key={situation.id} value={String(situation.id)}>
            {situationLabel(situation)}
          </option>
        ))}
        <option value={SAVE}>{`+ ${t('userlayers.save-situation', 'Save now as a situation…')}`}</option>
        {viewing && (
          <option value={DELETE}>{t('userlayers.delete-situation', 'Delete this situation')}</option>
        )}
      </select>
    </div>
  )
}

/** "Viewing … · read-only · Back to live", over the map. */
export function SituationBanner({ situations }: { situations: Situations }) {
  const { viewing } = situations
  if (!viewing) return null
  // The label without the name, said first.
  const when = situationLabel(viewing).split(' · ').slice(1).join(' · ')
  return (
    <div className="oim-ul-banner" role="status">
      <span>
        👁 {t('userlayers.viewing', 'Viewing')} <strong>{viewing.name}</strong>
        {` (${when}) · ${t('userlayers.read-only', 'read-only')}`}
      </span>
      <ActionButton primary onClick={() => situations.backToLive()}>
        {t('userlayers.back-to-live', 'Back to live')}
      </ActionButton>
    </div>
  )
}
