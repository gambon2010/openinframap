// Fork: the directory's filters about the company, a row each.
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { WORKFORCE_BANDS } from '../../core/workforce.ts'
import { Chip } from '../../ui/chip.tsx'
import { FormRow, type Option, Select } from '../../ui/form.tsx'
import { SHORTEST_NAME, codesOf, spanOf, spanText } from './filters.ts'
import { offerActivities, offerAreas, offerForms } from './offers.ts'
import { InsideRow, NearRow } from './place-rows.tsx'
import { PeriodRow, PickedRow, TickRow, TypedRow } from './rows.tsx'
import type { Directory } from './state.ts'

export function CompanyFilters({ directory, map }: { directory: Directory; map: Map }) {
  return (
    <div className="oim-form">
      <TypedRow
        directory={directory}
        filter="name"
        label={t('directory.name', 'Name')}
        help={t('directory.name-help', 'Words of its name, or of its company’s')}
        placeholder={t('directory.name-example', 'boulangerie paul')}
        shortest={SHORTEST_NAME}
      />
      <PickedRow
        directory={directory}
        filter="activity"
        label={t('directory.activity', 'Activity')}
        help={t('directory.activity-help', 'INSEE’s activities, a whole sector or a single one')}
        placeholder={t('directory.activity-example', 'restauration, 56.10A')}
        offer={offerActivities}
      />
      <WhereRows directory={directory} map={map} />
      <StateRows directory={directory} />
      <SizeRows directory={directory} />
      <PickedRow
        directory={directory}
        filter="form"
        label={t('directory.form.label', 'Legal form')}
        placeholder={t('directory.form.example', 'SARL, association')}
        offer={offerForms}
      />
      <TickRow
        directory={directory}
        filter="head_offices"
        label={t('directory.head-offices', 'Head offices only')}
        help={t('directory.head-offices-help', 'One place per company, not every establishment')}
      />
    </div>
  )
}

function WhereRows({ directory, map }: { directory: Directory; map: Map }) {
  return (
    <>
      <PickedRow
        directory={directory}
        filter="area"
        label={t('directory.where', 'Where')}
        placeholder={t('directory.where-example', 'town, postcode, département')}
        offer={offerAreas}
      />
      <NearRow directory={directory} map={map} />
      <InsideRow directory={directory} />
      <TickRow
        directory={directory}
        filter="exact_places"
        label={t('directory.exact-places', 'Sure places only')}
        help={t(
          'directory.exact-places-help',
          'Leaves out those INSEE only knows the town of (hollow dots on the map)'
        )}
      />
    </>
  )
}

function StateRows({ directory }: { directory: Directory }) {
  const state = directory.filters.state ?? 'open'
  const label = t('directory.state', 'State')
  const states: Option[] = [
    ['open', t('directory.open', 'Open')],
    ['closed', t('directory.closed', 'Closed')],
    ['all', t('directory.open-or-closed', 'Open or closed')]
  ]
  return (
    <>
      <FormRow label={label}>
        <Select
          field="state"
          aria-label={label}
          options={states}
          value={state}
          onChange={(value) => directory.set('state', value === 'open' ? '' : value)}
        />
      </FormRow>
      <PeriodRow directory={directory} filter="opened" label={t('directory.opened', 'Opened')} />
      {state !== 'open' && (
        <PeriodRow directory={directory} filter="closed" label={t('directory.closed', 'Closed')} />
      )}
    </>
  )
}

function SizeRows({ directory }: { directory: Directory }) {
  const [from, to] = spanOf(directory.filters.employees)
  const label = t('directory.employees', 'Employees')
  const bands: Option[] = [['', t('directory.any', 'any')], ...WORKFORCE_BANDS]
  return (
    <>
      <FormRow
        label={label}
        help={t(
          'directory.employees-help',
          'At that address. Known for few: 2.2 of 37 million establishments'
        )}
      >
        <span className="oim-directory-span">
          <Select
            field="employees-from"
            aria-label={t('directory.from', '{{what}}, from', { what: label })}
            options={bands}
            value={from}
            onChange={(band) => directory.set('employees', spanText(band, to))}
          />
          –
          <Select
            field="employees-to"
            aria-label={t('directory.to', '{{what}}, to', { what: label })}
            options={bands}
            value={to}
            onChange={(band) => directory.set('employees', spanText(from, band))}
          />
        </span>
      </FormRow>
      <CategoryRow directory={directory} />
    </>
  )
}

/** INSEE's sizes of a whole company. */
const categories = (): [code: string, label: string][] => [
  ['PME', t('directory.category.small', 'Small or mid')],
  ['ETI', t('directory.category.medium', 'Upper mid')],
  ['GE', t('directory.category.large', 'Large')]
]

function CategoryRow({ directory }: { directory: Directory }) {
  const chosen = codesOf(directory.filters.category)
  const toggle = (code: string, on: boolean) => {
    const codes = on ? [...chosen, code] : chosen.filter((each) => each !== code)
    directory.set('category', codes.join(','))
  }
  return (
    <FormRow
      label={t('directory.category.label', 'Company size')}
      help={t(
        'directory.category.help',
        'The whole company or group: under 250 people (PME), under 5,000 (ETI), more (GE)'
      )}
    >
      <div className="oim-chips">
        {categories().map(([code, label]) => (
          <Chip key={code} on={chosen.includes(code)} onToggle={(on) => toggle(code, on)}>
            {label}
          </Chip>
        ))}
      </div>
    </FormRow>
  )
}
