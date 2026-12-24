// Fork: what a component shows once it has come from the backend.
import { useEffect, useState } from 'react'

/** What `load` answers for `asked`; null until it comes, and again when something else
 * is asked. `load` and `asked` are the same function and value each time (not made while
 * drawing), and it answers null when there's nothing or the backend is out of reach. */
export function useLoaded<A, T>(load: (asked: A) => Promise<T | null>, asked: A): T | null {
  const [answer, setAnswer] = useState<{ asked: A; found: T | null } | null>(null)
  useEffect(() => {
    let wanted = true
    void load(asked).then((found) => {
      if (wanted) setAnswer({ asked, found })
    })
    return () => {
      wanted = false
    }
  }, [load, asked])
  return answer?.asked === asked ? answer.found : null
}
