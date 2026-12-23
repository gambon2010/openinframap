// Fork: the power grid. Where a clicked power line goes (line.ts), the towers'
// numbers (towers.ts). Backend: web-backend/src/fork/grid/.
import { ForkModule } from '../../types.ts'
import { addDetailsExtra } from '../../ui/details.ts'
import { leftColumn } from '../../ui/left-column.ts'
import { showLine } from './line.ts'
import { hideUpstreamTowerLabels, towerDetails, towerNumberLayers } from './towers.ts'
import { TOWER_NUMBER_LAYER } from './towers.constants.ts'

const grid: ForkModule = {
  layers: towerNumberLayers,
  // A click on a tower's number opens the tower.
  labelLayers: () => [TOWER_NUMBER_LAYER],
  init: (ctx) => {
    // Power lines: highlight the whole line up to its stations, and say which.
    addDetailsExtra(async (feature, content) => {
      if (!feature.layer.id.startsWith('power_line') || feature.properties['osm_id'] === undefined) return
      const info = await showLine(ctx.map, leftColumn.highlight, Number(feature.properties['osm_id']))
      if (info && content.isConnected) content.insertBefore(info, content.querySelector('.oim-info-footer'))
    })
    // Towers: their number along each line they carry, and short labels.
    addDetailsExtra(towerDetails)
    hideUpstreamTowerLabels(ctx.map)
  }
}

export default grid
