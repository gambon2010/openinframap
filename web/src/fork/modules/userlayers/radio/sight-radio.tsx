// Fork: a radio at the observer's end of a line of sight, chosen in its split screen
// (measure/sight-panel.tsx): what of it is heard at the other end.
import { t } from '../../../core/i18n.ts'
import type { LngLat } from '../../../core/earth.ts'
import { FormRow, Select } from '../../../ui/form.tsx'
import type { SightSettings } from '../measure/sight.ts'
import { SenderRows } from './figure-rows.tsx'
import { LOWEST_ANTENNA_M, useLink } from './link.ts'
import { failureText, stepName } from './radio-card.tsx'
import { DEFAULT_FIGURES, type RadioFigures, figuresOf, presetOptions, signed } from './settings.ts'

interface SightRadioProps {
  from: LngLat
  to: LngLat
  settings: SightSettings
  onSettings: (changes: Partial<SightSettings>) => void
}

export function SightRadio({ from, to, settings, onSettings }: SightRadioProps) {
  const { radio } = settings
  const choose = (id: string) =>
    onSettings({ radio: id ? figuresOf(id, radio ?? DEFAULT_FIGURES) : undefined })
  if (!radio)
    return (
      <div className="oim-form">
        <FormRow label={t('userlayers.radio.kind', 'Radio')}>
          <Select
            options={[['', NONE()], ...presetOptions()]}
            value=""
            onChange={choose}
            field="radio-preset"
          />
        </FormRow>
      </div>
    )
  return (
    <>
      <div className="oim-form">
        <SenderRows
          figures={radio}
          noneName={NONE()}
          onPreset={choose}
          onChange={(changes) => onSettings({ radio: { ...radio, ...changes } })}
        />
      </div>
      <Signal from={from} to={to} settings={settings} radio={radio} />
    </>
  )
}

const NONE = () => t('userlayers.radio.none', 'None: sight only')

interface SignalProps extends Omit<SightRadioProps, 'onSettings'> {
  radio: RadioFigures
}

function Signal({ from, to, settings, radio }: SignalProps) {
  const answer = useLink(from, to, settings, radio)
  if (!answer)
    return (
      <p>
        <span className="oim-spinner" aria-hidden="true" />
        {t('userlayers.radio.computing-link', 'Computing the signal…')}
      </p>
    )
  if ('failed' in answer) return <p>{failureText(answer.failed)}</p>
  const link = answer.found
  if ('reason' in link)
    return (
      <p>
        {link.reason === 'too_far'
          ? t('userlayers.radio.too-far', 'Too far: the signal is computed up to 100 km.')
          : failureText('no-terrain')}
      </p>
    )
  const lowest = Math.min(settings.observer, settings.target)
  return (
    <>
      <p>
        <strong>{link.step ? stepName(link.step) : t('userlayers.radio.not-heard', 'Not heard')}:</strong>{' '}
        {signalText(link.signal_dbm, link.margin_db)}{' '}
        {t('userlayers.radio.in-the-way', "What's in the way takes {{loss}} dB.", {
          loss: Math.max(0, Math.round(link.clear_margin_db - link.margin_db))
        })}
      </p>
      {lowest < LOWEST_ANTENNA_M && (
        <p className="oim-ul-hint">
          {t(
            'userlayers.radio.lowest-antenna',
            'Antennas are taken at least {{metres}} m above the ground.',
            {
              metres: LOWEST_ANTENNA_M
            }
          )}
        </p>
      )}
    </>
  )
}

/** "−92 dBm, 24 dB above the weakest heard." */
function signalText(signal: number, margin: number): string {
  const figures = { signal: signed(Math.round(signal)), margin: Math.abs(Math.round(margin)) }
  return margin >= 0
    ? t('userlayers.radio.margin', '{{signal}} dBm, {{margin}} dB above the weakest heard.', figures)
    : t('userlayers.radio.short', '{{signal}} dBm, {{margin}} dB too weak.', figures)
}
