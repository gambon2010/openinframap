// Fork: printing the map as a PDF (docs/SPECIFICATIONS.md 10.7): the printer among
// the map's buttons (top right) opens a window (title, paper, orientation, legend), beside the map: a frame
// on the map shows what will be printed (frame.ts), and the map can be moved under
// it. The PDF: the map filling the page, a box over its corner with the legend, the
// scale, north and the centre's grid reference (pdf.ts). What the legend lists,
// modules say (ui/legend.ts).
import type { Map } from 'maplibre-gl'
import { el } from 'redom'
import { addMapButton } from '../../ui/map-button.ts'
import { printerIcon } from '../../ui/icons.ts'
import { ForkModule } from '../../types.ts'
import { t } from '../../core/i18n.ts'
import { makePanel } from '../../ui/panel.ts'
import { addLegend } from '../../services/legend.ts'
import { keyLegend } from '../../ui/key/legend.ts'
import { printMap } from './pdf.ts'
import { Orientation, Paper, mapBox, pageSize, printedArea } from './layout.ts'
import { PrintFrame } from './frame.ts'
import { readText, writeText } from '../../core/storage.ts'
import './print.css'

const TITLE_KEY = 'oim-print-title'

function remembered(): string {
  return readText(TITLE_KEY) || ''
}

const print: ForkModule = {
  init: ({ map }) => {
    // The legend starts with the key's rows of what's in the printed area.
    addLegend((map, area) => keyLegend(map, area))
    const printWindow = new PrintWindow(map)
    // Among the map's buttons, top right.
    addMapButton(map, {
      content: printerIcon(),
      title: t('print.button', 'Print the map (PDF)'),
      className: 'oim-print-button',
      onclick: () => printWindow.open()
    })
  }
}

/** The print window: title, paper, orientation, legend; the frame on the map while
 * it's open; Make the PDF. */
class PrintWindow {
  private readonly title = el('input', {
    type: 'text',
    value: remembered() || t('print.default-title', 'Open Infrastructure Map')
  }) as HTMLInputElement
  private readonly paper = el(
    'select',
    el('option', 'A4', { value: 'a4' }),
    el('option', 'A3', { value: 'a3' })
  ) as HTMLSelectElement
  private readonly orientation = el(
    'select',
    el('option', t('print.landscape', 'Landscape'), { value: 'landscape' }),
    el('option', t('print.portrait', 'Portrait'), { value: 'portrait' })
  ) as HTMLSelectElement
  private readonly legend = el('input', { type: 'checkbox', checked: true }) as HTMLInputElement
  private readonly status = el('p.oim-print-status')
  private readonly make = el('button.oim-print-make', t('print.make', 'Make the PDF'), {
    type: 'button'
  }) as HTMLButtonElement
  private readonly panel: HTMLElement
  private readonly frame: PrintFrame
  /** The account's name, signing the page (none until known). */
  private author = ''

  constructor(private readonly map: Map) {
    this.panel = this.form()
    document.body.append(this.panel)
    this.frame = new PrintFrame(map, (width, height) => printedArea(width, height, mapBox(this.page())))
    this.paper.onchange = () => this.frame.update()
    this.orientation.onchange = () => this.frame.update()
    this.make.onclick = () => void this.makePdf()
    // Closed (its × or Escape): no frame.
    new MutationObserver(() => {
      if (!this.panel.classList.contains('visible')) this.frame.hide()
    }).observe(this.panel, { attributes: true, attributeFilter: ['class'] })
    this.panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.close()
    })
  }

  open() {
    // A page is printed flat: its scale and grid reference hold only seen from above
    // (the 3D view stays on; tilt it again after).
    if (this.map.getPitch() !== 0) this.map.jumpTo({ pitch: 0 })
    this.status.textContent = ''
    this.panel.classList.add('visible')
    this.frame.show()
    this.title.select()
    void this.findAuthor()
  }

  private close() {
    this.panel.classList.remove('visible')
  }

  private form(): HTMLElement {
    const { panel } = makePanel(
      'oim-print-panel',
      t('print.title', 'Print the map'),
      el(
        'p.oim-print-note',
        t(
          'print.about-frame',
          'What is inside the frame on the map is printed, filling the page. Move or zoom the map to change it. The legend goes in a box over its bottom-right corner.'
        )
      ),
      el('label.oim-print-field', el('span', t('print.title-field', 'Title')), this.title),
      el('label.oim-print-field', el('span', t('print.paper', 'Paper')), this.paper),
      el('label.oim-print-field', el('span', t('print.orientation', 'Orientation')), this.orientation),
      el('label.oim-print-check', this.legend, t('print.with-legend', 'With a legend')),
      this.make,
      this.status
    )
    return panel
  }

  /** The page chosen. */
  private page() {
    return pageSize(this.paper.value as Paper, this.orientation.value as Orientation)
  }

  /** The PDF made and downloaded; the window closed, or what went wrong said in it. */
  private async makePdf() {
    this.make.disabled = true
    this.status.textContent = t('print.making', 'Making the PDF…')
    const title = this.title.value.trim()
    writeText(TITLE_KEY, title)
    try {
      await printMap(this.map, {
        title: title || t('print.default-title', 'Open Infrastructure Map'),
        paper: this.paper.value as Paper,
        orientation: this.orientation.value as Orientation,
        legend: this.legend.checked,
        author: this.author
      })
      this.status.textContent = ''
      this.close()
    } catch (e) {
      // Shown in the window: the person can try again (a smaller paper, fewer layers).
      console.error('Printing the map failed', e)
      this.status.textContent = t('print.failed', "The PDF couldn't be made: {{error}}", {
        error: (e as Error).message ?? String(e)
      })
    } finally {
      this.make.disabled = false
    }
  }

  /** Signed with your account's name if there's no other (unsigned if it can't be
   * asked). */
  private async findAuthor() {
    try {
      const answer = await fetch('/auth/me')
      if (answer.ok) this.author = ((await answer.json()) as { name: string }).name
    } catch {
      // Not signed: the page says only when.
    }
  }
}

export default print
