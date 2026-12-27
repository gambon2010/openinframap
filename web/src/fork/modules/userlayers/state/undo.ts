// Fork: My layers' undo and redo: the steps you did (in this tab), each with what it
// touched before and after. A step whose changes haven't been sent yet is taken back by
// dropping them; any other by new changes that put back only the fields it changed
// (changes.ts restoring), so the server's log is never rewritten and what others changed
// since stays. The store owns the unsent changes; these methods take them and give back
// the new ones.
import { Change, UserLayer, uuid } from '../model/model.ts'
import { Step, restoring, reversed } from './changes.ts'

// How many steps undo can still take back.
const MAX_STEPS = 200

/** A step, and the batch of the changes that did it, or undid it, last. */
interface Done {
  step: Step
  batch: string
}

/** The changes without a batch at their end, or null if it isn't there (sent, or merged
 * with someone else's). */
function without(changes: Change[], batch: string): Change[] | null {
  let end = changes.length
  while (end && changes[end - 1].batch === batch) end--
  return end < changes.length ? changes.slice(0, end) : null
}

export class UndoHistory {
  /** The steps that can be undone, and those undone, most recent last. */
  private done: Done[] = []
  private undone: Done[] = []

  get canUndo(): boolean {
    return this.done.length > 0
  }

  get canRedo(): boolean {
    return this.undone.length > 0
  }

  /** A step just done by the changes of `batch`: nothing left to redo. */
  add(step: Step, batch: string) {
    this.done.push({ step, batch })
    this.done.splice(0, this.done.length - MAX_STEPS)
    this.undone = []
  }

  /** Take back the last step: the unsent changes after it, or null if nothing's left to. */
  undo(unsent: Change[], layers: Map<string, UserLayer>): Change[] | null {
    return this.move(this.done, this.undone, unsent, (step, batch) => restoring(layers, step, batch))
  }

  /** Do again what undo took back: the unsent changes after it, or null. */
  redo(unsent: Change[], layers: Map<string, UserLayer>): Change[] | null {
    return this.move(this.undone, this.done, unsent, (step, batch) =>
      restoring(layers, reversed(step), batch)
    )
  }

  private move(
    from: Done[],
    to: Done[],
    unsent: Change[],
    changesFor: (step: Step, batch: string) => Change[]
  ): Change[] | null {
    while (from.length) {
      const { step, batch } = from.pop()!
      const dropped = without(unsent, batch)
      if (dropped) {
        to.push({ step, batch })
        return dropped
      }
      const again = uuid()
      const changes = changesFor(step, again)
      // Nothing of it is left (someone changed it all since): the step before.
      if (!changes.length) continue
      to.push({ step, batch: again })
      return [...unsent, ...changes]
    }
    return null
  }

  /** The unsent changes were thrown away: a step they undid can be undone again. */
  discarded(unsent: Change[]) {
    const batches = new Set(unsent.map((change) => change.batch))
    const back = this.undone.filter(({ batch }) => batches.has(batch))
    this.done = [...this.done.filter(({ batch }) => !batches.has(batch)), ...back.reverse()]
    this.undone = []
  }
}
