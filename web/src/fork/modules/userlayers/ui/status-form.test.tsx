// A status's form (status-form.tsx).
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { FeatureStatus } from '../model/status.types.ts'
import { StateChips, StatusRows } from './status-form.tsx'

const status: FeatureStatus = {
  state: 'damaged',
  unconfirmed: true,
  seen_at: '2026-12-23T10:00:00.000Z',
  about: { layer: 'sites', id: 1 }
}

test('a state picked; the lit one clicked takes it off', async () => {
  const picked = vi.fn()
  render(<StateChips current="damaged" onPick={picked} />)
  const lit = screen.getAllByRole('button', { pressed: true })
  expect(lit.map((chip) => chip.textContent)).toEqual(['Damaged'])
  await userEvent.click(screen.getByRole('button', { name: 'Working' }))
  await userEvent.click(lit[0])
  expect(picked.mock.calls).toEqual([['working'], [null]])
})

test('confirmed, and when it was seen', async () => {
  const change = vi.fn()
  const { container } = render(<StatusRows status={status} onChange={change} />)
  const tick = screen.getByRole<HTMLInputElement>('checkbox')
  expect(tick.checked).toBe(true)
  await userEvent.click(tick)
  expect(change).toHaveBeenLastCalledWith({ unconfirmed: undefined })
  await userEvent.click(container.querySelector('[data-field="seen_at"]')!)
  const time = container.querySelector<HTMLInputElement>('input[type="datetime-local"]')!
  time.value = '2026-12-22T08:30'
  fireEvent(time, new Event('change'))
  expect(change).toHaveBeenLastCalledWith({ seen_at: new Date('2026-12-22T08:30').toISOString() })
  time.value = ''
  fireEvent(time, new Event('change'))
  expect(change).toHaveBeenCalledTimes(2)
})
