import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { render } from '@testing-library/react'
import { expression } from '@maplibre/maplibre-gl-style-spec'
import { specConditions, type StyleLayer } from '../../ui/key/feature-hider.ts'
import { shopCard } from './card.tsx'
import { shopLayers } from './layers.ts'
import { openOnly } from './open-now.ts'
import { FAMILIES, SHOPS_LAYER, TRADE_SIGNS, signsOf } from './shops.constants.ts'

const evaluate = (rule: unknown, properties: Record<string, unknown>) => {
  const made = expression.createExpression(rule, 'layers[0].filter')
  if (made.result !== 'success') throw new Error(JSON.stringify(made.value))
  return made.value.evaluate({ zoom: 18 }, { type: 1, properties } as never)
}

test('every sign has its picture', () => {
  for (const sign of FAMILIES.flatMap(signsOf)) expect(existsSync(`src/icons/${sign}.svg`), sign).toBe(true)
})

test('a trade has one sign', () => {
  for (const family of FAMILIES) {
    const trades = Object.values(TRADE_SIGNS[family]).flat()
    expect(new Set(trades).size).toBe(trades.length)
  }
})

test('the sign: its trade, else its family', () => {
  const sign = (shopLayers()[0].layout as Record<string, unknown>)['icon-image']
  expect(evaluate(sign, { family: 'food', what: 'bakery' })).toBe('shop_food_bakery')
  expect(evaluate(sign, { family: 'eat', what: 'restaurant' })).toBe('shop_eat')
  expect(evaluate(sign, { family: 'shop', what: 'pet' })).toBe('shop_shop')
})

test("a family's row hides its trades, not the others'", () => {
  const conditions = specConditions({ icon: signsOf('food') }, shopLayers() as unknown as StyleLayer[])
  const keep = conditions.get(SHOPS_LAYER)
  expect(evaluate(keep, { family: 'food', what: 'bakery' })).toBe(false)
  expect(evaluate(keep, { family: 'food', what: 'cheese' })).toBe(false)
  expect(evaluate(keep, { family: 'service', what: 'bank' })).toBe(true)
})

test('open now: those whose hours, where they are, are open', () => {
  const keep = openOnly(['67|24/7'])
  expect(evaluate(keep, { department: '67', opening_hours: '24/7' })).toBe(true)
  expect(evaluate(keep, { department: '75', opening_hours: '24/7' })).toBe(false)
  expect(evaluate(keep, {})).toBe(false)
})

test('the card: its name, what it is, what is known', () => {
  const properties = { name: 'Paul', what: 'bakery', kind_en: 'bakery', phone: '03 88 00 00 00' }
  const card = shopCard({ layer: { id: SHOPS_LAYER } as never, properties })
  const text = render(<>{card}</>).container.textContent
  expect(text).toContain('Paul')
  expect(text).toContain('Bakery')
  expect(text).toContain('03 88 00 00 00')
  expect(shopCard({ layer: { id: 'power_line' } as never, properties })).toBeUndefined()
})
