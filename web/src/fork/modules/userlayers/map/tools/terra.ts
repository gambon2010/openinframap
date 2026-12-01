// Fork: My layers' map tools (tools.ts): plain lines and areas drawn by Terra Draw
// (its line and polygon modes: points, the line to the cursor, closing an area on
// its first point, refusing an outline that crosses itself, taking back a point).
// What's drawn goes into the active layer once finished; Terra Draw keeps nothing.
// Prototype (spec 10.62): graphics and measurements are still drawn by drawing.ts.
import type { Map } from 'maplibre-gl'
import {
  TerraDraw,
  TerraDrawLineStringMode,
  TerraDrawModeUndoRedo,
  TerraDrawPolygonMode,
  ValidateNotSelfIntersecting,
  type GeoJSONStoreFeatures,
  type HexColor
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import { CLOSE_PX } from '../tools.constants.ts'

export type PlainShape = 'line' | 'area'

// Its look while drawing: the drafts' (render.ts: a thin dark line, white points).
const DRAFT = { colour: '#333333' as HexColor, width: 2, point: '#ffffff' as HexColor }

export class TerraInput {
  private made: TerraDraw | null = null

  /** `finished`: a line or area's geometry once drawn; `refused`: why a point wasn't
   * taken (the outline would cross itself). */
  constructor(
    private readonly map: Map,
    private readonly finished: (geometry: GeoJSON.Geometry) => void,
    private readonly refused: () => void
  ) {}

  /** Terra Draw, made the first time a line or area is drawn (its adapter needs the
   * map loaded). */
  private get draw(): TerraDraw {
    this.made ??= this.make()
    return this.made
  }

  private make(): TerraDraw {
    const { map, finished, refused } = this
    const draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      // Points taken back one at a time while drawing (Backspace: takeBack).
      undoRedo: { modeLevel: new TerraDrawModeUndoRedo() },
      modes: [
        new TerraDrawLineStringMode({
          pointerDistance: CLOSE_PX,
          keyEvents: { cancel: null, finish: 'Enter' },
          styles: {
            lineStringColor: DRAFT.colour,
            lineStringWidth: DRAFT.width,
            closingPointColor: DRAFT.point
          }
        }),
        new TerraDrawPolygonMode({
          pointerDistance: CLOSE_PX,
          keyEvents: { cancel: null, finish: 'Enter' },
          validation: (feature) => {
            const result = ValidateNotSelfIntersecting(feature)
            if (!result.valid) refused()
            return result
          },
          styles: {
            outlineColor: DRAFT.colour,
            outlineWidth: DRAFT.width,
            fillOpacity: 0.1,
            closingPointColor: DRAFT.point
          }
        })
      ]
    })
    draw.start()
    draw.on('finish', (id) => {
      const feature = draw.getSnapshotFeature(id) as GeoJSONStoreFeatures | undefined
      draw.clear()
      if (feature) finished(feature.geometry as GeoJSON.Geometry)
    })
    return draw
  }

  /** Taking points for a line or an area. */
  start(shape: PlainShape) {
    this.draw.setMode(shape === 'line' ? 'linestring' : 'polygon')
  }

  /** Not drawing (what was drawn so far dropped). */
  stop() {
    if (!this.made) return
    this.made.clear()
    this.made.setMode('static')
  }

  /** What's drawn so far dropped, still drawing. */
  restart() {
    this.draw.clear()
  }

  /** Backspace: the last point taken back; false when there's none. */
  takeBack(): boolean {
    const mode = this.draw.getMode()
    if (mode !== 'linestring' && mode !== 'polygon') return false
    return this.draw.undo()
  }
}
