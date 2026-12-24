// Fork: the power grid. Where a clicked power line goes (line.tsx), the towers'
// numbers (towers.tsx). Backend: web-backend/src/fork/grid/.
import { ForkModule } from '../../types.ts'
import { addDetailsExtra } from '../../ui/details.tsx'
import { LineConnects } from './line.tsx'
import { hideUpstreamTowerLabels, TowerNumbers, towerNumberLayers } from './towers.tsx'
import { TOWER_NUMBER_LAYER } from './towers.constants.ts'

const grid: ForkModule = {
  layers: towerNumberLayers,
  // A click on a tower's number opens the tower.
  labelLayers: () => [TOWER_NUMBER_LAYER],
  init: (ctx) => {
    // Power lines: the whole line up to its stations, highlighted, and which.
    addDetailsExtra('line', ({ feature }) => <LineConnects feature={feature} map={ctx.map} />)
    // Towers: their number along each line they carry, and short labels.
    addDetailsExtra('line', TowerNumbers)
    hideUpstreamTowerLabels(ctx.map)
  }
}

export default grid
