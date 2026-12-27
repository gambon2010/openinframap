import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { contourCard } from './contour-card.tsx'
import { CONTOURS_SOURCE } from './terrain.constants.ts'

const card = (source: string, properties: Record<string, unknown>) => contourCard({ source, properties })

describe('a clicked contour line', () => {
  it('says its height', () => {
    const { container } = render(card(CONTOURS_SOURCE, { ele: 300, kind: 'index' }))
    expect(container.textContent).toBe('Contour lineElevation300 m')
  })

  it('says it runs round a hollow', () => {
    const { container } = render(card(CONTOURS_SOURCE, { ele: 250, depression: true }))
    expect(container.textContent).toContain('hollow')
  })

  it('leaves the other features to their own cards', () => {
    expect(card('basemap', { ele: 300 })).toBeUndefined()
  })
})
