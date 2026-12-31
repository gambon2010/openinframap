// Fork: what a radio's card adds (kinds/radio.tsx): how far it's heard (the
// ground each strength covers, which is the picture's key too), then its settings.
import { type CSSProperties, useEffect } from 'react'
import { t } from '../../../core/i18n.ts'
import type { LngLat } from '../../../core/earth.ts'
import { formatArea } from '../../../core/geo.ts'
import { FormRow } from '../../../ui/form.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { FeatureProps, UserFeature } from '../model/model.ts'
import type { Failure } from './ask.ts'
import { FigureRow, SenderRows } from './figure-rows.tsx'
import { type Reach, type ReachStep, reaches } from './reaches.ts'
import { reflectionPointer } from './reflection-pointer.ts'
import { type RadioSettings, choosePreset, radioSettingsOf, reachQuestion } from './settings.ts'
import './radio.css'

const M2_PER_KM2 = 1e6

interface RadioCardProps {
  item: UserFeature
  update: (changes: Partial<FeatureProps>) => void
}

export function RadioCard({ item, update }: RadioCardProps) {
  const settings = radioSettingsOf(item.properties.radio)
  const change = (changes: Partial<RadioSettings>) => update({ radio: { ...settings, ...changes } })
  const { coordinates } = item.geometry as GeoJSON.Point
  return (
    <>
      <ReachResult question={reachQuestion(coordinates as LngLat, settings)} />
      <div className="oim-form">
        <SenderRows figures={settings} onPreset={(id) => change(choosePreset(id))} onChange={change} />
        <FigureRow figure="antenna" value={settings.antenna} onChange={(antenna) => change({ antenna })} />
        <FigureRow
          figure="listener"
          value={settings.listener}
          onChange={(listener) => change({ listener })}
        />
        <StandingRows settings={settings} change={change} />
      </div>
    </>
  )
}

interface StandingRowsProps {
  settings: RadioSettings
  change: (changes: Partial<RadioSettings>) => void
}

/** Trees and buildings: counted or not, how tall, and what tall ones send on. */
function StandingRows({ settings, change }: StandingRowsProps) {
  const { standing, trees, buildings, reflections } = settings
  return (
    <>
      <FormRow label={t('userlayers.radio.standing', 'Trees, buildings')}>
        <Tick checked={standing} onTick={(on) => change({ standing: on })} field="radio-standing" />
      </FormRow>
      {standing && (
        <>
          <FigureRow figure="trees" value={trees} onChange={(metres) => change({ trees: metres })} />
          <FigureRow
            figure="buildings"
            value={buildings}
            onChange={(metres) => change({ buildings: metres })}
          />
          <FormRow
            label={t('userlayers.radio.reflections', 'Reflections')}
            help={t('userlayers.radio.reflections-help', 'What tall buildings send on, one bounce')}
          >
            <Tick
              checked={reflections}
              onTick={(on) => change({ reflections: on })}
              field="radio-reflections"
            />
          </FormRow>
        </>
      )}
    </>
  )
}

interface TickProps {
  checked: boolean
  onTick: (on: boolean) => void
  field: string
}

function Tick({ checked, onTick, field }: TickProps) {
  return (
    <span>
      <input
        type="checkbox"
        data-field={field}
        checked={checked}
        onChange={(event) => onTick(event.target.checked)}
      />
    </span>
  )
}

function ReachResult({ question }: { question: string }) {
  useChanges(reaches)
  useEffect(() => reaches.follow(question), [question])
  const state = reaches.state(question)
  if ('failed' in state) return <strong className="oim-ul-sight-result">{failureText(state.failed)}</strong>
  if ('reach' in state) return <Heard reach={state.reach} />
  return (
    <>
      <strong className="oim-ul-sight-result">
        <span className="oim-spinner" aria-hidden="true" />
        {t('userlayers.radio.computing', 'Computing its reach… {{percent}} %', {
          percent: Math.round(state.progress * 100)
        })}
      </strong>
      <p className="oim-ul-hint">
        {t('userlayers.radio.first-time', 'About a minute the first time in an area, a few seconds after.')}
      </p>
    </>
  )
}

export function failureText(failure: Failure): string {
  return failure === 'no-terrain'
    ? t('userlayers.sight-unknown', 'No terrain here: no answer.')
    : t('userlayers.radio.unreachable', "It couldn't be computed (the map's server doesn't answer).")
}

/** The ground covered, the strongest first. */
function Heard({ reach }: { reach: Reach }) {
  useChanges(reflectionPointer)
  useEffect(() => {
    reflectionPointer.watch(reach)
    return () => reflectionPointer.watch(null)
  }, [reach])
  const weakest = reach.steps[0].colour
  return (
    <div className="oim-ul-reach">
      {[...reach.steps].reverse().map((step) => (
        <KeyRow key={step.name} colour={step.colour} label={stepName(step.name)} km2={step.km2} />
      ))}
      {reach.reflected_km2 > 0 && (
        <KeyRow hatched colour={weakest} label={reflectedName()} km2={reach.reflected_km2} />
      )}
      <ReflectionHint reach={reach} />
      {reach.cut_short && (
        <p className="oim-ul-hint">
          {t('userlayers.radio.cut-short', 'Still heard where the terrain files end: it may reach further.')}
        </p>
      )}
      <p className="oim-ul-hint">
        {t(
          'userlayers.radio.estimate',
          'An estimate: a real signal is 5 to 10 dB off, more in town; weaker inside a building or a vehicle.'
        )}
      </p>
    </div>
  )
}

export function stepName(step: ReachStep['name']): string {
  return {
    strong: t('userlayers.radio.strong', 'Strong'),
    usable: t('userlayers.radio.usable', 'Usable'),
    limit: t('userlayers.radio.limit', 'At the limit')
  }[step]
}

export const reflectedName = () => t('userlayers.radio.reflected', 'Only by reflection')

interface KeyRowProps {
  colour: string
  label: string
  km2: number
  hatched?: boolean
}

function KeyRow({ colour, label, km2, hatched }: KeyRowProps) {
  return (
    <div className="oim-ul-reach-row">
      <i className={hatched ? 'hatched' : undefined} style={{ '--reach-colour': colour } as CSSProperties} />
      <span>{label}</span>
      <span>{formatArea(km2 * M2_PER_KM2)}</span>
    </div>
  )
}

/** By way of which building it's heard under the pointer. */
function ReflectionHint({ reach }: { reach: Reach }) {
  if (!reach.reflected_km2) return null
  const { shown } = reflectionPointer
  if (!shown)
    return (
      <p className="oim-ul-hint">
        {t('userlayers.radio.point', 'Point at the hatched ground to see which building it comes from.')}
      </p>
    )
  const name = shown.name ?? t('userlayers.radio.a-building', 'a tall building')
  return <p>{t('userlayers.radio.by-way-of', 'Heard there by way of: {{name}}', { name })}</p>
}
