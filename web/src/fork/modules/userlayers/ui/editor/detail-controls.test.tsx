import { fireEvent, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, test } from 'vitest'
import type { Field } from '../../model/fields.types.ts'
import { DetailRow } from './detail-controls.tsx'

const speed: Field = { key: 'Z', label: 'Speed', input: 'number', quantity: 'speed', kinds: ['unit'] }
const direction: Field = { key: 'Q', label: 'Direction', input: 'number', quantity: 'angle', kinds: ['unit'] }
const date: Field = { key: 'W', label: 'Date-time group', input: 'datetime', kinds: ['unit'] }
const rating: Field = { key: 'J', label: 'Evaluation', input: 'rating', kinds: ['unit'] }

/** A row that keeps what it sets, as the card does, and all it set. */
function rowFor(field: Field, initial: string, removable = false) {
  const set: string[] = []
  function Kept() {
    const [value, setValue] = useState(initial)
    const change = (next: string) => {
      set.push(next)
      setValue(next)
    }
    return <DetailRow field={field} value={value} onChange={change} removable={removable} />
  }
  const { container } = render(<Kept />)
  return {
    set,
    row: container,
    input: () => container.querySelector('input')!,
    unit: () => container.querySelector('select')!
  }
}

/** Typed, then left. */
async function give(input: HTMLInputElement, text: string) {
  await userEvent.clear(input)
  await userEvent.type(input, text)
  await userEvent.tab()
}

beforeEach(() => localStorage.clear())

describe('an amount and its unit', () => {
  test('kept with the unit chosen beside it', async () => {
    const { set, input, unit } = rowFor(speed, '')
    await userEvent.selectOptions(unit(), 'kn')
    await give(input(), '30')
    expect(set).toEqual(['30 kn'])
    expect([input().value, unit().value]).toEqual(['30', 'kn'])
  })

  test("another unit: the number stays as typed, it isn't converted", async () => {
    const { set, input, unit } = rowFor(speed, '30 kn')
    await userEvent.selectOptions(unit(), 'km/h')
    expect(set).toEqual(['30 km/h'])
    expect(input().value).toBe('30')
  })

  test('kept before units could be chosen: shown in km/h', () => {
    const { input, unit } = rowFor(speed, '30')
    expect([input().value, unit().value]).toEqual(['30', 'km/h'])
  })
})

describe('a number outside what is allowed', () => {
  const slow: Field = { ...speed, min: 0, max: 100 }

  test('not kept, outlined, says why; allowed again, kept', async () => {
    const { set, input } = rowFor(slow, '30 km/h')
    await give(input(), '500')
    expect(set).toEqual([])
    expect(input().className).toBe('oim-ul-invalid')
    expect(input().title).toMatch(/^At most 100/)
    expect(input().value).toBe('500')
    await give(input(), '50')
    expect(set).toEqual(['50 km/h'])
    expect(input().className).toBe('')
  })
})

describe('a direction', () => {
  test('kept in degrees, typed and shown in mils', async () => {
    const { set, input, unit } = rowFor(direction, '90')
    await userEvent.selectOptions(unit(), 'mils')
    expect(input().value).toBe('1600')
    await give(input(), '3200')
    expect(set).toEqual(['180'])
  })
})

describe('a date', () => {
  test('in words, its input when clicked, words again when left', async () => {
    const { row, input } = rowFor(date, '301200ZOCT26')
    const words = () => row.querySelector('.oim-ul-detail-value')
    await userEvent.click(words()!)
    expect(input().type).toBe('datetime-local')
    expect(document.activeElement).toBe(input())
    fireEvent.blur(input())
    expect(row.querySelector('input')).toBeNull()
    expect(words()).not.toBeNull()
  })
})

describe('a rating', () => {
  test('its two halves; without a reliability, a credibility says F', async () => {
    const { set, row } = rowFor(rating, '')
    const [reliability, credibility] = row.querySelectorAll('select')
    await userEvent.selectOptions(credibility, '3')
    await userEvent.selectOptions(reliability, 'B')
    await userEvent.selectOptions(reliability, '')
    expect(set).toEqual(['F3', 'B3', ''])
  })
})

describe('its ×', () => {
  test("removes a detail added by mistake; a kind's own empty one has none", async () => {
    const added = rowFor(speed, ' ', true)
    await userEvent.click(added.row.querySelector('.oim-ul-row-remove')!)
    expect(added.set).toEqual([''])
    expect(rowFor(date, '').row.querySelector('.oim-ul-row-remove')).toBeNull()
  })
})
