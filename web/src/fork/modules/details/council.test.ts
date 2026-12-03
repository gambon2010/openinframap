import { afterEach, describe, expect, test, vi } from 'vitest'
import { debugMode } from '../../services/debug-mode.ts'
import { councilSection, listText, memberDetails } from './council.ts'
import type { Council, CouncilList, CouncilMember } from './elected.types.ts'

const list = (more: Partial<CouncilList> = {}): CouncilList => ({
  name: 'Molsheim Ensemble',
  label: 'Divers centre',
  label_code: 'LDVC',
  votes_pct: 65.58,
  seats: 23,
  round: 1,
  ...more
})

const member = (more: Partial<CouncilMember> = {}): CouncilMember => ({
  person: '5f1e',
  name: 'Laurent FURST',
  offices: ['Maire'],
  list_name: 'Molsheim Ensemble',
  born: '1965',
  ...more
})

describe('listText', () => {
  afterEach(() => debugMode.set(false))

  test('its name, label, share of the votes and seats', () => {
    expect(listText(list())).toBe('Molsheim Ensemble: Divers centre, 65.6%, 23 seats')
  })

  test('a list without a label, the only one, a single seat', () => {
    expect(listText(list({ label: null, votes_pct: 100, seats: 1 }))).toBe('Molsheim Ensemble: 100%, 1 seat')
  })

  test("debug on: the label's code too", () => {
    debugMode.set(true)
    expect(listText(list())).toBe('Molsheim Ensemble: Divers centre (LDVC), 65.6%, 23 seats')
  })
})

describe('memberDetails', () => {
  const majority = 'Molsheim Ensemble'

  test('their offices in a sentence', () => {
    const mayor = member({ offices: ['Maire', 'Maire délégué'] })
    expect(memberDetails(mayor, majority)).toBe(', maire, maire délégué')
  })

  test('a councillor without an office: nothing more', () => {
    expect(memberDetails(member({ offices: [] }), majority)).toBe('')
  })

  test("a member of another list than the majority's: their list", () => {
    const opponent = member({ offices: [], list_name: 'Molsheim Autrement' })
    expect(memberDetails(opponent, majority)).toBe(' (Molsheim Autrement)')
  })

  test('a member on no known list: nothing more', () => {
    expect(memberDetails(member({ offices: [], list_name: null }), majority)).toBe('')
  })
})

describe('the council on a commune’s card', () => {
  afterEach(() => vi.unstubAllGlobals())

  async function sectionWith(council: Council | null, open = vi.fn()) {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      return { ok: true, json: async () => council }
    })
    const section = councilSection(7.49, 48.54, open)
    await vi.waitFor(() => expect(asked).toHaveLength(1))
    await new Promise((resolve) => setTimeout(resolve))
    return { section, asked, open }
  }

  const molsheim: Council = {
    commune: { code: '67300', name: 'Molsheim' },
    lists: [list()],
    members: [member(), member({ person: '77aa', name: 'Anne MARTIN', offices: [] })]
  }

  test('asked at the place, its lists and members a line each', async () => {
    const { section, asked } = await sectionWith(molsheim)
    expect(asked[0]).toMatch(/\/elected\/council\?lon=7\.49&lat=48\.54$/)
    expect(section.querySelector('h3')?.textContent).toBe('Council of Molsheim')
    const members = [...section.querySelectorAll('.oim-council-members li')].map((li) => li.textContent)
    expect(members).toEqual(['Laurent FURST, maire', 'Anne MARTIN'])
  })

  test("a member's name opens their card", async () => {
    const { section, open } = await sectionWith(molsheim)
    section.querySelector<HTMLButtonElement>('.oim-council-members button')?.click()
    expect(open).toHaveBeenCalledWith('5f1e', 'Laurent FURST')
  })

  test('outside France’s communes: nothing', async () => {
    const { section } = await sectionWith(null)
    expect(section.childElementCount).toBe(0)
  })
})
