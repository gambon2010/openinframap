import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PoiDetails } from '../types.ts'
import { DetailsTable } from './details.tsx'
import { OpeningHours } from './opening-hours.tsx'
import { placeRows, webAddress } from './place-card.tsx'

const textOf = (details: PoiDetails) =>
  render(<DetailsTable rows={placeRows(details)} />).container.textContent ?? ''

test('a restaurant: what its trade calls for', () => {
  const said = textOf({
    cuisine: 'italian;french_tacos',
    takeaway: 'yes',
    delivery: 'no',
    outdoor_seating: 'sidewalk',
    wheelchair: 'limited',
    cards: 'yes',
    cash: 'yes'
  })
  expect(said).toContain('italian, french tacos')
  expect(said).toContain('takeaway, outdoor seating')
  expect(said).not.toContain('delivery')
  expect(said).toContain('Gets in partly')
  expect(said).toContain('Cash and card')
})

test('nothing known, nothing shown', () => {
  expect(textOf({})).toBe('')
  expect(textOf({ wheelchair: 'unknown', takeaway: 'no' })).toBe('')
})

test('a website without its start still opens on its own', () => {
  expect(webAddress('www.molsheim.fr')).toBe('https://www.molsheim.fr')
  expect(webAddress('http://molsheim.fr')).toBe('http://molsheim.fr')
})

test('the week unfolds, with when the hours were checked', async () => {
  render(<OpeningHours said={[{ value: '24/7', sources: [] }]} department="75" checked="2025-03-04" />)
  await userEvent.click(await screen.findByRole('button', { name: /day and night/ }))
  expect(screen.getAllByRole('row')).toHaveLength(7)
  expect(screen.getByText(/Last checked on .*2025/)).toBeTruthy()
})

test('hours that cannot be read are shown as written', async () => {
  const { container } = render(
    <OpeningHours said={[{ value: 'ouvert de 9h à 21h en été', sources: [] }]} department="75" />
  )
  await new Promise((done) => setTimeout(done, 50))
  expect(container.textContent).toBe('ouvert de 9h à 21h en été')
  expect(screen.queryByRole('button')).toBeNull()
})

test('two sources: open or closed only when they agree', async () => {
  const day = { value: '24/7', sources: ['OpenStreetMap'] }
  const never = { value: 'closed', sources: ['FINESS'] }
  const { rerender } = render(<OpeningHours said={[day, never]} department="75" />)
  await userEvent.click(await screen.findByRole('button', { name: /The sources differ/ }))
  expect(screen.getByText('FINESS')).toBeTruthy()
  rerender(<OpeningHours said={[day, { value: 'Mo-Su 00:00-24:00', sources: ['FINESS'] }]} department="75" />)
  expect(await screen.findByRole('button', { name: /^Open/ })).toBeTruthy()
})
