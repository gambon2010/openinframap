// Fork: the kinds of critical sites (schema/fork/site-kinds.sql): their categories and
// colours, their names, icons and key rows. What the map draws with them: style.ts.
import { t } from '../../core/i18n.ts'
import {
  SHELTER,
  SHELTER_COLOUR,
  SHELTER_KINDS,
  SHELTER_TYPES,
  shelterKind,
  shelterLabel
} from './shelters.ts'

/** The categories that are infrastructure (docs/STYLE.md, "One thing, one place"): their
 * layers' names start as upstream's do, so its Data layers entries switch them. */
export const LAYER_IDS: { [category: string]: string } = { oil_gas: 'petroleum_tanks', water: 'water_dams' }

export const site_colours: { [category: string]: string } = {
  health: '#D32F2F',
  government: '#A67C00',
  police: '#1A237E',
  religion: '#6A1B9A',
  fuel: '#E65100',
  transport: '#455A64',
  military: '#2E7D32',
  food: '#795548',
  water_waste: '#00838F',
  oil_gas: '#E65100',
  water: '#00838F',
  shelter: SHELTER_COLOUR
}

// category -> kinds (schema/fork/site-kinds.sql), in the order the key lists them. A kind
// listed under two categories (military airfields: Transport and Military) has one
// tick box in both sections and is drawn by both categories' layers (shared_kinds).
export const site_kinds: { [category: string]: string[] } = {
  health: [
    'hospital',
    'clinic',
    'pharmacy',
    'health_centre',
    'nursing_home',
    'laboratory',
    'dialysis',
    'blood_donation',
    'fire_station',
    'ambulance',
    'siren'
  ],
  police: ['gendarmerie', 'police_national', 'police_municipal', 'police', 'customs', 'border'],
  government: [
    'national',
    'prefecture',
    'townhall',
    'tax',
    'social',
    'employment',
    'government',
    'courthouse',
    'prison',
    'embassy',
    'university'
  ],
  religion: ['christian', 'muslim', 'jewish', 'buddhist', 'worship'],
  fuel: ['fuel'],
  transport: ['airport', 'airport_disused', 'military_airfield', 'port', 'rail_yard'],
  military: [
    'military_airfield',
    'military_naval_base',
    'military_base',
    'military_school',
    'military_office',
    'military_depot',
    'military_range',
    'military_fort',
    'military_radio',
    'military_research',
    'military_area',
    'military_airfield_disused',
    'military_disused'
  ],
  food: ['supermarket', 'convenience', 'wholesale', 'distribution', 'silo', 'slaughterhouse'],
  water_waste: ['landfill', 'weather'],
  oil_gas: ['storage_tank', 'tank_unknown'],
  water: ['dam'],
  shelter: SHELTER_KINDS
}

export function site_category_label(category: string): string {
  return (
    {
      health: t('sites.category.health', 'Health and emergency'),
      police: t('sites.category.police', 'Police, gendarmerie, customs'),
      government: t('sites.category.government', 'Government and public services'),
      religion: t('sites.category.religion', 'Places of worship'),
      fuel: t('sites.category.fuel', 'Fuel'),
      transport: t('sites.category.transport', 'Transport hubs'),
      military: t('sites.category.military', 'Military'),
      food: t('sites.category.food', 'Food supply'),
      water_waste: t('sites.category.waste-weather', 'Waste and weather'),
      oil_gas: t('key.petroleum', 'Petroleum'),
      water: t('key.water', 'Water'),
      shelter: t('sites.category.shelter', 'Shelters, social housing')
    }[category] || category
  )
}

export function site_kind_label(kind: string): string {
  return (
    {
      hospital: t('sites.kind.hospital', 'Hospital'),
      clinic: t('sites.kind.clinic-only', 'Clinic, day hospital'),
      pharmacy: t('sites.kind.pharmacy', 'Pharmacy'),
      health_centre: t('sites.kind.health-centre', 'Health centre, group practice'),
      nursing_home: t('sites.kind.nursing-home', 'Nursing home'),
      laboratory: t('sites.kind.laboratory', 'Medical laboratory'),
      dialysis: t('sites.kind.dialysis', 'Dialysis'),
      blood_donation: t('sites.kind.blood-donation', 'Blood donation'),
      fire_station: t('sites.kind.fire-station', 'Fire station'),
      gendarmerie: t('sites.kind.gendarmerie', 'Gendarmerie'),
      police_national: t('sites.kind.police-national', 'National police (commissariat)'),
      police_municipal: t('sites.kind.police-municipal', 'Municipal police'),
      police: t('sites.kind.police', 'Police (force not given)'),
      ambulance: t('sites.kind.ambulance', 'Ambulance station'),
      siren: t('sites.kind.siren', 'Warning siren'),
      national: t('sites.kind.national', 'National institution (parliament, ministry)'),
      prefecture: t('sites.kind.prefecture', 'Prefecture'),
      townhall: t('sites.kind.townhall', 'Town hall'),
      tax: t('sites.kind.tax', 'Tax office, public treasury'),
      social: t('sites.kind.social', 'Social security, family allowances (CAF)'),
      employment: t('sites.kind.employment', 'Employment agency'),
      customs: t('sites.kind.customs', 'Customs'),
      government: t('sites.kind.government', 'Other government office'),
      courthouse: t('sites.kind.courthouse', 'Courthouse'),
      prison: t('sites.kind.prison', 'Prison'),
      embassy: t('sites.kind.embassy', 'Embassy, consulate'),
      university: t('sites.kind.university', 'University'),
      christian: t('sites.kind.christian', 'Church (Christian)'),
      muslim: t('sites.kind.muslim', 'Mosque'),
      jewish: t('sites.kind.jewish', 'Synagogue'),
      buddhist: t('sites.kind.buddhist', 'Buddhist temple'),
      worship: t('sites.kind.worship', 'Other place of worship (Hindu, Sikh...)'),
      hindu: t('sites.kind.hindu', 'Hindu temple'),
      sikh: t('sites.kind.sikh', 'Sikh gurdwara'),
      fuel: t('sites.kind.fuel', 'Fuel station'),
      storage_tank: t('sites.kind.storage-tank', 'Storage tank (fuel, gas)'),
      tank_unknown: t('sites.kind.tank-unknown', 'Tank, contents not given'),
      airport: t('sites.kind.airport', 'Airport, airfield (civil; grey: closed)'),
      airport_disused: t('sites.kind.airport-disused', 'Closed airfield (civil)'),
      port: t('sites.kind.port', 'Port, harbour'),
      border: t('sites.kind.border', 'Border control'),
      rail_yard: t('sites.kind.rail-yard', 'Rail yard'),
      military_area: t('sites.kind.military-area', 'Other military area'),
      military_airfield: t('sites.kind.military-airfield', 'Military airfield, air base (grey: former)'),
      military_naval_base: t('sites.kind.military-naval-base', 'Naval base, arsenal'),
      military_base: t('sites.kind.military-base', 'Barracks, army base'),
      military_school: t('sites.kind.military-school', 'Military school'),
      military_office: t('sites.kind.military-office', 'Military office, recruitment, checkpoint'),
      military_depot: t('sites.kind.military-depot', 'Ammunition, fuel, supply depot'),
      military_range: t('sites.kind.military-range', 'Range, training ground'),
      military_fort: t('sites.kind.military-fort', 'Fort, fortification in use'),
      military_radio: t('sites.kind.military-radio', 'Radar, radio, signal station'),
      military_research: t('sites.kind.military-research', 'Research, test, weapons establishment'),
      military_airfield_disused: t('sites.kind.military-airfield-disused', 'Former military airfield'),
      military_disused: t('sites.kind.military-disused', 'Disused military site or fortification'),
      silo: t('sites.kind.silo', 'Silo'),
      slaughterhouse: t('sites.kind.slaughterhouse', 'Slaughterhouse'),
      distribution: t('sites.kind.distribution', 'Distribution centre'),
      supermarket: t('sites.kind.supermarket', 'Supermarket'),
      convenience: t('sites.kind.convenience', 'Convenience store'),
      wholesale: t('sites.kind.wholesale', 'Wholesaler, cash & carry'),
      dam: t('sites.kind.dam', 'Dam'),
      landfill: t('sites.kind.landfill', 'Landfill'),
      weather: t('sites.kind.weather', 'Weather station, radar')
    }[kind] ||
    shelterLabel(kind) ||
    kind
  )
}

// The icon for each kind, spelled out (not concatenated) so the key's hiding can
// match an icon name in it.
// Hindu and Sikh temples (a dozen in France): no Maki icon, the generic one.
const SHARED_ICONS: Record<string, string> = { hindu: 'site_worship', sikh: 'site_worship' }

/** A kind's icon (its key row's too). */
export function kind_icon(kind: string): string {
  return SHARED_ICONS[kind] ?? `site_${kind}`
}

/** Kinds without a key row of their own, shown and hidden with another kind's:
 * closed airfields (a grey icon) with the open ones, so the airfield rows show
 * every airfield. */
const KEY_ROW_OF: Record<string, string> = {
  airport_disused: 'airport',
  military_airfield_disused: 'military_airfield'
}

/** The kinds a category's key lists, a row each. */
export function key_kinds(category: string): string[] {
  if (category === SHELTER) return SHELTER_TYPES.map(shelterKind)
  return site_kinds[category].filter((kind) => !KEY_ROW_OF[kind])
}

/** The icons a kind's key row shows and hides: its own, and those of the kinds
 * without a row of their own that go with it. */
export function key_icons(kind: string): string[] {
  const with_it = Object.keys(KEY_ROW_OF).filter((other) => KEY_ROW_OF[other] === kind)
  return [kind, ...with_it].map(kind_icon)
}

/** Every kind once (a shared kind is listed under two categories). */
export const all_kinds = [...new Set(Object.values(site_kinds).flat())]

/** Kinds whose key row is unticked at first: disused fortifications, tanks that don't say
 * what they hold and the health places one rarely looks for (many of each). */
export const HIDDEN_AT_FIRST = [
  'military_disused',
  'tank_unknown',
  'health_centre',
  'nursing_home',
  'laboratory',
  'dialysis',
  'blood_donation'
]

/** Kinds listed under more than one category. */
export const shared_kinds = all_kinds.filter(
  (kind) => Object.values(site_kinds).filter((kinds) => kinds.includes(kind)).length > 1
)
