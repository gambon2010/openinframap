// Fork: INSEE's workforce bands (tranche d'effectifs): a company's establishment's
// employees, as a range, the smallest first.
export const WORKFORCE_BANDS: [band: string, employees: string][] = [
  ['00', '0'],
  ['01', '1–2'],
  ['02', '3–5'],
  ['03', '6–9'],
  ['11', '10–19'],
  ['12', '20–49'],
  ['21', '50–99'],
  ['22', '100–199'],
  ['31', '200–249'],
  ['32', '250–499'],
  ['41', '500–999'],
  ['42', '1,000–1,999'],
  ['51', '2,000–4,999'],
  ['52', '5,000–9,999'],
  ['53', '10,000+']
]

const EMPLOYEES = new Map(WORKFORCE_BANDS)

/** A band's employees; an unknown band as given; none when not known. */
export function workforceText(band: string | null): string | undefined {
  return band ? (EMPLOYEES.get(band) ?? band) : undefined
}
