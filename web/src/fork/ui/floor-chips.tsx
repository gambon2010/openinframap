// Fork: "Floor": a chip a floor, the one shown lit; clicked again, hidden. A building's
// details (modules/indoor), a copied building's card (My layers).
import { floorLabel } from '../core/floor-plan.ts'
import { t } from '../core/i18n.ts'
import { Chip } from './chip.tsx'
import './floor-chips.css'

interface FloorChipsProps {
  levels: number[]
  shown: number | null
  onShow: (level: number | null) => void
}

export function FloorChips({ levels, shown, onShow }: FloorChipsProps) {
  return (
    <div className="oim-indoor-floors">
      <span className="oim-indoor-floors-label">{t('indoor.floors', 'Floor')}</span>
      <div className="oim-chips">
        {levels.map((level) => (
          <Chip
            key={level}
            on={level === shown}
            title={floorLabel(level)}
            onToggle={(on) => onShow(on ? level : null)}
          >
            {level}
          </Chip>
        ))}
      </div>
    </div>
  )
}
