// Fork: a field whose value counts once given (Enter, leaving it, a colour picked, a
// slider let go), not at each key: the browser's own `change`, which React's onChange
// isn't (it runs as you type). The field keeps what's typed until then; when the value
// it shows changes, it shows the new one.
import { type RefCallback, useCallback, useEffect, useRef } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement

/** The field's ref: `given` gets the text once it's given. */
export function useCommitted<F extends Field>(
  value: string,
  given: (text: string, field: F) => void
): RefCallback<F> {
  const field = useRef<F | null>(null)
  const latest = useRef(given)
  useEffect(() => {
    latest.current = given
  }, [given])
  useEffect(() => {
    if (field.current && field.current.value !== value) field.current.value = value
  }, [value])
  return useCallback((element: F) => {
    field.current = element
    const changed = () => latest.current(element.value, element)
    element.addEventListener('change', changed)
    return () => {
      field.current = null
      element.removeEventListener('change', changed)
    }
  }, [])
}
