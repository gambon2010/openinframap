// Fork: France's départements by region, as the opening hours reader names them: school
// holidays go by region, and three départements have public holidays of their own.

const REGIONS: Record<string, string> = {
  'Auvergne-Rhône-Alpes': '01 03 07 15 26 38 42 43 63 69 73 74',
  'Bourgogne-Franche-Comté': '21 25 39 58 70 71 89 90',
  Bretagne: '22 29 35 56',
  'Centre-Val de Loire': '18 28 36 37 41 45',
  Corse: '20 2A 2B',
  'Grand Est': '08 10 51 52 54 55 57 67 68 88',
  'Hauts-de-France': '02 59 60 62 80',
  'Île-de-France': '75 77 78 91 92 93 94 95',
  Normandie: '14 27 50 61 76',
  'Nouvelle-Aquitaine': '16 17 19 23 24 33 40 47 64 79 86 87',
  Occitanie: '09 11 12 30 31 32 34 46 48 65 66 81 82',
  'Pays de la Loire': '44 49 53 72 85',
  "Provence-Alpes-Côte d'Azur": '04 05 06 13 83 84'
}

/** Those with Good Friday and 26 December as public holidays. */
const WITH_OWN_HOLIDAYS: Record<string, string> = { '57': 'Moselle', '67': 'Bas-Rhin', '68': 'Haut-Rhin' }

const REGION_OF = new Map(
  Object.entries(REGIONS).flatMap(([region, codes]) =>
    codes.split(' ').map((code) => [code, region] as const)
  )
)

/** A département's region ("67": Grand Est); undefined outside metropolitan France. */
export function regionOf(department: string): string | undefined {
  return REGION_OF.get(department)
}

/** Whose public holidays a département has: its own, else its region's. */
export function publicHolidaysOf(department: string): string | undefined {
  return WITH_OWN_HOLIDAYS[department] ?? regionOf(department)
}
