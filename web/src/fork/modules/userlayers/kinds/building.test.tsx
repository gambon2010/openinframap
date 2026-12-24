// A building copied with its floor plan: its card offers its floors (building.tsx).
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { building } from './building.tsx'
import { shownFloor } from '../map/floors.ts'
import type { UserFeature } from '../model/model.ts'

const copy = (floors?: UserFeature['properties']['floors']): UserFeature => ({
  type: 'Feature',
  id: 'b1',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0]
      ]
    ]
  },
  properties: { kind: 'building', ...(floors ? { floors } : {}) }
})

const cardOf = (item: UserFeature) =>
  building.card!(
    item,
    () => {},
    () => {}
  )

test('a chip a floor; clicked, that floor shown, clicked again, hidden', async () => {
  const plan = { levels: [-1, 0, 2], pieces: { type: 'FeatureCollection' as const, features: [] } }
  render(cardOf(copy(plan)))
  expect(screen.getAllByRole('button').map((chip) => chip.textContent)).toEqual(['-1', '0', '2'])
  const second = screen.getByRole('button', { name: '2' })
  await userEvent.click(second)
  expect(shownFloor('b1')).toBe(2)
  expect(second.getAttribute('aria-pressed')).toBe('true')
  await userEvent.click(second)
  expect(shownFloor('b1')).toBeUndefined()
})

test('copied without a floor plan: no floors on its card', () => {
  const { container } = render(cardOf(copy()))
  expect(container.childElementCount).toBe(0)
})
