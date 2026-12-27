// Fork: the directory's filters about the person, a row each: those running companies,
// then the elected officials.
import { t } from '../../core/i18n.ts'
import { FormRow } from '../../ui/form.tsx'
import { useCommitted } from '../../ui/react/committed.ts'
import { SHORTEST_NAME } from './filters.ts'
import { offerAreas, offerLabels, offerOffices, offerRoles } from './offers.ts'
import { PeriodRow, PickedRow, TypedRow } from './rows.tsx'
import type { Directory } from './state.ts'

export function PersonFilters({ directory }: { directory: Directory }) {
  return (
    <div className="oim-form">
      <TypedRow
        directory={directory}
        filter="person"
        label={t('directory.person.name', 'Their name')}
        help={t('directory.person.name-help', 'Last name, first names, or both')}
        placeholder={t('directory.person.name-example', 'jean martin')}
        shortest={SHORTEST_NAME}
      />
      <PeriodRow
        directory={directory}
        filter="born"
        label={t('directory.person.born', 'Born')}
        help={t('directory.person.born-help', 'Known for all but two thirds of the sole traders')}
      />
      <PickedRow
        directory={directory}
        filter="home"
        label={t('directory.person.home', 'Lives in')}
        placeholder={t('directory.where-example', 'town, postcode, département')}
        offer={offerAreas}
      />
      <PickedRow
        directory={directory}
        filter="role"
        label={t('directory.person.role', 'Role')}
        help={t('directory.person.role-help', 'What they are in the company')}
        placeholder={t('directory.person.role-example', 'gérant, président')}
        offer={offerRoles}
      />
      <RunsRow directory={directory} />
      <RunByRow directory={directory} />
    </div>
  )
}

/** The least companies they run. */
function RunsRow({ directory }: { directory: Directory }) {
  const value = directory.filters.runs ?? ''
  const label = t('directory.person.runs', 'Runs at least')
  const field = useCommitted<HTMLInputElement>(value, (typed, input) => {
    const least = Number(typed)
    if (!typed || (Number.isInteger(least) && least > 0)) directory.set('runs', typed)
    else input.value = value
  })
  return (
    <FormRow label={label}>
      <span className="oim-directory-span">
        <input type="number" ref={field} min="1" step="1" defaultValue={value} aria-label={label} />
        {t('directory.person.runs-unit', 'companies')}
      </span>
    </FormRow>
  )
}

/** Shown once a person's companies were asked from their card. */
function RunByRow({ directory }: { directory: Directory }) {
  const number = directory.filters.run_by
  if (!number) return null
  return (
    <FormRow label={t('directory.person.run-by', 'Run by')} onRemove={() => directory.set('run_by', '')}>
      <span>{directory.nameOf('run_by', number)}</span>
    </FormRow>
  )
}

export function ElectedFilters({ directory }: { directory: Directory }) {
  return (
    <div className="oim-form">
      <PickedRow
        directory={directory}
        filter="office"
        label={t('directory.elected.office', 'Office')}
        placeholder={t('directory.elected.office-example', 'mayor, deputy')}
        offer={offerOffices}
      />
      <PickedRow
        directory={directory}
        filter="label"
        label={t('directory.elected.label', 'Political label')}
        help={t('directory.elected.label-help', 'Of the list they were elected on, where known')}
        placeholder={t('directory.elected.label-example', 'divers centre')}
        offer={offerLabels}
      />
    </div>
  )
}
