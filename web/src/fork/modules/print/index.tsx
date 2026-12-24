// Fork: printing the map as a PDF (docs/SPECIFICATIONS.md 10.7): the printer among
// the map's buttons (top right) opens a window beside the map (window.tsx): a frame
// on the map shows what will be printed (frame.tsx), and the map can be moved under
// it. The PDF: the map filling the page, a box over its corner with the legend, the
// scale, north and the centre's grid reference (pdf.ts). What the legend lists,
// modules say (services/legend.ts).
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { readText } from '../../core/storage.ts'
import { addLegend } from '../../services/legend.ts'
import type { ForkModule } from '../../types.ts'
import { PrinterIcon } from '../../ui/icons.tsx'
import { keyLegend } from '../../ui/key/legend.tsx'
import { MapButton, addMapButton } from '../../ui/map-button.tsx'
import { TITLE_KEY } from './print.constants.ts'
import { type PrintChoices, PrintWindow } from './window.tsx'
import './print.css'

const print: ForkModule = {
  init: ({ map }) => {
    // The legend starts with the key's rows of what's in the printed area.
    addLegend((map, area) => keyLegend(map, area))
    addMapButton(map, <PrintButton map={map} />)
  }
}

function firstChoices(): PrintChoices {
  return {
    title: readText(TITLE_KEY) || t('print.default-title', 'Open Infrastructure Map'),
    paper: 'a4',
    orientation: 'landscape',
    legend: true
  }
}

function PrintButton({ map }: { map: Map }) {
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState(firstChoices)
  const openWindow = () => {
    // A page is printed flat: its scale and grid reference hold only seen from above
    // (the 3D view stays on; tilt it again after).
    if (map.getPitch() !== 0) map.jumpTo({ pitch: 0 })
    setOpen(true)
  }
  const close = () => setOpen(false)
  return (
    <>
      <MapButton
        className="oim-print-button"
        title={t('print.button', 'Print the map (PDF)')}
        onClick={openWindow}
      >
        <PrinterIcon />
      </MapButton>
      {open &&
        createPortal(
          <PrintWindow map={map} choices={choices} onChoose={setChoices} onClose={close} />,
          document.body
        )}
    </>
  )
}

export default print
