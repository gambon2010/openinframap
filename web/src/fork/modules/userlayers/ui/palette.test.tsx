// The picker (palette.tsx): a graphic with two versions.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { PersonalSettings } from '../state/personal.ts'
import { NO_MARKS } from './palette.constants.ts'
import { Palette } from './palette.tsx'

/** The renderer is loaded the first time. */
const LOADING_MS = 20_000

test(
  'one row of the shared name, a button for each version, which is remembered',
  async () => {
    const picked = vi.fn()
    const personal = new PersonalSettings()
    vi.spyOn(personal, 'save').mockImplementation(() => undefined)
    render(
      <Palette
        mode="graphics"
        choices={{ affiliation: 'H', planned: false, unit: NO_MARKS }}
        onChoose={() => undefined}
        onPick={picked}
        personal={personal}
        onPersonalChange={() => undefined}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Tasks' }))
    await screen.findByText('Block', undefined, { timeout: LOADING_MS })
    await userEvent.click(screen.getByRole('button', { name: 'Block (obstacle)' }))
    expect(picked).toHaveBeenCalledWith({
      sidc: 'GHMPOEB--------',
      name: 'Block (obstacle)',
      geometry: 'M'
    })
    expect(personal.data.recent[0]).toBe('G*M*OEB--------')
  },
  LOADING_MS
)
