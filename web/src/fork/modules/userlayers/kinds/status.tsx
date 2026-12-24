// Fork: a status on a map feature (model/status.ts): the feature's shape and what's
// said of it. Drawn by the status layers (map/status-layers.ts), not with the layer's
// items; it stays on its feature, one per feature in a layer (no copies of it).
import { t } from '../../../core/i18n.ts'
import { statusWords } from '../model/status.ts'
import type { FeatureStatus } from '../model/status.types.ts'
import { StatusBadge } from '../ui/status-badge.tsx'
import { StateChips, type StatusChanges, StatusRows, newState } from '../ui/status-form.tsx'
import { LIST_ICON, ToolIcon } from '../ui/tool-icons.tsx'
import type { ItemKind } from './types.ts'

const name = () => t('userlayers.what.status', 'Status')

export const status: ItemKind = {
  id: 'status',
  noun: () => t('userlayers.kind.status', 'status'),
  what: ({ properties: p }) => (p.status ? statusWords(p.status) : name()),
  drawn: 'status',
  thumbnail: ({ properties: { status: said } }) =>
    said ? <StatusBadge state={said.state} marks={said} /> : <ToolIcon id="marker" size={LIST_ICON} />,
  movable: false,
  single: true,
  card: ({ properties: { status: said } }, update) =>
    said && <StatusCard status={said} onChange={(changes) => update({ status: { ...said, ...changes } })} />
}

interface StatusCardProps {
  status: FeatureStatus
  onChange: (changes: StatusChanges) => void
}

function StatusCard({ status: said, onChange }: StatusCardProps) {
  return (
    <>
      {/* The lit one clicked: nothing (a status without a state is a deleted one: Delete). */}
      <StateChips current={said.state} onPick={(state) => state && onChange(newState(state))} />
      <div className="oim-ul-form">
        <StatusRows status={said} onChange={onChange} />
      </div>
    </>
  )
}
