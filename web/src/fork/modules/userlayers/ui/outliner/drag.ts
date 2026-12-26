// Fork: My layers' list (index.tsx): drag and drop: items onto a layer, layers above or
// below another, into a folder or out of one.
import { type DragEvent, useState } from 'react'
import type { UserLayer } from '../../model/model.ts'
import { layerOrder, placed } from './order.ts'
import type { Outliner } from './outliner.ts'

const ITEM_TYPE = 'application/x-oim-item'
const LAYER_TYPE = 'application/x-oim-layer'

/** What a dragged item's row does. */
export function dragItem(itemId: string) {
  return {
    onDragStart: ({ dataTransfer }: DragEvent) => {
      dataTransfer.setData(ITEM_TYPE, itemId)
      dataTransfer.effectAllowed = 'move'
    }
  }
}

/** What a dragged layer's row does. */
export function dragLayer(list: Outliner, layerId: string) {
  return {
    onDragStart: ({ dataTransfer }: DragEvent) => {
      dataTransfer.setData(LAYER_TYPE, layerId)
      list.setDragging(true)
    },
    onDragEnd: () => list.setDragging(false)
  }
}

interface Drops {
  /** An item dropped on the row. */
  onItem?: (id: string) => void
  /** A layer dropped on it, on its upper half (`before`) or its lower one. */
  onLayer: (id: string, before: boolean) => void
  /** A layer goes above or below the row, not in it: a line shows where. */
  between?: boolean
}

/** Makes a row accept items or layers: its class while one is over it, and what it does. */
export function useDropTarget(list: Outliner, { onItem, onLayer, between }: Drops) {
  const [className, setClassName] = useState('')
  const over = (event: DragEvent): string => {
    const { types } = event.dataTransfer
    if (onItem && types.includes(ITEM_TYPE)) return 'oim-ul-drop'
    if (!types.includes(LAYER_TYPE)) return ''
    if (!between) return 'oim-ul-drop'
    return onUpperHalf(event) ? 'oim-ul-drop-before' : 'oim-ul-drop-after'
  }
  const handlers = {
    onDragOver: (event: DragEvent) => {
      const accepted = over(event)
      if (accepted) event.preventDefault()
      setClassName(accepted)
    },
    onDragLeave: () => setClassName(''),
    onDrop: (event: DragEvent) => {
      event.preventDefault()
      setClassName('')
      const item = event.dataTransfer.getData(ITEM_TYPE)
      const layer = event.dataTransfer.getData(LAYER_TYPE)
      if (item) onItem?.(item)
      else if (layer) onLayer(layer, onUpperHalf(event))
      // Said here too: a row that moved to another folder never hears its drag end.
      list.setDragging(false)
    }
  }
  return { className, handlers }
}

function onUpperHalf(event: DragEvent): boolean {
  const { top, height } = event.currentTarget.getBoundingClientRect()
  return event.clientY < top + height / 2
}

/** Items dropped on a layer move into it, if both can be changed. */
export function moveItemInto({ store }: Outliner, itemId: string, layer: UserLayer) {
  const from = store.layerOf(itemId)
  if (!from || from.id === layer.id) return
  if (store.view.canEditItem(from, from.features.get(itemId)) && store.view.canEdit(layer))
    store.moveFeatures([itemId], layer.id)
}

/** Put a layer just above or below another (and in its folder). */
export function placeLayer(list: Outliner, id: string, target: UserLayer, before: boolean) {
  const { store, personal } = list
  if (!store.layers.has(id) || id === target.id) return
  const order = layerOrder([...store.layers.values()], personal)
  personal.setFolder(id, list.folderOf(target))
  personal.setOrder(placed(order, id, target.id, before))
  list.actions.reordered()
}
