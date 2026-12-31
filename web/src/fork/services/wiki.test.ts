import { afterEach, expect, test, vi } from 'vitest'
import { checkWiki, gemLink, photoLink, reachableFrom, wikipediaLink } from './wiki.ts'

const DETAILS = {
  local_pages: { en: 'wikipedia_en_all_maxi_2024-01/A/Three_Gorges_Dam', gem: 'gem-wiki_en_2026-12/Three' }
}
const WIKIPEDIA = 'wikipedia_en_all_maxi_2024-01'
const GEM_WIKI = 'gem-wiki_en_2026-12'
const server = (up: boolean, files = [WIKIPEDIA, GEM_WIKI]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (!up) throw new TypeError('refused')
      return new Response(files.map((file) => `<link href="/content/${file}" />`).join('\n'))
    })
  )

afterEach(() => void vi.unstubAllGlobals())

test('on the server when it answers, in English without the language chosen', async () => {
  server(true)
  await checkWiki('http://127.0.0.1:8094')
  expect(wikipediaLink(DETAILS, 'fr').href).toBe(
    'http://127.0.0.1:8094/viewer#wikipedia_en_all_maxi_2024-01/A/Three_Gorges_Dam'
  )
  expect(gemLink(DETAILS).href).toMatch(/viewer#gem-wiki_en_2026-12\/Three$/)
})

test('online while the server lacks the file', async () => {
  server(true, [WIKIPEDIA])
  await checkWiki('http://127.0.0.1:8094')
  expect(wikipediaLink(DETAILS, 'en').href).toBeDefined()
  expect(gemLink(DETAILS)).toEqual({})
})

test('online: no page here, or no server', async () => {
  server(true)
  await checkWiki('http://127.0.0.1:8094')
  expect(wikipediaLink({}, 'en')).toEqual({})
  expect(wikipediaLink({ local_pages: { gem: 'x' } }, 'en')).toEqual({})
  server(false)
  await checkWiki('http://127.0.0.1:8094')
  expect(wikipediaLink(DETAILS, 'en')).toEqual({})
})

test('a picture from the article leads to it, online without the server; others as they were', async () => {
  server(false)
  await checkWiki('http://127.0.0.1:8094')
  const photo = { ...DETAILS, article_photo: true, sitelinks: { enwiki: { title: 'Three Gorges Dam' } } }
  expect(photoLink(photo, 'fr').href).toBe('https://en.wikipedia.org/wiki/Three%20Gorges%20Dam')
  expect(photoLink(DETAILS, 'fr')).toEqual({})
})

test("this computer's server isn't another's", () => {
  expect(reachableFrom('http://127.0.0.1:8094', 'localhost')).toBe(true)
  expect(reachableFrom('http://127.0.0.1:8094', '192.168.1.20')).toBe(false)
  expect(reachableFrom('http://192.168.1.10:8094', '192.168.1.20')).toBe(true)
})
