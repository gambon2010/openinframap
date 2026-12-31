import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { CopyButton } from './copy-button.tsx'

test('says it copied', async () => {
  const user = userEvent.setup()
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  render(<CopyButton text="the text">Copy it</CopyButton>)
  await user.click(screen.getByRole('button', { name: 'Copy it' }))
  expect(write).toHaveBeenCalledWith('the text')
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy()
})

test('says the browser refused', async () => {
  const user = userEvent.setup()
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('NotAllowedError'))
  render(<CopyButton text="the text">Copy it</CopyButton>)
  await user.click(screen.getByRole('button'))
  expect(await screen.findByRole('button', { name: /refused/ })).toBeTruthy()
})
