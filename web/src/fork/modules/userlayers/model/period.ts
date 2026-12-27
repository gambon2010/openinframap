// Fork: when an item is there: its own dates, apart from when it was
// edited (the history). An item without dates is always there; one with only a start or
// an end is there from then on, or until then. Pure.
import type { FeatureProps, UserFeature, UserLayer } from './model.ts'

/** An item's dates (ISO 8601); it's there from `valid_from`, and gone at `valid_to`. */
export type Period = Pick<FeatureProps, 'valid_from' | 'valid_to'>

const timeOf = (date: string | undefined): number | undefined => {
  const time = Date.parse(date ?? '')
  return Number.isNaN(time) ? undefined : time
}

export function hasDates({ valid_from, valid_to }: Period): boolean {
  return timeOf(valid_from) !== undefined || timeOf(valid_to) !== undefined
}

/** Whether it ends before it begins (or at once): it would never be there. */
export function isNever({ valid_from, valid_to }: Period): boolean {
  return (timeOf(valid_from) ?? -Infinity) >= (timeOf(valid_to) ?? Infinity)
}

export function isThereAt({ valid_from, valid_to }: Period, moment: number): boolean {
  return (timeOf(valid_from) ?? -Infinity) <= moment && moment < (timeOf(valid_to) ?? Infinity)
}

/** The layers with only the items that are there; the same ones if all are. */
export function onlyThere(
  layers: Map<string, UserLayer>,
  isThere: (feature: UserFeature) => boolean
): Map<string, UserLayer> {
  const isWhole = (layer: UserLayer) => [...layer.features.values()].every(isThere)
  if ([...layers.values()].every(isWhole)) return layers
  const kept = new Map<string, UserLayer>()
  for (const [id, layer] of layers) {
    const features = new Map([...layer.features].filter(([, feature]) => isThere(feature)))
    kept.set(id, { ...layer, features })
  }
  return kept
}

/** Every time something begins or ends, in order, each once. */
export function datesOf(features: UserFeature[]): number[] {
  const times = features.flatMap(({ properties: { valid_from, valid_to } }) => [
    timeOf(valid_from),
    timeOf(valid_to)
  ])
  const known = times.filter((time) => time !== undefined)
  return [...new Set(known)].sort((a, b) => a - b)
}

/** What begins and what ends at a moment. */
export function turningAt(features: UserFeature[], moment: number) {
  return {
    begins: features.filter(({ properties }) => timeOf(properties.valid_from) === moment),
    ends: features.filter(({ properties }) => timeOf(properties.valid_to) === moment)
  }
}
