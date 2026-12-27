// Fork: the directory's filters: what to list (companies or people), then a section per
// subject, the listed one's first; one not used yet is folded.
import { type ReactNode, useState } from 'react'
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { Chip } from '../../ui/chip.tsx'
import { FormRow, type Option, Select } from '../../ui/form.tsx'
import { CompanyFilters } from './company-filters.tsx'
import { ABOUT_COMPANY, ABOUT_ELECTED, ABOUT_MANAGER, type FilterName } from './filters.ts'
import { ElectedFilters, PersonFilters } from './person-filters.tsx'
import type { Directory } from './state.ts'

interface FiltersProps {
  directory: Directory
  map: Map
}

export function AllFilters({ directory, map }: FiltersProps) {
  const listed = directory.filters.people ? 'people' : 'companies'
  const company = (
    <Section
      key={`company-${listed}`}
      title={t('directory.company', 'The company')}
      open={listed === 'companies' || isUsed(directory, ABOUT_COMPANY)}
    >
      <CompanyFilters directory={directory} map={map} />
    </Section>
  )
  const person = (
    <Section
      key={`person-${listed}`}
      title={t('directory.person.title', 'Who runs the company')}
      open={listed === 'people' || isUsed(directory, [...ABOUT_MANAGER, 'run_by'])}
    >
      <PersonFilters directory={directory} />
    </Section>
  )
  return (
    <>
      <ListedSwitch directory={directory} />
      {listed === 'people' ? (
        <>
          {person}
          <Section
            title={t('directory.elected.title', 'Elected officials')}
            open={isUsed(directory, ABOUT_ELECTED)}
          >
            <ElectedFilters directory={directory} />
          </Section>
          {company}
        </>
      ) : (
        <>
          {company}
          {person}
        </>
      )}
    </>
  )
}

const isUsed = ({ filters }: Directory, names: readonly FilterName[]) => names.some((name) => filters[name])

/** Companies or people, the filters kept from one to the other; where people are drawn. */
function ListedSwitch({ directory }: { directory: Directory }) {
  const { people } = directory.filters
  const label = t('directory.shown', 'Shown')
  const places: Option[] = [
    ['work', t('directory.at-work', 'Where they work')],
    ['home', t('directory.at-home', 'Where they live')]
  ]
  return (
    <>
      <div className="oim-chips" role="group" aria-label={t('directory.listed', 'What to list')}>
        <Chip on={!people} onToggle={() => directory.set('people', '')}>
          {t('directory.list-companies', 'Companies')}
        </Chip>
        <Chip on={Boolean(people)} onToggle={() => directory.set('people', people ?? 'work')}>
          {t('directory.list-people', 'People')}
        </Chip>
      </div>
      {people && (
        <FormRow
          label={label}
          help={t(
            'directory.shown-help',
            'At their company’s address, or in the town they live in (the street isn’t known). Elected officials are at their town hall, or in the middle of their département.'
          )}
        >
          <Select
            field="people"
            aria-label={label}
            options={places}
            value={people}
            onChange={(place) => directory.set('people', place)}
          />
        </FormRow>
      )}
    </>
  )
}

interface SectionProps {
  title: string
  /** Unfolded at first. */
  open: boolean
  children: ReactNode
}

function Section({ title, open, children }: SectionProps) {
  const [unfolded, setUnfolded] = useState(open)
  return (
    <details
      className="oim-directory-section"
      open={unfolded}
      onToggle={(event) => setUnfolded(event.currentTarget.open)}
    >
      <summary>{title}</summary>
      {children}
    </details>
  )
}
