// Fork: the status tool's card, in the left panel while the tool is in hand: what's
// picked on the map (map/tools/pick-things.ts), by kind, and one status for all of it
// (docs/plans/archive/statuses.md, step 3). Shift + click on a thing of the map starts it too.
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t, tn } from '../../../core/i18n.ts'
import { onFeatureShown } from '../../../ui/details.tsx'
import { leftColumn } from '../../../ui/left-column.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { type Thing, pickFeatures } from '../map/tools/pick-things.ts'
import type { UserFeature } from '../model/model.ts'
import type { FeatureStatus } from '../model/status.types.ts'
import { ActionButton } from './buttons.tsx'
import { CardHeader } from './editor/sections.tsx'
import { StateChips, StatusRows } from './status-form.tsx'
import { Hints, LayerRow } from './status-rows.tsx'
import {
  type StatusContext,
  type TitleOf,
  changeStatuses,
  removeStatuses,
  statusItems,
  targetLayer,
  useStatePicked
} from './status-set.ts'

/** The card follows the tool: there while it's in hand, what's picked lit on the map. */
export function connectStatusPicks(context: StatusContext) {
  const { tools, toolbox } = context.ws
  const { details, highlight } = leftColumn
  let shown = false
  const isOn = () => tools.tool.mode === 'status'
  tools.onChange(() => {
    if (isOn() === shown) return
    shown = isOn()
    if (!shown) {
      details.close()
      return
    }
    details.show(<PicksCard context={context} />, () => {
      // Closed (×, Esc), or something else shown in its place: the tool is put down.
      highlight.clear()
      if (isOn()) tools.setTool({ mode: 'select' })
    })
  })
  tools.picked.onChange(() => {
    if (isOn()) highlight.showAll(tools.picked.all().map(({ feature }) => feature))
  })
  startOnShiftClick(() => toolbox.choose('status'), tools)
}

/** Shift + click with no tool: the tool started on it, and on the thing whose details
 * are open (clicked first, as when selecting several anywhere). */
function startOnShiftClick(start: () => void, tools: StatusContext['ws']['tools']) {
  let open: MapGeoJSONFeature | null = null
  onFeatureShown((feature) => (open = feature))
  leftColumn.highlight.onClear(() => (open = null))
  tools.shiftClicked = (clicked) => {
    const features = open ? [open, clicked] : [clicked]
    start()
    void pickFeatures(tools, features)
  }
}

export function PicksCard({ context }: { context: StatusContext }) {
  const { ws } = context
  const { store, tools } = ws
  useChanges(ws)
  useChanges(tools.picked)
  const things = tools.picked.all()
  const layer = targetLayer(store)
  const items = statusItems(layer, things)
  const { setting, pick } = useStatePicked(context, things)
  const common = items.length === things.length ? commonStatus(items) : undefined
  return (
    <div className="oim-popup-content oim-ul-editor oim-ul-picks">
      <CardHeader
        title={pickedTitle(things.length)}
        under={t('userlayers.status.picks-hint', 'One status for all of them')}
      />
      <Kinds things={things} titleOf={context.titleOf} onRemove={(those) => tools.picked.remove(those)} />
      <fieldset className="oim-slot" disabled={!things.length || Boolean(setting)}>
        <StateChips current={setting ?? common?.state} onPick={pick} />
      </fieldset>
      <div className="oim-ul-form">
        {common && (
          <StatusRows status={common} onChange={(changes) => changeStatuses(store, things, changes)} />
        )}
        {layer && <LayerRow store={store} layer={layer} />}
      </div>
      <Hints context={context} />
      <div className="oim-ul-card-footer">
        <ActionButton disabled={!items.length} onClick={() => removeStatuses(store, things)}>
          {t('userlayers.status.remove', 'Remove their status')}
        </ActionButton>
        <ActionButton primary onClick={() => tools.setTool({ mode: 'select' })}>
          {t('userlayers.clear-selection', 'Done')}
        </ActionButton>
      </div>
    </div>
  )
}

function pickedTitle(count: number): string {
  if (!count) return t('userlayers.status.none-picked', 'Nothing picked yet')
  return tn('userlayers.status.picked', '1 thing picked', '{{count}} things picked', count)
}

/** What all these statuses say, for the form; undefined when their states differ. */
function commonStatus(items: UserFeature[]): FeatureStatus | undefined {
  const statuses = items.flatMap((item) => item.properties.status ?? [])
  const [first] = statuses
  if (!first || statuses.some(({ state }) => state !== first.state)) return undefined
  return { ...first, unconfirmed: statuses.every(({ unconfirmed }) => unconfirmed) }
}

interface KindsProps {
  things: Thing[]
  titleOf: TitleOf
  onRemove: (things: Thing[]) => void
}

/** What's picked, a chip per kind ("Power tower · 12 ×"): clicked, that kind is taken out. */
function Kinds({ things, titleOf, onRemove }: KindsProps) {
  const kinds = new Map<string, Thing[]>()
  for (const thing of things) {
    const kind = kindOf(thing.feature, titleOf)
    kinds.set(kind, [...(kinds.get(kind) ?? []), thing])
  }
  return (
    <div className="oim-chips">
      {[...kinds].map(([kind, those]) => (
        <button
          key={kind}
          type="button"
          className="oim-chip"
          title={t('userlayers.status.take-out', 'Take these out')}
          onClick={() => onRemove(those)}
        >
          {`${kind} · ${those.length} ×`}
        </button>
      ))}
    </div>
  )
}

const NAME_PROPERTY = /^name(_|$)/

/** What it is, whatever its name: its title were it unnamed. */
function kindOf({ layer, properties }: MapGeoJSONFeature, titleOf: TitleOf): string {
  const unnamed = Object.entries(properties).filter(([key]) => !NAME_PROPERTY.test(key))
  return titleOf({ layer, properties: Object.fromEntries(unnamed) })
}
