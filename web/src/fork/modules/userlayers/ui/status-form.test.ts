// A status's form (status-form.ts).
import { expect, test, vi } from 'vitest'
import { stateChips, statusRows } from './status-form.ts'
import type { FeatureStatus } from '../model/status.types.ts'

const status: FeatureStatus = {
  state: 'damaged',
  unconfirmed: true,
  seen_at: '2026-12-23T10:00:00.000Z',
  about: { layer: 'sites', id: 1 }
}

test('a state picked; the lit one clicked takes it off', () => {
  const picked = vi.fn()
  const chips = [...stateChips('damaged', picked).querySelectorAll('button')]
  expect(chips.filter((c) => c.classList.contains('oim-on')).map((c) => c.textContent)).toEqual(['Damaged'])
  chips[0].click()
  chips[2].click()
  expect(picked.mock.calls).toEqual([['working'], [null]])
})

test('confirmed, and when it was seen', () => {
  const change = vi.fn()
  const [confirmed, seen] = statusRows(status, change)
  const tick = confirmed.querySelector('input')!
  expect(tick.checked).toBe(true)
  tick.checked = false
  tick.dispatchEvent(new Event('change'))
  expect(change).toHaveBeenLastCalledWith({ unconfirmed: undefined })
  seen.querySelector<HTMLButtonElement>('[data-field="seen_at"]')!.click()
  const time = seen.querySelector('input')!
  time.value = '2026-12-22T08:30'
  time.dispatchEvent(new Event('change'))
  expect(change).toHaveBeenLastCalledWith({ seen_at: new Date('2026-12-22T08:30').toISOString() })
  time.value = ''
  time.dispatchEvent(new Event('change'))
  expect(change).toHaveBeenCalledTimes(2)
})
