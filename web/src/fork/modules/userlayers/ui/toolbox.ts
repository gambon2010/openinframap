// Fork: which of My layers' tools is in hand: chosen on the toolbar (toolbar.tsx) or by
// its key, started on the map (toolbar-tools.ts says how), or the symbol picker open
// on symbols or graphics, or a picture picked from a file.
import { t } from '../../../core/i18n.ts'
import { tell } from '../../../ui/ask.tsx'
import { graphicsLibrary } from '../graphics/graphics.ts'
import { pickFile } from '../io/files.ts'
import type { PaletteMode, Pick } from '../model/catalogue.types.ts'
import { uploadImage } from '../state/api.ts'
import { prepareImage } from './images.ts'
import { NO_MARKS } from './palette.constants.ts'
import type { PaletteChoices } from './palette.tsx'
import {
  TOOL_GROUPS,
  TOOL_STARTS,
  type ToolGroup,
  type ToolStart,
  graphicStart,
  imageStart,
  symbolStart
} from './toolbar-tools.ts'
import type { Workspace } from './workspace.tsx'

const PICTURE_FILES = 'image/png,image/jpeg,image/webp,image/svg+xml'

export class Toolbox {
  /** The picker open on symbols or graphics (null: closed). */
  paletteMode: PaletteMode | null = null
  /** What the picker gives everything placed. */
  paletteChoices: PaletteChoices = { affiliation: 'F', planned: false, unit: NO_MARKS }
  /** Each group's tool used last: its button does that one. */
  private lastInGroup = new Map<string, string>()

  constructor(private readonly ws: Workspace) {}

  /** Close the symbol picker (another view, the workspace closed...). */
  closePicker() {
    this.paletteMode = null
  }

  choosePalette(choices: PaletteChoices) {
    this.paletteChoices = choices
    this.ws.update()
  }

  /** The id of the tool in hand (toolbar-tools.ts TOOLS). */
  get active(): string {
    const { tool } = this.ws.tools
    if (this.paletteMode === 'symbols') return 'symbol'
    if (this.paletteMode === 'graphics') return 'graphic'
    if (tool.mode === 'place')
      return tool.properties.kind === 'measure' ? 'measure-rings' : tool.properties.kind
    if ((tool.mode === 'line' || tool.mode === 'area') && tool.properties?.kind === 'measure') {
      if (tool.properties.measure === 'sight') return 'measure-sight'
      return tool.mode === 'area' ? 'measure-area' : 'measure-distance'
    }
    return tool.mode
  }

  /** The tool a group's button shows: the one in hand, else the one used last. */
  shownIn(group: ToolGroup): string {
    if (group.tools.includes(this.active)) return this.active
    return this.lastInGroup.get(group.id) ?? group.tools[0]
  }

  /** A tool chosen (its button, its key): started, or stopped if it was on. */
  choose(id: string) {
    const group = TOOL_GROUPS.find((g) => g.tools.includes(id))
    if (group) this.lastInGroup.set(group.id, id)
    const again = this.active === id && id !== 'select'
    this.paletteMode = null
    this.ws.tools.setTool({ mode: 'select' })
    if (!again) this.startTool(id)
    this.ws.update()
  }

  private startTool(id: string) {
    if (id === 'symbol') this.paletteMode = 'symbols'
    else if (id === 'graphic') this.paletteMode = 'graphics'
    else if (id === 'image') void this.placePicture()
    else if (TOOL_STARTS[id]) this.start(TOOL_STARTS[id]())
  }

  private start({ tool, hint }: ToolStart) {
    this.ws.tools.setTool(tool, hint)
  }

  /** A symbol or graphic picked in the picker: its tool started. */
  async picked(pick: Pick) {
    this.paletteMode = null
    this.ws.update()
    if (!pick.geometry) {
      this.start(symbolStart(pick.sidc, pick.name))
      return
    }
    const start = graphicStart(await graphicsLibrary(), pick.sidc, pick.name)
    if (start) this.start(start)
    else
      void tell(t('userlayers.graphic-unsupported', '"{{name}}" can\'t be drawn yet.', { name: pick.name }))
  }

  /** A picture picked from a file, uploaded, then placed by a click. */
  private async placePicture() {
    const file = await pickFile(PICTURE_FILES)
    if (!file) return
    await this.ws.run(t('userlayers.uploading', 'Uploading the picture'), async () => {
      const { mime, data } = await prepareImage(file)
      const id = await uploadImage(file.name, mime, data)
      this.paletteMode = null
      this.start(imageStart(id))
    })
  }
}
