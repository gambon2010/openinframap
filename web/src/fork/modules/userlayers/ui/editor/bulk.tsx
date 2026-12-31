// Fork: the card for several selected items: what they are, and changes for all of them
// (those in a layer that can be changed).
import { t } from '../../../../core/i18n.ts'
import { kindOf } from '../../kinds/index.ts'
import type { UserFeature, UserLayer } from '../../model/model.ts'
import type { Period } from '../../model/period.ts'
import { identity, status, withIdentity, withStatus } from '../../model/sidc.ts'
import { CommonReachRow } from '../../radio/common-row.tsx'
import { ActionButton } from '../buttons.tsx'
import { statusOptions } from './choices.tsx'
import { FormRow, type Option, PromptSelect, Select } from '../../../../ui/form.tsx'
import { IdentityChoice } from './identity-choice.tsx'
import { PeriodRows } from './period-rows.tsx'
import { CardHeader } from './sections.tsx'
import type { BulkActions } from './types.ts'

interface BulkCardProps {
  items: { feature: UserFeature; layer: UserLayer }[]
  layers: UserLayer[]
  actions: BulkActions
}

export function BulkCard({ items, layers, actions }: BulkCardProps) {
  const open = items.filter(({ layer }) => actions.canEdit(layer))
  const codes = open.flatMap(({ feature }) => feature.properties.sidc ?? [])
  const inLockedLayers = items.length - open.length
  return (
    <div className="oim-popup-content oim-ul-editor">
      <CardHeader
        title={t('userlayers.n-selected', '{{count}} items selected', { count: items.length })}
        under={t('userlayers.bulk-hint', 'Changes below apply to all of them')}
      />
      <ul className="oim-ul-bulk-list">
        {items.map(({ feature }) => (
          <li key={feature.id}>{nameAndKind(feature)}</li>
        ))}
      </ul>
      {inLockedLayers > 0 && (
        <p className="oim-ul-locked-note">
          {t('userlayers.bulk-locked', '{{count}} in locked layers are left as they are.', {
            count: inLockedLayers
          })}
        </p>
      )}
      <CommonReachRow items={items.map(({ feature }) => feature)} />
      {codes.length > 0 && <CodeRows codes={codes} updateEach={actions.updateEach} />}
      {open.length > 0 && (
        <div className="oim-form">
          <PeriodRows
            period={sharedPeriod(open.map(({ feature }) => feature.properties))}
            onChange={(changes) => actions.updateEach((p) => ({ ...p, ...changes }))}
          />
        </div>
      )}
      <BulkFooter layers={layers} actions={actions} />
      <p className="oim-ul-hint">
        {t('userlayers.bulk-help', 'Shift-click on the map or in the list to add or remove items.')}
      </p>
    </div>
  )
}

function nameAndKind(feature: UserFeature): string {
  const p = feature.properties
  const name = (p.modifiers?.['T'] || p.name || '').trim()
  const what = kindOf(p).what(feature)
  return name ? `${name} · ${what}` : what
}

interface CodeRowsProps {
  /** The military ones' codes. */
  codes: string[]
  updateEach: BulkActions['updateEach']
}

/** The military ones' identity and status: the one they share, else "(mixed)". */
function CodeRows({ codes, updateEach }: CodeRowsProps) {
  const setEach = (change: (sidc: string) => string) =>
    updateEach((p) => (p.sidc ? { ...p, sidc: change(p.sidc) } : null))
  const mixed = t('userlayers.mixed', '(mixed)')
  return (
    <div className="oim-form">
      <FormRow label={t('userlayers.identity', 'Identity')}>
        <IdentityChoice
          value={shared(codes.map(identity))}
          onChange={(code) => setEach((sidc) => withIdentity(sidc, code))}
          field="bulk-identity"
          unchosen={mixed}
        />
      </FormRow>
      <FormRow label={t('userlayers.status-label', 'Status')}>
        <Select
          options={[['', mixed], ...statusOptions()]}
          value={shared(codes.map((sidc) => (status(sidc) === 'A' ? 'A' : 'P')))}
          onChange={(code) => code && setEach((sidc) => withStatus(sidc, code))}
          field="bulk-status"
        />
      </FormRow>
    </div>
  )
}

/** The dates they all have; none when they differ. */
function sharedPeriod(periods: Period[]): Period {
  return {
    valid_from: shared(periods.map(({ valid_from }) => valid_from ?? '')) || undefined,
    valid_to: shared(periods.map(({ valid_to }) => valid_to ?? '')) || undefined
  }
}

/** The value they all have; '' when they differ. */
function shared(values: string[]): string {
  return new Set(values).size === 1 ? values[0] : ''
}

function BulkFooter({ layers, actions }: Pick<BulkCardProps, 'layers' | 'actions'>) {
  return (
    <div className="oim-ul-card-footer">
      <PromptSelect
        prompt={t('userlayers.move-to-choose', 'Move to layer…')}
        options={layers.filter(actions.canEdit).map((layer): Option => [layer.id, layer.name])}
        onChange={actions.moveTo}
        field="bulk-layer"
      />
      <ActionButton onClick={actions.remove}>{t('userlayers.delete-all', 'Delete all')}</ActionButton>
      <ActionButton primary onClick={actions.clear}>
        {t('userlayers.clear-selection', 'Done')}
      </ActionButton>
    </div>
  )
}
