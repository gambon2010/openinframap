import { expect, test } from 'vitest'
import { SHELTER_KINDS, SHELTER_TYPES, shelterIcons, shelterLabel, shelterLayers } from './shelters.ts'

test('every set of types is a kind, written as the database does', () => {
  expect(SHELTER_KINDS).toHaveLength(2 ** SHELTER_TYPES.length - 1)
  expect(SHELTER_KINDS).toContain('shelter_homeless_women')
  expect(SHELTER_KINDS).not.toContain('shelter_women_homeless')
})

test("a shelter of two types is drawn by both types' layers, and has both names", () => {
  const drawing = shelterLayers((id, sites) => ({ id, filter: sites }) as never)
    .filter((layer) =>
      JSON.stringify((layer as { filter: unknown }).filter).includes('"shelter_homeless_women"')
    )
    .map((layer) => layer.id)
  expect(drawing).toEqual(['sites_shelter_homeless', 'sites_shelter_women'])
  expect(shelterIcons('shelter_homeless_women')).toEqual(['site_shelter_homeless', 'site_shelter_women'])
  expect(shelterLabel('shelter_homeless_women')).toContain('; ')
})

test('another site is no shelter', () => {
  expect(shelterIcons('hospital')).toBeUndefined()
  expect(shelterLabel('hospital')).toBe('')
})
