// Fork: the states a status can say (status.ts), from the best to the
// worst (the order they're offered in), and
// their colours on the map, in the key and on the badges.
import type { StatusState } from './status.types.ts'

export const STATES: StatusState[] = ['working', 'threatened', 'damaged', 'destroyed']

export const STATE_COLOURS: Record<StatusState, string> = {
  working: '#2e9e4f',
  threatened: '#e6b800',
  damaged: '#f57c00',
  destroyed: '#1a1a1a'
}
