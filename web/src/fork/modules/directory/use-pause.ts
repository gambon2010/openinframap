// Fork: a value once it has stopped changing (something typed, before it's asked).
import { useEffect, useState } from 'react'

export function usePause<T>(value: T, pauseMs: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), pauseMs)
    return () => clearTimeout(timer)
  }, [value, pauseMs])
  return settled
}
