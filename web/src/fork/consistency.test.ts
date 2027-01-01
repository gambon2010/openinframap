// Checks that catch a feature added only half-way: a tile layer nothing draws, a
// map layer the layer switcher can't turn off, a label layer that isn't one.
import { FOLLOWS } from './modules/extra/follow.ts'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import extra from './modules/extra/index.tsx'
import depots from './modules/depots/index.tsx'
import shops from './modules/shops/index.tsx'
import landmarks from './modules/landmarks/index.tsx'
import sites from './modules/sites/index.tsx'
import satellite from './modules/satellite/index.ts'
import roads from './modules/roads/index.ts'
import grid from './modules/grid/index.tsx'
import buildings from './modules/buildings/index.tsx'
import terrain from './modules/terrain/index.ts'
import indoor from './modules/indoor/index.tsx'
import userlayers from './modules/userlayers/index.tsx'
import { type StyleLayer, specConditions } from './ui/key/feature-hider.ts'
import { EXTRA_LINES_SOURCE } from './modules/extra/extra.constants.ts'

const MODULES = [extra, landmarks, sites, depots, shops, satellite, roads, grid, buildings, indoor]
const BACKEND_SOURCES = ['basemap', 'transit', EXTRA_LINES_SOURCE]
// Upstream's layer switcher entries that fork layers join (openinframap.ts).
const UPSTREAM_PREFIXES = ['power_', 'petroleum_', 'boundaries_', 'water_']

/** Layer names defined in a Tegola layers file (the "  - name:" entries). */
function tegolaLayers(file: string): string[] {
  return [...readFileSync(file, 'utf8').matchAll(/^ {2}- name: (\w+)$/gm)].map((m) => m[1])
}

const forkStyleLayers = MODULES.flatMap((m) => m.layers?.() ?? [])

test("every tile layer the fork adds is drawn, and every style draws one that's served", () => {
  const forkTiles = tegolaLayers('../tegola/layers.fork.yml')
  const allTiles = new Set([...forkTiles, ...tegolaLayers('../tegola/layers.yml')])
  const used = new Set(
    forkStyleLayers
      // Drawn from the backend's tiles (the background map's; the trams' lanes, LOOM's;
      // Agence ORE's lines, their own file), not Tegola's.
      .filter((l) => !('source' in l) || !BACKEND_SOURCES.includes(l.source as string))
      .map((l) => ('source-layer' in l ? l['source-layer'] : undefined))
      .filter(Boolean)
  )
  expect(forkTiles.length).toBeGreaterThan(5) // the files were read
  expect(forkTiles.filter((name) => !used.has(name))).toEqual([])
  expect([...used].filter((name) => !allTiles.has(name as string))).toEqual([])
})

test('every fork map layer can be turned off in the layer switcher', () => {
  const prefixes = MODULES.flatMap((m) => m.switcherGroups?.() ?? []).flatMap((g: LayerGroup | Layer) =>
    'layers' in g ? g.layers.map((l) => l.prefix) : [(g as Layer).prefix]
  )
  expect(prefixes.length).toBeGreaterThan(5)
  prefixes.push(...UPSTREAM_PREFIXES)
  // Background imagery is chosen in Settings, not in the layer switcher. Open data
  // completing a category follows that category's entry (modules/extra/follow.ts),
  // which must itself be switchable.
  for (const [, category] of FOLLOWS) expect(prefixes).toContain(category)
  const unswitched = forkStyleLayers
    .filter((l) => !l.id.startsWith('satellite'))
    .filter((l) => !FOLLOWS.some(([own]) => l.id.startsWith(own)))
    .filter((l) => !prefixes.some((prefix) => l.id.startsWith(prefix)))
    .map((l) => l.id)
  expect(unswitched).toEqual([])
})

test('no two layer switcher entries share an id (the switcher would throw)', () => {
  const upstream = [...readFileSync('src/openinframap.ts', 'utf8').matchAll(/^ *new Layer\('(\w+)'/gm)]
  const groups = [...MODULES, terrain, userlayers].flatMap((m) => m.switcherGroups?.() ?? [])
  const ids = [...upstream.map((match) => match[1]), ...groups.flatMap((g) => g.layers.map((l) => l.id))]
  expect(upstream.length).toBeGreaterThan(5)
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
})

test("a module's label layers are its own map layers (a click on one opens what's under it)", () => {
  for (const module of [...MODULES, terrain, userlayers]) {
    const own = new Set((module.layers?.() ?? []).map((layer) => layer.id))
    const labels = module.labelLayers?.() ?? []
    expect(labels.filter((id) => !own.has(id))).toEqual([])
  }
})

test('every key row hides something on the map', async () => {
  const layers = forkStyleLayers as unknown as StyleLayer[]
  const sections = (await Promise.all(MODULES.map((m) => m.key?.() ?? []))).flat()
  const rows = sections.flatMap((section) => section.rows)
  expect(rows.length).toBeGreaterThan(50)
  const without = rows.filter(([, , hides]) => hides && specConditions(hides, layers).size === 0)
  expect(without.map(([label]) => label)).toEqual([])
})
