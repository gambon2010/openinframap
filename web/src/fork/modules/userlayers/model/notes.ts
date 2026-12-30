// Fork: notes on map features (spec 10.144): what you write about a real thing of the map
// (a military site, a hospital, a substation). An item of its layer, tied to the feature
// as a status is (status.ts), its words in `notes`. Pure.
import type { UserFeature, UserLayer } from './model.ts'
import { subjectKey } from './status.ts'

/** A layer's notes about a feature (more than one only when two people each wrote one). */
export function notesIn(layer: UserLayer, key: string): UserFeature[] {
  return [...layer.features.values()].filter(({ properties: { kind, about } }) => {
    return kind === 'note' && about !== undefined && subjectKey(about) === key
  })
}

/** What a layer says of a feature in words: its note item, if any. */
export function noteIn(layer: UserLayer, key: string): UserFeature | undefined {
  return notesIn(layer, key)[0]
}

/** One note per feature from the layers shown (top first): the top layer's. */
export function shownNotes(layers: UserLayer[]): UserFeature[] {
  const shown = new Map<string, UserFeature>()
  for (const layer of layers)
    for (const item of layer.features.values()) {
      const { kind, about } = item.properties
      if (kind !== 'note' || !about) continue
      const key = subjectKey(about)
      if (!shown.has(key)) shown.set(key, item)
    }
  return [...shown.values()]
}
