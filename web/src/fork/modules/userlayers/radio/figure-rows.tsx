// Fork: a radio's figures as rows of a form: its kind, and for "Other" what it sends with.
import { t } from '../../../core/i18n.ts'
import { FormRow, type Option, Select } from '../../../ui/form.tsx'
import { NumberControl } from '../ui/editor/detail-controls.tsx'
import { FIGURE_LIMITS, type Figure, type RadioFigures, presetOptions, signed } from './settings.ts'

type Labels = Record<Figure, [label: string, help?: string]>

const LABELS = (): Labels => ({
  frequency: [t('userlayers.radio.frequency', 'Frequency (MHz)')],
  power: [t('userlayers.radio.power', 'Power (W)')],
  gain: [
    t('userlayers.radio.gain', 'Antenna gain (dBi)'),
    t('userlayers.radio.gain-help', 'About 0 for a handheld, 2 to 9 for a mast')
  ],
  weakest: [
    t('userlayers.radio.weakest', 'Weakest heard (dBm)'),
    t(
      'userlayers.radio.weakest-help',
      'The weakest signal the other radio still understands (its sensitivity)'
    )
  ],
  antenna: [
    t('userlayers.radio.antenna', 'Antenna height (m)'),
    t('userlayers.radio.antenna-help', 'Above the ground')
  ],
  listener: [
    t('userlayers.radio.listener', 'Other end (m)'),
    t('userlayers.radio.listener-help', "The other radio's height above the ground")
  ],
  trees: [
    t('userlayers.radio.trees', 'Trees (m)'),
    t('userlayers.radio.trees-help', 'How tall woods are taken: the map has no tree heights')
  ],
  buildings: [
    t('userlayers.radio.buildings', 'Buildings (m)'),
    t('userlayers.radio.buildings-help', 'How tall those without a known height are taken')
  ]
})

interface FigureRowProps {
  figure: Figure
  value: number
  onChange: (value: number) => void
}

export function FigureRow({ figure, value, onChange }: FigureRowProps) {
  const [label, help] = LABELS()[figure]
  return (
    <FormRow label={label} help={help}>
      <NumberControl
        detail={FIGURE_LIMITS[figure]}
        value={String(value)}
        // Emptied: as it was.
        onChange={(text) => text && onChange(Number(text))}
        field={`radio-${figure}`}
      />
    </FormRow>
  )
}

const SENT_WITH = ['frequency', 'power', 'gain', 'weakest'] as const

interface SenderRowsProps {
  figures: RadioFigures
  /** The choice of no radio at all, if there's one. */
  noneName?: string
  onPreset: (id: string) => void
  onChange: (changes: Partial<RadioFigures>) => void
}

/** Its kind; its figures, typed for "Other", else said. */
export function SenderRows({ figures, noneName, onPreset, onChange }: SenderRowsProps) {
  const none: Option[] = noneName ? [['', noneName]] : []
  return (
    <>
      <FormRow label={t('userlayers.radio.kind', 'Radio')}>
        <Select
          options={[...none, ...presetOptions()]}
          value={figures.preset}
          onChange={onPreset}
          field="radio-preset"
        />
      </FormRow>
      {figures.preset === 'other' ? (
        SENT_WITH.map((figure) => (
          <FigureRow
            key={figure}
            figure={figure}
            value={figures[figure]}
            onChange={(value) => onChange({ [figure]: value })}
          />
        ))
      ) : (
        <FormRow label="">
          <small>{figuresText(figures)}</small>
        </FormRow>
      )}
    </>
  )
}

/** "446 MHz · 0.5 W · 0 dBi · hears down to −116 dBm" */
function figuresText({ frequency, power, gain, weakest }: RadioFigures): string {
  return t(
    'userlayers.radio.figures',
    '{{frequency}} MHz · {{power}} W · {{gain}} dBi · hears down to {{weakest}} dBm',
    { frequency, power, gain: signed(gain), weakest: signed(weakest) }
  )
}
