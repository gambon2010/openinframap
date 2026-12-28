// Fork: situations, named moments of My layers' history: making one, going to it, renaming
// it; one removed is only put aside, and brought back from the list. They're flags on the
// bar of the past (timeline-bar.tsx); while one is shown, a banner over the map says so.
import { t } from '../../../core/i18n.ts'
import { askForText, tell } from '../../../ui/ask.tsx'
import type { MenuEntry, MenuItem } from '../../../ui/context-menu.tsx'
import { shortTime, situationTime } from '../model/situations.ts'
import { type NewSituation, changeSituation, createSituation, listSituations } from '../state/api.ts'
import type { Situation } from '../state/api.types.ts'
import { ActionButton } from './buttons.tsx'
import { allSaved } from './sending.tsx'
import type { Workspace } from './workspace.tsx'

type SituationChange = Parameters<typeof changeSituation>[1]

export class Situations {
  private list: Situation[] = []

  constructor(private readonly ws: Workspace) {}

  /** Those not put aside. */
  get shown(): Situation[] {
    return this.list.filter((situation) => !situation.removed_at)
  }

  /** The one on the map. */
  get viewing(): Situation | null {
    return this.ws.store.view.past?.situation ?? null
  }

  async load() {
    this.list = await listSituations()
  }

  /** Names the moment of the past being looked at, and shows it. */
  async nameThis() {
    const { store, playback, timeline } = this.ws
    const { past } = store.view
    if (!past) return
    const change_id = playback.changes[timeline.position - 1].id
    // What's named from a situation shows the items' dates as it does.
    const moment = past.situation?.moment ?? null
    const time = shortTime(playback.times[timeline.position - 1])
    const made = await this.make(time, { change_id, moment, layers: this.layersShown() })
    if (made) timeline.visit(made)
  }

  /** Names what there is now, at the moment of the items' dates being shown. */
  async nameNow() {
    const inDraft = t(
      'userlayers.situation-draft-first',
      'Publish or discard your draft first: a situation only has what was sent.'
    )
    if (!(await allSaved(this.ws, inDraft))) return
    const { moment } = this.ws.store.view
    const at = moment === null ? null : new Date(moment).toISOString()
    const made = await this.make(shortTime(moment ?? Date.now()), { moment: at, layers: this.layersShown() })
    if (!made) return
    const where = t('userlayers.situation-made', '"{{name}}" is kept: find it in the history (the clock).', {
      name: made.name
    })
    void tell(where)
  }

  private layersShown(): string[] {
    const { layers, hidden } = this.ws.store.shown
    return [...layers.keys()].filter((id) => !hidden.has(id))
  }

  /** Asks its name, `time` offered in it; null if it's not made. */
  private async make(time: string, situation: Omit<NewSituation, 'name'>): Promise<Situation | null> {
    if (!situation.layers.length) {
      void tell(t('userlayers.situation-no-layer', 'Show a layer first: a situation is made of those shown.'))
      return null
    }
    const name = await askForText(
      t('userlayers.situation-new', 'Name this moment'),
      t('userlayers.situation-name', 'Name of the situation'),
      t('userlayers.situation-default', 'Situation {{date}}', { date: time }),
      t('userlayers.save', 'Save')
    )
    if (!name) return null
    let made: Situation | null = null
    await this.ws.run(t('userlayers.saving', 'Saving'), async () => {
      made = await createSituation({ ...situation, name })
      await this.load()
    })
    return made
  }

  private async rename(situation: Situation) {
    const name = await askForText(
      t('userlayers.situation-rename', 'Rename the situation'),
      t('userlayers.situation-name', 'Name of the situation'),
      situation.name,
      t('userlayers.rename', 'Rename')
    )
    if (name && name !== situation.name) await this.change(situation, { name })
  }

  private async change(situation: Situation, change: SituationChange) {
    await this.ws.run(t('userlayers.saving', 'Saving'), async () => {
      const changed = await changeSituation(situation.id, change)
      this.list = this.list.map((each) => (each.id === changed.id ? changed : each))
      const { past } = this.ws.store.view
      if (past?.situation?.id === changed.id) past.situation = changed.removed_at ? null : changed
    })
  }

  /** What can be done with one: by its author, or an owner of its layers. */
  menuOf(situation: Situation): MenuItem[] {
    const disabled = !situation.may_change
    return [
      { heading: situation.name },
      { label: t('userlayers.rename-dots', 'Rename…'), disabled, run: () => void this.rename(situation) },
      {
        label: t('userlayers.situation-remove', 'Remove (it can be brought back)'),
        disabled,
        run: () => void this.change(situation, { removed: true })
      }
    ]
  }

  /** All of them, to go to; then those removed, to bring back. */
  menu(): MenuItem[] {
    const removed = this.list.filter((situation) => situation.removed_at)
    const items: MenuItem[] = this.shown.map((situation) => ({
      label: `${situation.name} · ${situationTime(situation)}`,
      run: () => this.ws.timeline.visit(situation)
    }))
    if (!items.length)
      items.push({ heading: t('userlayers.no-situation', 'None yet: go to a moment and name it') })
    if (removed.length)
      items.push('separator', {
        label: t('userlayers.removed-situations', 'Removed situations'),
        entries: removed.map((situation) => this.bringBackEntry(situation))
      })
    return items
  }

  private bringBackEntry(situation: Situation): MenuEntry {
    return {
      label: t('userlayers.bring-back', 'Bring back "{{name}}"', { name: situation.name }),
      disabled: !situation.may_change,
      run: () => void this.change(situation, { removed: false })
    }
  }
}

/** "Viewing … · read-only · Back to live", over the map. */
export function SituationBanner({ ws }: { ws: Workspace }) {
  const { viewing } = ws.situations
  if (!viewing) return null
  const dates =
    viewing.moment &&
    t('userlayers.items-dates-at', 'items’ dates at {{date}}', { date: shortTime(viewing.moment) })
  const when = [situationTime(viewing), dates].filter(Boolean).join(', ')
  return (
    <div className="oim-ul-banner" role="status">
      <span>
        👁 {t('userlayers.viewing', 'Viewing')} <strong>{viewing.name}</strong>
        {` (${when}) · ${t('userlayers.read-only', 'read-only')}`}
      </span>
      <ActionButton primary onClick={() => ws.timeline.close()}>
        {t('userlayers.back-to-live', 'Back to live')}
      </ActionButton>
    </div>
  )
}
