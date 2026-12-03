// Fork: the parts of a printed map's page (pdf.ts puts them together): the map with
// its frame and north, and the box over its bottom-right corner with the title,
// when and by whom, the legend, the scale and its bar, the centre and the credits.
// Millimetres; where things go: layout.ts.
import type { jsPDF } from 'jspdf'
import { FONT } from './fonts.ts'
import { formatLatLng, toMgrs } from '../../core/mgrs.ts'
import { t } from '../../core/i18n.ts'
import type { LegendSection } from '../../services/legend.ts'
import { Box, INFO_PADDING, fit, formatScale, infoBox, scaleBar } from './layout.ts'
import { Picture, svgToPng } from './images.ts'
import { toRadians } from '../../core/geo.ts'
import { parseHex } from '../../core/colour.ts'

/** The map, filling its box, framed, with north in its top-right corner. */
export function drawMap(pdf: jsPDF, box: Box, picture: Picture, bearing: number) {
  const placed = fit(box, picture.width, picture.height)
  pdf.addImage(picture.url, 'JPEG', placed.x, placed.y, placed.w, placed.h)
  pdf.setDrawColor(0).setLineWidth(0.3).rect(placed.x, placed.y, placed.w, placed.h)
  drawNorth(pdf, placed.x + placed.w - 9, placed.y + 10, bearing)
}

/** North, as the map is turned. */
function drawNorth(pdf: jsPDF, x: number, y: number, bearing: number) {
  const a = toRadians(-bearing)
  const point = (dx: number, dy: number): [number, number] => [
    x + dx * Math.cos(a) - dy * Math.sin(a),
    y + dx * Math.sin(a) + dy * Math.cos(a)
  ]
  const [tx, ty] = point(0, -5)
  const [lx, ly] = point(-2.2, 3)
  const [rx, ry] = point(2.2, 3)
  pdf.setFillColor(255, 255, 255).setDrawColor(0).setLineWidth(0.3)
  pdf.circle(x, y, 6.5, 'FD')
  pdf.setFillColor(0, 0, 0).triangle(tx, ty, lx, ly, x, y, 'F')
  pdf.setFillColor(255, 255, 255).triangle(tx, ty, rx, ry, x, y, 'FD')
  pdf.setFont(FONT, 'bold').setFontSize(7).setTextColor(0)
  const [nx, ny] = point(0, -7.8)
  pdf.text('N', nx, ny + 1, { align: 'center' })
}

/** A legend swatch's colour, grey if it isn't one. */
function rgb(hex: string): [number, number, number] {
  return parseHex(hex) ?? [120, 120, 120]
}

export interface InfoContent {
  title: string
  /** When, and by whom. */
  byline: string
  sections: LegendSection[]
  scale: number
  centre: { lng: number; lat: number }
  credits: string
}

/** Points to millimetres, for line heights. */
const PT = 0.3528

/** The room the box's bottom takes (the scale, its note, the centre, the credits),
 * the same whether measured or drawn: the legend gets what's left. */
const FOOTER = 4 + 4 + 3 * 7 * PT * 1.2 + 6 * PT * 1.2 * 3

/**
 * The box over the map's bottom-right corner (`width` wide, no taller than
 * `maxHeight`): what doesn't fit of the legend becomes "…and N more".
 */
export async function drawInfo(pdf: jsPDF, map: Box, width: number, maxHeight: number, content: InfoContent) {
  // The legend's pictures first (the box is laid out twice: measured, then drawn).
  const pictures = await legendPictures(content.sections)
  const measuring = { x: 0, y: 0, w: width, h: maxHeight }
  const height = InfoBox.measuring(pdf, measuring, pictures).layOut(content)
  const box = infoBox(map, width, height)
  pdf.setFillColor(255, 255, 255).setDrawColor(0).setLineWidth(0.3).rect(box.x, box.y, box.w, box.h, 'FD')
  InfoBox.drawing(pdf, { ...box, h: maxHeight }, pictures).layOut(content)
}

/** Each legend entry's picture as a PNG (none if it couldn't be made), by its SVG. */
async function legendPictures(sections: LegendSection[]): Promise<Map<string, Picture | null>> {
  const pictures = new Map<string, Picture | null>()
  for (const section of sections) {
    for (const entry of section.entries) {
      if (entry.svg && !pictures.has(entry.svg)) pictures.set(entry.svg, await svgToPng(entry.svg))
    }
  }
  return pictures
}

/** The box's contents from its top, laid out once to measure them, once to draw
 * them; `box.h` is the most it may take. */
class InfoBox {
  private readonly x: number
  private readonly w: number
  private y: number

  static measuring(pdf: jsPDF, box: Box, pictures: Map<string, Picture | null>) {
    return new InfoBox(pdf, box, pictures, false)
  }

  static drawing(pdf: jsPDF, box: Box, pictures: Map<string, Picture | null>) {
    return new InfoBox(pdf, box, pictures, true)
  }

  private constructor(
    private readonly pdf: jsPDF,
    private readonly box: Box,
    private readonly pictures: Map<string, Picture | null>,
    private readonly draw: boolean
  ) {
    this.x = box.x + INFO_PADDING
    this.w = box.w - 2 * INFO_PADDING
    this.y = box.y + INFO_PADDING
  }

  /** Everything, in order; the height it took. */
  layOut(content: InfoContent): number {
    this.heading(content)
    this.legend(content.sections)
    this.rule()
    this.scale(content.scale)
    this.centreAndCredits(content)
    return this.y - this.box.y + INFO_PADDING
  }

  /** The title, and when and by whom. */
  private heading(content: InfoContent) {
    this.pdf.setFont(FONT, 'bold').setFontSize(11)
    this.text(this.pdf.splitTextToSize(content.title, this.w), 11, 'bold', 0)
    this.pdf.setFont(FONT, 'normal').setFontSize(7)
    this.text(this.pdf.splitTextToSize(content.byline, this.w), 7, 'normal', 80)
  }

  /** The legend's sections, as many rows as there's room for, then "…and N more". */
  private legend(sections: LegendSection[]) {
    const bottom = this.box.y + this.box.h - INFO_PADDING - FOOTER
    if (sections.length) this.rule()
    for (const [s, section] of sections.entries()) {
      const rowsLeft = (shown: number) =>
        section.entries.length - shown + sections.slice(s + 1).reduce((n, x) => n + x.entries.length, 0)
      if (this.y + 8 > bottom) {
        this.more(rowsLeft(0))
        return
      }
      this.text([section.title], 8, 'bold', 0)
      this.pdf.setFont(FONT, 'normal').setFontSize(7)
      for (const [i, entry] of section.entries.entries()) {
        if (!this.legendRow(entry, bottom)) {
          this.more(rowsLeft(i))
          return
        }
      }
      this.y += 1
    }
  }

  /** "…and N more" (the legend's rows left out). */
  private more(count: number) {
    this.text([t('print.legend-more', '…and {{count}} more', { count })], 7, 'italic', 60)
  }

  /** A legend row, its swatch (if any) and its label: false, and nothing, if it
   * would go below `bottom`. */
  private legendRow(entry: LegendSection['entries'][number], bottom: number): boolean {
    const picture = entry.svg ? this.pictures.get(entry.svg) : null
    // No swatch (a layer's name): the text from the left.
    const indent = picture || entry.colour ? 9 : 0
    const lines: string[] = this.pdf.splitTextToSize(entry.label, this.w - indent)
    const h = Math.max(4.2, lines.length * 7 * PT * 1.2 + 1)
    if (this.y + h > bottom) return false
    const mid = this.y + h / 2
    if (this.draw) {
      this.swatch(entry, picture ?? null, mid)
      this.pdf.setFont(FONT, 'normal').setFontSize(7).setTextColor(30)
      this.pdf.text(lines, this.x + indent, mid - ((lines.length - 1) * 7 * PT * 1.2) / 2 + 7 * PT * 0.35)
    }
    this.y += h
    return true
  }

  /** A legend row's swatch, centred on `mid`: its picture, else a line, a dot or a
   * square of its colour. */
  private swatch(entry: LegendSection['entries'][number], picture: Picture | null, mid: number) {
    const { pdf, x } = this
    if (picture) {
      const size = fit({ x, y: mid - 2.5, w: 7, h: 5 }, picture.width, picture.height)
      pdf.addImage(picture.url, 'PNG', size.x, size.y, size.w, size.h)
      return
    }
    if (!entry.colour) return
    const [r, g, b] = rgb(entry.colour)
    pdf.setDrawColor(r, g, b).setFillColor(r, g, b)
    if (entry.shape === 'line') pdf.setLineWidth(0.9).line(x, mid, x + 7, mid)
    else if (entry.shape === 'dot') pdf.circle(x + 3.5, mid, 1.4, 'F')
    else pdf.setLineWidth(0.4).rect(x, mid - 1.8, 7, 3.6, 'FD')
  }

  /** The scale written ("1:25 000"), its bar beside it, and the note that it holds
   * only printed at actual size ("fit to page" shrinks it; the bar shrinks with the
   * map and stays true). */
  private scale(scale: number) {
    const { pdf, x, y } = this
    const bar = scaleBar(scale, Math.min(30, this.w - 22))
    pdf.setFont(FONT, 'bold').setFontSize(8)
    if (this.draw) {
      pdf.setTextColor(0).text(formatScale(scale), x, y + 2.6)
      const barX = x + 21
      pdf.setLineWidth(0.2).setDrawColor(0)
      for (let i = 0; i < 4; i++) {
        const shade = i % 2 ? 255 : 0
        pdf.setFillColor(shade, shade, shade).rect(barX + (i * bar.mm) / 4, y + 0.6, bar.mm / 4, 1.4, 'FD')
      }
      pdf.setFont(FONT, 'normal').setFontSize(6)
      pdf.text('0', barX, y + 4.6, { align: 'center' })
      const label = bar.metres >= 1000 ? `${bar.metres / 1000} km` : `${bar.metres} m`
      pdf.text(label, barX + bar.mm, y + 4.6, { align: 'center' })
    }
    this.y += 6
    this.text([t('print.actual-size', 'Print at actual size (100 %) for this scale')], 6, 'italic', 90)
  }

  /** The map's centre (and its MGRS reference), then the credits if any. */
  private centreAndCredits(content: InfoContent) {
    const { lng, lat } = content.centre
    const mgrs = toMgrs(lng, lat)
    const centre = t('print.centre', 'Centre: {{position}}', { position: formatLatLng(lng, lat) })
    this.text([centre, ...(mgrs ? [`MGRS ${mgrs}`] : [])], 7, 'normal', 0)
    if (!content.credits) return
    this.pdf.setFont(FONT, 'normal').setFontSize(6)
    this.text(this.pdf.splitTextToSize(content.credits, this.w), 6, 'normal', 90)
  }

  /** Lines of text at the left, in this size, style and grey; the next below them. */
  private text(lines: string[], size: number, style: string, colour: number) {
    this.pdf.setFont(FONT, style).setFontSize(size).setTextColor(colour)
    if (this.draw) this.pdf.text(lines, this.x, this.y + size * PT * 0.8)
    this.y += lines.length * size * PT * 1.2
  }

  /** A thin line across, with a little room above and below. */
  private rule() {
    this.y += 1.2
    if (this.draw)
      this.pdf
        .setDrawColor(180)
        .setLineWidth(0.2)
        .line(this.x, this.y, this.x + this.w, this.y)
    this.y += 1.8
  }
}
