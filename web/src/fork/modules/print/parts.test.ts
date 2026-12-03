import { describe, expect, test, vi } from 'vitest'
import type { jsPDF } from 'jspdf'
import type { InfoContent } from './parts.ts'

// A legend picture: a small PNG, made without a browser.
vi.mock('./images.ts', () => ({
  svgToPng: (svg: string) =>
    Promise.resolve(svg === 'broken' ? null : { url: `png:${svg}`, width: 20, height: 10 })
}))

import { drawInfo } from './parts.ts'

type Call = [string, ...unknown[]]

/** A PDF recording what's drawn on it (every call but setting fonts and colours,
 * which are chained), each piece of text on one line. */
function recordingPdf(): { pdf: jsPDF; calls: Call[] } {
  const calls: Call[] = []
  const pdf: jsPDF = new Proxy({} as jsPDF, {
    get: (_target, name: string) => {
      if (name === 'splitTextToSize') return (text: string) => [text]
      return (...args: unknown[]) => {
        calls.push([name, ...args])
        return pdf
      }
    }
  })
  return { pdf, calls }
}

const content = (more: Partial<InfoContent> = {}): InfoContent => ({
  title: 'Molsheim',
  byline: '3 December 2026 · Chris',
  sections: [
    {
      title: 'Power',
      entries: [
        { label: 'Line', colour: '#ff0000', shape: 'line' },
        { label: 'Tower', colour: '#000000', shape: 'dot' },
        { label: 'Substation', colour: '#00ff00' },
        { label: 'Plant', svg: 'plant' }
      ]
    }
  ],
  scale: 25_000,
  centre: { lng: 7.49, lat: 48.54 },
  credits: '© OpenStreetMap',
  ...more
})

const map = { x: 10, y: 10, w: 270, h: 190 }

/** The texts written, in order. */
const written = (calls: Call[]) =>
  calls.filter(([name]) => name === 'text').map(([, text]) => [text].flat().join(' '))

describe("the printed map's box", () => {
  test('its title, byline, legend, scale, centre and credits, in that order', async () => {
    const { pdf, calls } = recordingPdf()
    await drawInfo(pdf, map, 60, 130, content())
    expect(written(calls)).toEqual([
      'Molsheim',
      '3 December 2026 · Chris',
      'Power',
      'Line',
      'Tower',
      'Substation',
      'Plant',
      '1:25 000',
      '0',
      '500 m',
      'Print at actual size (100 %) for this scale',
      expect.stringMatching(/^Centre: .* MGRS 32U /),
      '© OpenStreetMap'
    ])
  })

  test('each swatch as its kind: a line, a dot, a square, a picture', async () => {
    const { pdf, calls } = recordingPdf()
    await drawInfo(pdf, map, 60, 130, content())
    const names = calls.map(([name]) => name)
    expect(names.filter((n) => n === 'circle')).toHaveLength(1)
    expect(
      calls.filter(([name, , , , , kind]) => name === 'rect' && kind === 'FD').length
    ).toBeGreaterThanOrEqual(2)
    expect(calls.find(([name]) => name === 'addImage')).toEqual([
      'addImage',
      'png:plant',
      'PNG',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    ])
  })

  test('a picture that could not be made: its label from the left, no swatch', async () => {
    const { pdf, calls } = recordingPdf()
    await drawInfo(
      pdf,
      map,
      60,
      130,
      content({ sections: [{ title: 'Sites', entries: [{ label: 'Base', svg: 'broken' }] }] })
    )
    const label = calls.find(([name, text]) => name === 'text' && (text as string[])[0] === 'Base')!
    const title = calls.find(([name, text]) => name === 'text' && (text as string[])[0] === 'Sites')!
    expect(label[2]).toBe(title[2])
  })

  test('a legend too long for the room: cut, saying how many more', async () => {
    const entries = Array.from({ length: 60 }, (_, i) => ({ label: `Row ${i}`, colour: '#123456' }))
    const { pdf, calls } = recordingPdf()
    await drawInfo(
      pdf,
      map,
      60,
      100,
      content({
        sections: [
          { title: 'Many', entries },
          { title: 'Later', entries: entries.slice(0, 5) }
        ]
      })
    )
    const texts = written(calls)
    const shown = texts.filter((text) => text.startsWith('Row ')).length
    expect(shown).toBeGreaterThan(5)
    expect(shown).toBeLessThan(60)
    expect(texts).toContain(`…and ${65 - shown} more`)
    expect(texts).not.toContain('Later')
  })

  test('no legend, no credits: neither written', async () => {
    const { pdf, calls } = recordingPdf()
    await drawInfo(pdf, map, 60, 130, content({ sections: [], credits: '' }))
    expect(written(calls)[2]).toBe('1:25 000')
    expect(written(calls)).not.toContain('© OpenStreetMap')
  })

  test("the box: white, in the map's bottom-right corner, as tall as what's in it", async () => {
    const short = recordingPdf()
    await drawInfo(short.pdf, map, 60, 130, content({ sections: [] }))
    const long = recordingPdf()
    await drawInfo(long.pdf, map, 60, 130, content())
    const box = (calls: Call[]) => calls.find(([name, , , , , kind]) => name === 'rect' && kind === 'FD')!
    const [, x, y, w, h] = box(long.calls) as [string, number, number, number, number]
    expect(x + w).toBeCloseTo(map.x + map.w)
    expect(y + h).toBeCloseTo(map.y + map.h)
    expect(w).toBe(60)
    expect(h).toBeGreaterThan(box(short.calls)[4] as number)
  })
})
