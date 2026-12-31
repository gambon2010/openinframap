// Fork: something fetched the first time it's needed, then kept (a library, the fonts).

/** `load`'s answer, asked for once; asked again after a failure (offline for a moment). */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | undefined
  return () => {
    kept ??= load().catch((e: unknown) => {
      kept = undefined
      throw e
    })
    return kept
  }
}
