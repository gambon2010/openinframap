import { expect, test } from 'vitest'
import type { UserFeature, UserLayer } from './model.ts'
import { noteIn, notesIn, shownNotes } from './notes.ts'

const BASE = { layer: 'sites', id: 7 }

function note(id: string, about = BASE): UserFeature {
  return {
    type: 'Feature',
    id,
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: { kind: 'note', about, notes: id }
  }
}

function layer(id: string, ...items: UserFeature[]): UserLayer {
  return { id, name: id, style: {}, features: new Map(items.map((item) => [item.id, item])) }
}

test('a feature’s note in a layer, not its status nor another feature’s note', () => {
  const status: UserFeature = {
    ...note('status'),
    properties: { kind: 'status', status: { state: 'damaged', seen_at: '', about: BASE } }
  }
  const ours = layer('ours', status, note('other', { layer: 'sites', id: 8 }), note('mine'))
  expect(noteIn(ours, 'sites:7')?.id).toBe('mine')
  expect(notesIn(ours, 'sites:9')).toEqual([])
})

test('one note drawn per feature: the top layer’s', () => {
  const top = layer('top', note('a'))
  const under = layer('under', note('b'), note('c', { layer: 'sites', id: 8 }))
  expect(shownNotes([top, under]).map((item) => item.id)).toEqual(['a', 'c'])
})
