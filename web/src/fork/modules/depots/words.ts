// Fork: the depots' words: what each is used for, what says so, what it may store.
import { t } from '../../core/i18n.ts'

export function labelOfUse(use: string): string {
  const labels: Record<string, string> = {
    food: t('depots.use.food', 'Food'),
    food_cold: t('depots.use.food-cold', 'Chilled and frozen food'),
    drinks: t('depots.use.drinks', 'Drinks'),
    supermarket: t('depots.use.supermarket', 'Supermarket chain'),
    farming: t('depots.use.farming', 'Farming: grain, seeds, feed, fertiliser'),
    medical: t('depots.use.medical', 'Medicines and medical goods'),
    dangerous: t('depots.use.dangerous', 'Dangerous goods, chemicals'),
    vehicles: t('depots.use.vehicles', 'Cars, tyres and spare parts'),
    technology: t('depots.use.technology', 'Electronics, electrical goods, machines'),
    building: t('depots.use.building', 'Building materials, tools'),
    home: t('depots.use.home', 'Household, hygiene and leisure goods'),
    clothes: t('depots.use.clothes', 'Clothes, shoes, textiles'),
    paper: t('depots.use.paper', 'Paper, packaging, books'),
    parcels: t('depots.use.parcels', 'Parcels and express'),
    general: t('depots.use.general', 'Several kinds of goods'),
    unknown: t('depots.use.unknown', 'Use unknown'),
    factory: t('depots.use.factory', "A factory's own store")
  }
  return labels[use] ?? use
}

/** What a depot's use comes from (depots.sql's basis), the surest first. */
export function basisLabel(basis: string): string {
  const labels: Record<string, string> = {
    document: t('depots.basis.document', 'Stated in an official document'),
    web: t('depots.basis.web', 'Found on the web'),
    words: t('depots.basis.words', "The company's own description of its activity"),
    food_list: t('depots.basis.food-list', 'On the list of approved food sites'),
    activity: t('depots.basis.activity', "The company's declared activity"),
    name: t('depots.basis.name', "The company's name")
  }
  return labels[basis] ?? basis
}

/** What the rubriques of the ICPE register that say something of the goods allow, one
 * wording for those alike. */
function rubriqueGoods(): Record<string, string> {
  const cold = t('depots.may.cold', 'chilled or frozen goods')
  const plastics = t('depots.may.plastics', 'plastics, rubber, tyres')
  const flammable = t('depots.may.flammable', 'flammable liquids')
  const aerosols = t('depots.may.aerosols', 'aerosols')
  const toxic = t('depots.may.toxic', 'toxic products')
  const water = t('depots.may.water', 'products dangerous for water')
  const oxidising = t('depots.may.oxidising', 'oxidising products')
  return {
    1511: cold,
    1530: t('depots.may.paper', 'paper and cardboard'),
    1532: t('depots.may.wood', 'wood'),
    2160: t('depots.may.grain', 'grain'),
    2171: t('depots.may.compost', 'fertiliser and compost'),
    2662: plastics,
    2663: plastics,
    1436: flammable,
    4330: flammable,
    4331: flammable,
    4320: aerosols,
    4321: aerosols,
    4110: toxic,
    4120: toxic,
    4130: toxic,
    4140: toxic,
    4150: toxic,
    4220: t('depots.may.explosives', 'explosives'),
    4440: oxidising,
    4441: oxidising,
    4510: water,
    4511: water,
    4718: t('depots.may.gas', 'flammable gas'),
    4755: t('depots.may.spirits', 'spirits'),
    4801: t('depots.may.coal', 'coal, charcoal, bitumen')
  }
}

/** What a depot is allowed to store besides ordinary goods: "paper and cardboard,
 * aerosols" ("1510,1530,4320"). Undefined when nothing says. */
export function mayStore(rubriques: string | undefined): string | undefined {
  const goods = rubriqueGoods()
  const listed = (rubriques ?? '').split(',').map((number) => goods[number])
  const said = [...new Set(listed.filter(Boolean))]
  return said.length ? said.join(', ') : undefined
}
