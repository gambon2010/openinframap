// Fork: where radios are heard, as the backend computes it: asked once per question
// (settings.ts reachQuestion) for the map and the card, as long as one of them follows it.
import { Changes } from '../../../core/changes.ts'
import type { Bounds } from '../../../services/background.ts'
import { askUntilReady, type Failure } from './ask.ts'

export interface ReachStep {
  name: 'limit' | 'usable' | 'strong'
  /** From how much above the weakest signal heard. */
  from_db: number
  colour: string
  km2: number
}

export interface Reach {
  /** Its picture's address on the backend, and the ground it lies on. */
  picture: string
  bounds: Bounds
  /** The weakest first. */
  steps: ReachStep[]
  /** Heard only by way of a tall building (hatched). */
  reflected_km2: number
  /** Heard where the terrain files end: maybe further. */
  cut_short: boolean
}

export type ReachState = { progress: number } | { reach: Reach } | { failed: Failure }

export class Reaches extends Changes {
  private readonly states = new Map<string, ReachState>()
  private readonly followers = new Map<string, number>()

  state(question: string): ReachState {
    return this.states.get(question) ?? { progress: 0 }
  }

  /** The answer, if it's there. */
  ready(question: string): Reach | null {
    const state = this.state(question)
    return 'reach' in state ? state.reach : null
  }

  /** Asks for it until what's returned is called. */
  follow(question: string): () => void {
    const before = this.followers.get(question) ?? 0
    this.followers.set(question, before + 1)
    if (!before && !this.ready(question)) void this.ask(question)
    let following = true
    return () => {
      if (!following) return
      following = false
      this.followers.set(question, this.followers.get(question)! - 1)
    }
  }

  private readonly asking = new Set<string>()

  private async ask(question: string) {
    // Left and followed again before the last request came back: that one goes on.
    if (this.asking.has(question)) return
    this.asking.add(question)
    this.say(question, { progress: 0 })
    const answer = await askUntilReady<Reach>(`reach?${question}`, {
      wanted: () => Boolean(this.followers.get(question)),
      onProgress: (progress) => this.say(question, { progress })
    })
    this.asking.delete(question)
    if (!answer) this.states.delete(question)
    else this.say(question, 'found' in answer ? { reach: answer.found } : answer)
  }

  private say(question: string, state: ReachState) {
    this.states.set(question, state)
    this.notify()
  }
}

export const reaches = new Reaches()
