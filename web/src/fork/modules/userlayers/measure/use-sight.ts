// Fork: a line of sight's answer (sight.ts) for a component to show.
import { useLoaded } from '../../../ui/react/use-loaded.ts'
import type { LngLat } from '../../../core/earth.ts'
import { type SightResult, type SightSettings, sightAnswer } from './sight.ts'

type Question = [from: LngLat, to: LngLat, settings: SightSettings]

interface SightAnswer {
  /** What was asked, as text. */
  question: string
  /** null: no terrain there, or the backend out of reach. */
  result: SightResult | null
}

/** The answer; null while it's asked, and again once the line's points or settings
 * change. */
export function useSight(...question: Question): SightAnswer | null {
  // As text: the same question is the same value, however often the line is drawn.
  return useLoaded(answerTo, JSON.stringify(question))
}

async function answerTo(question: string): Promise<SightAnswer> {
  const [from, to, settings] = JSON.parse(question) as Question
  return { question, result: await sightAnswer(from, to, settings) }
}
