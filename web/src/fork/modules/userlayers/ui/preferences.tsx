// Fork: My layers' settings, in their own window (opened with the sidebar's ⚙;
// the app's settings are the gear among the map's buttons): the colour of new items, the labels of units and of
// tactical graphics, and which north measured bearings are from. Kept in this browser (bearings: your
// account, services/measure-prefs.ts).
import { type ReactNode, useState } from 'react'
import { t } from '../../../core/i18n.ts'
import { useCommitted } from '../../../ui/react/committed.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { getLabelLevel, setLabelLevel } from '../map/symbols.ts'
import type { GraphicLabelChoice } from '../graphics/labels.types.ts'
import { graphicLabelChoice, setGraphicLabelChoice } from '../graphics/labels.ts'
import type { LabelLevel } from '../model/fields.types.ts'
import { measurePrefs } from '../../../services/measure-prefs.ts'
import type { North } from '../../../core/north.ts'
import { newItemColour, setNewItemColour } from '../map/new-colour.ts'

/** The settings; `redraw` draws the layers again with the new labels. */
export function Preferences({ redraw }: { redraw: () => void }) {
  return (
    <section className="oim-ul-preferences">
      <NewItemColour />
      <LabelChoices redraw={redraw} />
      <NorthChoice />
    </section>
  )
}

interface FieldProps {
  label: string
  /** What it is, in its tooltip. */
  title: string
  children: ReactNode
}

function Field({ label, title, children }: FieldProps) {
  return (
    <label className="oim-ul-field" title={title}>
      <span>{label}</span>
      {children}
    </label>
  )
}

interface ChoiceProps<T extends string> {
  choices: [value: T, label: string][]
  value: T
  onChoose: (value: T) => void
}

function Choice<T extends string>({ choices, value, onChoose }: ChoiceProps<T>) {
  return (
    <select value={value} onChange={(event) => onChoose(event.target.value as T)}>
      {choices.map(([each, label]) => (
        <option key={each} value={each}>
          {label}
        </option>
      ))}
    </select>
  )
}

/** The colour new drawings, markers, measurements and graphics get. */
function NewItemColour() {
  const field = useCommitted<HTMLInputElement>(newItemColour(), setNewItemColour)
  return (
    <Field
      label={t('userlayers.new-colour', 'Colour of new items')}
      title={t(
        'userlayers.new-colour-title',
        'New drawings, markers, measurements and graphics get it (change one on its card)'
      )}
    >
      <input type="color" defaultValue={newItemColour()} ref={field} />
    </Field>
  )
}

/** The labels around units, and on tactical graphics (graphics/labels.ts): ours in
 * English or French, or the standard's. */
function LabelChoices({ redraw }: { redraw: () => void }) {
  const [units, setUnits] = useState(getLabelLevel)
  const [graphics, setGraphics] = useState(graphicLabelChoice)
  const chooseUnits = (level: LabelLevel) => {
    setLabelLevel(level)
    setUnits(level)
    redraw()
  }
  const chooseGraphics = (choice: GraphicLabelChoice) => {
    setGraphicLabelChoice(choice)
    setGraphics(choice)
    redraw()
  }
  return (
    <>
      <Field
        label={t('userlayers.unit-labels', 'Unit labels')}
        title={t('userlayers.unit-labels-title', 'The text written around unit symbols')}
      >
        <Choice<LabelLevel>
          choices={[
            ['none', t('userlayers.labels.none', 'None')],
            ['name', t('userlayers.labels.name', 'Designation only')],
            ['all', t('userlayers.labels.all', 'All fields')]
          ]}
          value={units}
          onChoose={chooseUnits}
        />
      </Field>
      <Field
        label={t('userlayers.graphic-labels', 'Graphic labels')}
        title={t('userlayers.graphic-labels-title', 'The text written on tactical graphics (CATK, WUP…)')}
      >
        <Choice<GraphicLabelChoice>
          choices={[
            ['en', t('userlayers.graphic-labels-en', 'English')],
            ['fr', 'Français'],
            ['standard', t('userlayers.graphic-labels-standard', 'Standard (MIL-STD-2525)')]
          ]}
          value={graphics}
          onChoose={chooseGraphics}
        />
      </Field>
    </>
  )
}

/** Bearings of measurements: from true, magnetic (compass) or grid north. */
function NorthChoice() {
  useChanges(measurePrefs)
  return (
    <Field
      label={t('userlayers.bearings-from', 'Measured bearings from')}
      title={t('userlayers.bearings-title', 'The north bearings of measurements are given from')}
    >
      <Choice<North>
        choices={[
          ['true', t('measure.north-true', 'True north')],
          ['magnetic', t('measure.north-magnetic', 'Magnetic north (compass)')],
          ['grid', t('measure.north-grid', 'Grid north (MGRS)')]
        ]}
        value={measurePrefs.north}
        onChoose={(north) => measurePrefs.set({ north })}
      />
    </Field>
  )
}
