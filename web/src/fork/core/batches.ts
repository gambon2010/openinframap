// Fork: many requests to the backend, a few at a time, so it isn't flooded.
const AT_ONCE = 8

/** `work` done for each item, a few at a time; the answers in the items' order. */
export async function inBatches<A, T>(items: A[], work: (item: A) => Promise<T>): Promise<T[]> {
  const done: T[] = []
  for (let at = 0; at < items.length; at += AT_ONCE)
    done.push(...(await Promise.all(items.slice(at, at + AT_ONCE).map(work))))
  return done
}
