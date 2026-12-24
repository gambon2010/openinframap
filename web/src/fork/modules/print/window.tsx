// Fork: the print window: title, paper, orientation, legend; the frame on the map while
// it's open (frame.tsx); Make the PDF (pdf.ts).
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { writeText } from '../../core/storage.ts'
import { Panel } from '../../ui/panel.tsx'
import { PrintFrame } from './frame.tsx'
import type { Orientation, Paper } from './layout.ts'
import { printMap } from './pdf.ts'
import { TITLE_KEY } from './print.constants.ts'

/** What's chosen in the window; kept while the page is open. */
export interface PrintChoices {
  title: string
  paper: Paper
  orientation: Orientation
  legend: boolean
}

interface PrintWindowProps {
  map: Map
  choices: PrintChoices
  onChoose: (choices: PrintChoices) => void
  onClose: () => void
}

export function PrintWindow({ map, choices, onChoose, onClose }: PrintWindowProps) {
  const title = useRef<HTMLInputElement>(null)
  useEffect(() => {
    // The keys go to the window: a title typed over, Escape to close.
    title.current?.focus()
    title.current?.select()
  }, [])
  const author = useAccountName()
  const { making, status, make } = useMakePdf(map, onClose)
  const choose = (changes: Partial<PrintChoices>) => onChoose({ ...choices, ...changes })
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
  }
  return (
    <div className="oim-slot" onKeyDown={closeOnEscape}>
      <Panel className="oim-print-panel" title={t('print.title', 'Print the map')} onClose={onClose}>
        <p className="oim-print-note">
          {t(
            'print.about-frame',
            'What is inside the frame on the map is printed, filling the page. Move or zoom the map to change it. The legend goes in a box over its bottom-right corner.'
          )}
        </p>
        <Field name={t('print.title-field', 'Title')}>
          <input
            type="text"
            ref={title}
            value={choices.title}
            onChange={(event) => choose({ title: event.target.value })}
          />
        </Field>
        <Field name={t('print.paper', 'Paper')}>
          <select value={choices.paper} onChange={(event) => choose({ paper: event.target.value as Paper })}>
            <option value="a4">A4</option>
            <option value="a3">A3</option>
          </select>
        </Field>
        <Field name={t('print.orientation', 'Orientation')}>
          <select
            value={choices.orientation}
            onChange={(event) => choose({ orientation: event.target.value as Orientation })}
          >
            <option value="landscape">{t('print.landscape', 'Landscape')}</option>
            <option value="portrait">{t('print.portrait', 'Portrait')}</option>
          </select>
        </Field>
        <label className="oim-print-check">
          <input
            type="checkbox"
            checked={choices.legend}
            onChange={(event) => choose({ legend: event.target.checked })}
          />
          {t('print.with-legend', 'With a legend')}
        </label>
        <button
          type="button"
          className="oim-print-make"
          disabled={making}
          onClick={() => void make(choices, author)}
        >
          {t('print.make', 'Make the PDF')}
        </button>
        <p className="oim-print-status">{status}</p>
      </Panel>
      <PrintFrame map={map} paper={choices.paper} orientation={choices.orientation} />
    </div>
  )
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="oim-print-field">
      <span>{name}</span>
      {children}
    </label>
  )
}

/** Makes and downloads the PDF, then closes the window; what went wrong is said in it. */
function useMakePdf(map: Map, onMade: () => void) {
  const [making, setMaking] = useState(false)
  const [status, setStatus] = useState('')
  const make = async (choices: PrintChoices, author: string) => {
    setMaking(true)
    setStatus(t('print.making', 'Making the PDF…'))
    const title = choices.title.trim()
    writeText(TITLE_KEY, title)
    try {
      const named = title || t('print.default-title', 'Open Infrastructure Map')
      await printMap(map, { ...choices, title: named, author })
      onMade()
    } catch (e) {
      // Shown in the window: the person can try again (a smaller paper, fewer layers).
      console.error('Printing the map failed', e)
      const error = (e as Error).message ?? String(e)
      setStatus(t('print.failed', "The PDF couldn't be made: {{error}}", { error }))
    }
    setMaking(false)
  }
  return { making, status, make }
}

/** Your account's name, signing the page; none until known, or if it can't be asked
 * (the page then says only when). */
function useAccountName(): string {
  const [name, setName] = useState('')
  useEffect(() => {
    void fetch('/auth/me')
      .then(async (answer) => (answer.ok ? ((await answer.json()) as { name: string }).name : ''))
      .then(setName, () => undefined)
  }, [])
  return name
}
