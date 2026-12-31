import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { FIGURE_LIMITS, choosePreset, figuresOf, radioSettingsOf, reachQuestion } from './settings.ts'

const HERE: [number, number] = [7.75, 48.58]
const python = (file: string) => readFileSync(`../web-backend/src/fork/radio/${file}`, 'utf8')
const numbers = (text: string) => text.split(',').map((each) => Number(each.replaceAll('_', '')))

test('a radio as made: a walkie-talkie, everything counted', () => {
  const asked = new URLSearchParams(reachQuestion(HERE, radioSettingsOf(undefined)))
  expect(Object.fromEntries(asked)).toMatchObject({
    lon: '7.750000',
    frequency: '446',
    power: '0.5',
    antenna: '1.5',
    trees: '15',
    reflections: '1'
  })
})

test('without trees and buildings, no reflections either', () => {
  const asked = new URLSearchParams(reachQuestion(HERE, radioSettingsOf({ standing: false })))
  expect(asked.has('trees') || asked.has('buildings') || asked.has('reflections')).toBe(false)
})

test('a kind sets its figures; "Other" keeps them, to be changed', () => {
  const vehicle = radioSettingsOf(choosePreset('vehicle'))
  expect(vehicle).toMatchObject({ preset: 'vehicle', power: 25, antenna: 2 })
  expect({ ...vehicle, ...choosePreset('other') }).toEqual({ ...vehicle, preset: 'other' })
  expect(figuresOf('vehicle', vehicle)).not.toHaveProperty('antenna')
})

test('what can be typed is what the backend takes', () => {
  const routes = python('routes.py')
  const [lowest, highest] = numbers(/LOWEST_MHZ, HIGHEST_MHZ = (.*)/.exec(python('formula.py'))![1])
  expect(FIGURE_LIMITS.frequency).toEqual({ min: lowest, max: highest })
  for (const figure of ['power', 'gain', 'weakest', 'antenna', 'listener'] as const) {
    const [min, max] = numbers(new RegExp(`"${figure}": \\(([^)]*)\\)`).exec(routes)![1])
    expect(FIGURE_LIMITS[figure]).toEqual({ min, max })
  }
  const [min, max] = numbers(/ASSUMED_LIMITS = \(([^)]*)\)/.exec(routes)![1])
  expect(FIGURE_LIMITS.trees).toEqual({ min, max })
  expect(FIGURE_LIMITS.buildings).toEqual({ min, max })
})
