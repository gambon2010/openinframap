import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { PromptSelect, TextField } from './form.tsx'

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
