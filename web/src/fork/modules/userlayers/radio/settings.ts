// Fork: a radio on the map (kinds/radio.tsx) or at the observer's end of a line of sight
// (sight-radio.tsx): what it sends with, the kinds offered with their usual figures, and
// what's asked of the backend (web-backend/src/fork/radio/).
import { t } from '../../../core/i18n.ts'
import type { LngLat } from '../../../core/earth.ts'
import { DEFAULT_SIGHT } from '../measure/sight.ts'
import type { AllowedRange } from '../model/units.types.ts'

type PresetId = 'pmr446' | 'handheld-vhf' | 'handheld-uhf' | 'vehicle' | 'fixed' | 'lora'

/** What a radio sends with, and the weakest signal the other end hears. */
export interface RadioFigures {
  /** The kind chosen; its figures are kept beside it, so a map saved keeps its answer. */
  preset: PresetId | 'other'
  frequency: number // MHz
  power: number // W
  gain: number // dBi
  weakest: number // dBm
}

export interface RadioSettings extends RadioFigures {
  /** Above the ground (metres): its antenna, and the radio at the other end. */
  antenna: number
  listener: number
  /** Whether trees and buildings count, and how tall they are where the map doesn't say. */
  standing: boolean
  trees: number
  buildings: number
  /** Whether tall buildings send the signal on. */
  reflections: boolean
}

/** What can be typed. */
export type Figure = Exclude<keyof RadioSettings, 'preset' | 'standing' | 'reflections'>

/** As the backend takes them (settings.test.ts checks they agree). */
export const FIGURE_LIMITS: Record<Figure, Required<AllowedRange>> = {
  frequency: { min: 30, max: 6000 },
  power: { min: 0.001, max: 100_000 },
  gain: { min: -20, max: 40 },
  weakest: { min: -150, max: -40 },
  antenna: { min: 1, max: 500 },
  listener: { min: 1, max: 500 },
  trees: { min: 0, max: 100 },
  buildings: { min: 0, max: 100 }
}

const IN_HAND = 1.5
const VHF = 155
const FM_WEAKEST = -116

/** Usual figures of each kind: a handheld's short VHF antenna loses some of its power. */
const PRESETS: Record<PresetId, Omit<RadioFigures, 'preset'>> = {
  pmr446: { frequency: 446, power: 0.5, gain: 0, weakest: FM_WEAKEST },
  'handheld-vhf': { frequency: VHF, power: 5, gain: -3, weakest: FM_WEAKEST },
  'handheld-uhf': { frequency: 440, power: 4, gain: 0, weakest: FM_WEAKEST },
  vehicle: { frequency: VHF, power: 25, gain: 2, weakest: FM_WEAKEST },
  fixed: { frequency: VHF, power: 25, gain: 5, weakest: FM_WEAKEST },
  lora: { frequency: 868, power: 0.025, gain: 2, weakest: -130 }
}

/** How high each one's antenna usually is (metres). */
const ANTENNA_HEIGHTS: Record<PresetId, number> = {
  pmr446: IN_HAND,
  'handheld-vhf': IN_HAND,
  'handheld-uhf': IN_HAND,
  vehicle: 2,
  fixed: 15,
  lora: IN_HAND
}

const isPreset = (id: string): id is PresetId => id in PRESETS

/** The kinds of radio, with their names. */
export function presetOptions(): [RadioFigures['preset'], string][] {
  return [
    ['pmr446', t('userlayers.radio.pmr446', 'Walkie-talkie (PMR446)')],
    ['handheld-vhf', t('userlayers.radio.handheld-vhf', 'VHF handheld')],
    ['handheld-uhf', t('userlayers.radio.handheld-uhf', 'UHF handheld')],
    ['vehicle', t('userlayers.radio.vehicle', 'Vehicle radio (VHF)')],
    ['fixed', t('userlayers.radio.fixed', 'Fixed station or relay (VHF)')],
    ['lora', t('userlayers.radio.lora', 'LoRa')],
    ['other', t('userlayers.radio.other', 'Other…')]
  ]
}

/** "−116": with a minus sign, not a hyphen. */
export const signed = (value: number) => String(value).replace('-', '−')

export const presetName = (id: RadioFigures['preset']) =>
  presetOptions().find(([each]) => each === id)?.[1] ?? id

/** What choosing a kind changes ("Other": nothing, its figures open to typing). */
export function choosePreset(id: string): Partial<RadioSettings> {
  return isPreset(id) ? { preset: id, ...PRESETS[id], antenna: ANTENNA_HEIGHTS[id] } : { preset: 'other' }
}

/** The same for what it sends with alone (a line of sight has its own heights). */
export function figuresOf(id: string, before: RadioFigures): RadioFigures {
  return isPreset(id) ? { preset: id, ...PRESETS[id] } : { ...before, preset: 'other' }
}

export const DEFAULT_FIGURES: RadioFigures = { preset: 'pmr446', ...PRESETS.pmr446 }

const DEFAULT_RADIO: RadioSettings = {
  ...DEFAULT_FIGURES,
  antenna: IN_HAND,
  listener: IN_HAND,
  standing: true,
  trees: DEFAULT_SIGHT.trees,
  buildings: DEFAULT_SIGHT.buildings,
  reflections: true
}

/** A radio's settings as kept, the usual ones for what isn't said. */
export const radioSettingsOf = (kept: Partial<RadioSettings> | undefined): RadioSettings => ({
  ...DEFAULT_RADIO,
  ...kept
})

/** What a reach depends on, as the backend takes it: the same question is the same text. */
export function reachQuestion([lon, lat]: LngLat, settings: RadioSettings): string {
  const { standing, trees, buildings, reflections, antenna, listener } = settings
  return new URLSearchParams({
    ...sender([lon, lat], settings),
    antenna: String(antenna),
    listener: String(listener),
    ...(standing ? { trees: String(trees), buildings: String(buildings) } : {}),
    // Off buildings: none without them.
    ...(standing && reflections ? { reflections: '1' } : {})
  }).toString()
}

/** Where a radio is and what it sends with, as the backend takes them. */
export function sender([lon, lat]: LngLat, { frequency, power, gain, weakest }: RadioFigures) {
  return {
    lon: lon.toFixed(6),
    lat: lat.toFixed(6),
    frequency: String(frequency),
    power: String(power),
    gain: String(gain),
    weakest: String(weakest)
  }
}
