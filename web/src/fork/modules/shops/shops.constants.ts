// Fork: the shops' and services' source, layer, families and signs (docs/STYLE.md, "Shops
// and services").

/** Tegola's shops map (schema/fork/poi.sql, the view shop) and its one layer. */
export const SHOPS_SOURCE = 'shops'
export const SHOPS_SOURCE_LAYER = 'shop'
export const SHOPS_MIN_ZOOM = 16
/** The last tiles: every place is in them. */
export const SHOPS_MAX_ZOOM = 17

/** The Data layers entry and its map layer. */
export const SHOPS_SWITCHER_ID = 'shops'
export const SHOPS_LAYER = 'shops'

/** The families (schema/fork/poi-families.sql), in the key's order. */
export const FAMILIES = ['food', 'eat', 'shop', 'service', 'stay', 'leisure'] as const
export type Family = (typeof FAMILIES)[number]

/** A family's own sign: its trades' without one (web/src/icons/shop_*.svg, made by
 * scripts/make_shop_icons.py). */
export const signOf = (family: Family) => `shop_${family}`

/** The trades with a sign of their own in their family's colour: sign -> what they are. */
export const TRADE_SIGNS: Record<Family, Record<string, string[]>> = {
  food: {
    bakery: ['bakery', 'pastry'],
    slaughterhouse: ['butcher'],
    alcohol_shop: ['alcohol', 'wine', 'winery', 'brewery', 'distillery', 'beverages'],
    confectionery: ['confectionery', 'chocolate'],
    farm: ['farm']
  },
  eat: {
    fast_food: ['fast_food', 'food_court'],
    cafe: ['cafe'],
    bar: ['bar', 'hookah_lounge'],
    beer: ['pub', 'biergarten'],
    ice_cream: ['ice_cream'],
    nightclub: ['nightclub']
  },
  shop: {
    clothing_store: ['clothes', 'boutique', 'fabric'],
    shoe: ['shoes'],
    jewelry_store: ['jewelry', 'jeweller'],
    watch: ['watches', 'watchmaker', 'clockmaker'],
    hardware: ['doityourself', 'hardware', 'trade', 'paint', 'tiles'],
    furniture: ['furniture', 'interior_decoration', 'bed', 'kitchen'],
    mobile_phone: ['mobile_phone', 'electronics', 'computer', 'telecommunication'],
    florist: ['florist'],
    garden_centre: ['garden_centre', 'agrarian'],
    gift: ['gift', 'toys', 'games'],
    optician: ['optician'],
    car: ['car', 'car_parts', 'tyres'],
    bicycle: ['bicycle'],
    library: ['books', 'newsagent', 'stationery']
  },
  service: {
    bank: ['bank', 'atm', 'bureau_de_change', 'money_transfer'],
    post: ['post_office', 'post_depot'],
    hairdresser: ['hairdresser'],
    doctor: ['doctors', 'doctor', 'nurse', 'midwife', 'physiotherapist', 'podiatrist'],
    dentist: ['dentist'],
    veterinary: ['veterinary'],
    car_repair: ['car_repair', 'motorcycle_repair', 'vehicle_inspection'],
    car_rental: ['car_rental', 'car_sharing'],
    bicycle_share: ['bicycle_rental'],
    laundry: ['laundry', 'dry_cleaning'],
    toilet: ['toilets'],
    home: ['estate_agent']
  },
  stay: { campsite: ['camp_site', 'caravan_site'] },
  leisure: {
    cinema: ['cinema'],
    museum: ['museum', 'exhibition_centre'],
    library: ['library', 'toy_library'],
    art_gallery: ['gallery', 'arts_centre'],
    fitness_centre: ['fitness_centre', 'sports_centre', 'sports_hall'],
    swimming: ['swimming_pool', 'water_park'],
    zoo: ['zoo', 'aquarium'],
    golf: ['golf_course', 'miniature_golf'],
    stadium: ['stadium'],
    horse_riding: ['horse_riding'],
    bowling_alley: ['bowling_alley'],
    casino: ['casino'],
    amusement_park: ['theme_park']
  }
}

/** All of a family's signs: what its row of the key hides. */
export function signsOf(family: Family): string[] {
  return [signOf(family), ...Object.keys(TRADE_SIGNS[family]).map((trade) => `${signOf(family)}_${trade}`)]
}
