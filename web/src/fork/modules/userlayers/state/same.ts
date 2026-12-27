// Fork: whether two values are the same as the server would keep them: the order of an
// object's keys doesn't count (PostgreSQL's jsonb changes it), nor a key with nothing in it.

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every((key) => same(a[key], b[key]))
}

// The decimals PostGIS gives back (ST_AsGeoJSON): a tenth of a millimetre.
const DECIMALS = 9

/** A geometry with the decimals the server keeps, so it comes back the same. */
export function asKept<T>(geometry: T): T {
  const round = (_key: string, value: unknown) =>
    typeof value === 'number' ? Number(value.toFixed(DECIMALS)) : value
  return JSON.parse(JSON.stringify(geometry, round)) as T
}
