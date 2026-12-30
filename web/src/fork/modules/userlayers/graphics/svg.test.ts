import { expect, test } from 'vitest'
import { graphicSvg } from './svg.ts'

const MISSILE_ZONE = 'GFGPAAM--------'
const PHASE_LINE = 'GFGPGLP--------'
const HEADING = 'GFGPAL---------'

test('fields nobody filled in ("MIN ALT:") are not written', async () => {
  const drawn = await graphicSvg(MISSILE_ZONE)
  expect(drawn?.labels).toEqual(['MEZ'])
  expect(drawn?.svg).not.toContain('MIN ALT')
})

test('the labels at the ends of a line are inside the picture', async () => {
  const drawn = await graphicSvg(PHASE_LINE)
  const picture = new DOMParser().parseFromString(drawn!.svg, 'image/svg+xml').documentElement
  const [left, , width] = picture.getAttribute('viewBox')!.split(' ').map(Number)
  const middles = [...picture.querySelectorAll('text')].map((text) => Number(text.getAttribute('x')))
  expect(middles.length).toBe(2)
  const letter = 6
  expect(Math.min(...middles) - letter).toBeGreaterThan(left)
  expect(Math.max(...middles) + letter).toBeLessThan(left + width)
})

test('nothing for a heading of the catalogue', async () => {
  expect(await graphicSvg(HEADING)).toBeNull()
})
