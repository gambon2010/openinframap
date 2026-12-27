import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { IdentityChoice } from './identity-choice.tsx'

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
