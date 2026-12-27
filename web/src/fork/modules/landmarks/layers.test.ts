import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { landmarkLayers } from './layers.ts'
import { HEIGHT_KINDS, REPEATER_ICON, REPEATER_OFF_ICON, TOWER_KINDS, iconOf } from './landmarks.constants.ts'

describe('the landmarks’ layers', () => {
  it('have a sign for each kind', () => {
    const icons = [...HEIGHT_KINDS, ...TOWER_KINDS].map(iconOf).concat(REPEATER_ICON, REPEATER_OFF_ICON)
    expect(icons.filter((icon) => !existsSync(`src/icons/${icon}.svg`))).toEqual([])
  })

  it('are each switched by an entry of their own (no id starts with another)', () => {
    const ids = landmarkLayers().map((layer) => layer.id)
    const switchedTogether = ids.filter((id) => ids.some((other) => other !== id && id.startsWith(other)))
    expect(switchedTogether).toEqual([])
  })
})
