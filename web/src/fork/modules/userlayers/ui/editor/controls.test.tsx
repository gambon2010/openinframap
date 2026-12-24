import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { IdentityChoice, PromptSelect, TextField } from './controls.tsx'

describe('an identity chosen with its frame', () => {
  test('shows the one chosen, and lists the others with theirs', async () => {
    const chosen = vi.fn()
    render(<IdentityChoice value="F" onChange={chosen} field="identity" />)
    const button = screen.getByRole('button')
    expect(button.textContent).toContain('Friend')
    expect(button.querySelector('svg')).not.toBeNull()
    await userEvent.click(button)
    const lines = within(screen.getByRole('menu')).getAllByRole('button')
    expect(lines.every((line) => line.querySelector('svg'))).toBe(true)
    await userEvent.click(lines.find((line) => line.textContent?.includes('Hostile'))!)
    expect(chosen.mock.calls).toEqual([['H']])
  })

  test('several different: says so, no frame', () => {
    render(<IdentityChoice value="" onChange={() => {}} field="bulk-identity" unchosen="(mixed)" />)
    const button = screen.getByRole('button')
    expect(button.textContent).toContain('(mixed)')
    expect(button.querySelector('svg')).toBeNull()
  })
})

test('a dropdown that adds something: back on its first line once chosen', async () => {
  const added = vi.fn()
  render(<PromptSelect prompt="+ Add…" options={[['Z', 'Speed']]} onChange={added} field="add" />)
  const select = screen.getByRole<HTMLSelectElement>('combobox')
  await userEvent.selectOptions(select, 'Z')
  expect(added.mock.calls).toEqual([['Z']])
  expect(select.value).toBe('')
})

test('a text: kept once left, without the spaces around it', async () => {
  const kept = vi.fn()
  render(<TextField value="" onChange={kept} field="title" />)
  await userEvent.type(screen.getByRole('textbox'), ' 2nd Bn ')
  expect(kept).not.toHaveBeenCalled()
  await userEvent.tab()
  expect(kept.mock.calls).toEqual([['2nd Bn']])
})
