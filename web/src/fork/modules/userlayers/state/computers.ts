// Fork: the computers linked with this one (web-backend userdata/exchange/computers.py):
// layers shared without a central server, by file or by the network.
import { json, sendJson } from './api.ts'

const COMPUTERS = '/userdata/computers'
/** The files computers send each other. */
export const LAYERS_FILE = '.oimlayers'

export interface LinkedComputer {
  id: string
  name: string
  /** https://…; empty: by file, or it comes here by itself. */
  address: string
  /** The codes were compared: layers can be shared with it. */
  confirmed: boolean
  /** The same on both. */
  code: string
  last_heard: string | null
  clock_ahead_seconds: number
  /** Why the last exchange by the network failed. */
  trouble: string | null
  /** Shared with it, those you can see; `waiting`: it hasn't got it yet. */
  layers: { id: string; name: string; received: boolean; waiting: boolean }[]
  /** It would like to share these. */
  offers: { id: string; name: string; level: 'view' | 'modify' }[]
}

export interface Computers {
  /** This one, and the text another links it with. */
  me: { name: string; address: string; text: string }
  /** Only an administrator links computers. */
  may_link: boolean
  computers: LinkedComputer[]
}

/** What opening another computer's file brought. */
export interface Opened {
  from: string
  changes: number
  to_check: number
  new_layers: string[]
}

export interface LayerComputers {
  computers: { id: string; name: string; level: 'view' | 'modify' | null; received: boolean }[]
}

export const loadComputers = async (): Promise<Computers> => json(await fetch(COMPUTERS))

export const nameThisComputer = (name: string, address: string): Promise<Computers> =>
  sendJson('PUT', `${COMPUTERS}/me`, { name, address })

export const linkComputer = (text: string): Promise<Computers> => sendJson('POST', COMPUTERS, { text })

export const changeComputer = (
  id: string,
  change: { confirmed: true } | { address: string }
): Promise<Computers> => sendJson('PATCH', `${COMPUTERS}/${id}`, change)

export const unlinkComputer = (id: string): Promise<Computers> => sendJson('DELETE', `${COMPUTERS}/${id}`)

/** Take a layer it offers, or not. */
export const answerOffer = (id: string, layerId: string, accept: boolean): Promise<Computers> =>
  sendJson('POST', `${COMPUTERS}/${id}/layers/${layerId}`, { accept })

/** What it doesn't have yet, encrypted for it. */
export async function fileFor(id: string): Promise<Blob> {
  const response = await fetch(`${COMPUTERS}/${id}/file`)
  if (!response.ok) throw new Error(await response.text())
  return response.blob()
}

export const openFile = async (file: Blob): Promise<Opened> =>
  json(await fetch(`${COMPUTERS}/open`, { method: 'POST', body: file }))

export const layerComputers = async (layerId: string): Promise<LayerComputers> =>
  json(await fetch(`/userdata/layers/${layerId}/computers`))

export const shareWithComputer = (
  layerId: string,
  computer: string,
  level: 'view' | 'modify' | null
): Promise<LayerComputers> => sendJson('PUT', `/userdata/layers/${layerId}/computers`, { computer, level })
