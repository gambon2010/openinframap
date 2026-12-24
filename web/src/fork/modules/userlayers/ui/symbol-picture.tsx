// Fork: a military symbol in the page (the list, the picker), drawn by the symbol
// library (map/symbols.ts): loaded the first time one is shown, what stands for it
// meanwhile, or for a code it can't draw, given by who shows it.
import { type ReactNode, useEffect, useMemo } from 'react'
import { Changes } from '../../../core/changes.ts'
import { SvgMarkup } from '../../../ui/react/svg-markup.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { symbolRenderer } from '../map/symbols.ts'

type SymbolRender = (sidc: string, size?: number) => string

/** The library's drawing function, once loaded. */
class SymbolLibrary extends Changes {
  render: SymbolRender | null = null
  private loading: Promise<void> | undefined

  load() {
    this.loading ??= symbolRenderer().then((render) => {
      this.render = render
      this.notify()
    })
  }
}

const library = new SymbolLibrary()

/** Whether symbols can be drawn; asks for the library if not. */
export function useSymbolsReady(): boolean {
  useChanges(library)
  useEffect(() => library.load(), [])
  return library.render !== null
}

interface SymbolPictureProps {
  sidc: string
  size: number
  /** Shown while the library loads, and for a code it can't draw. */
  instead: ReactNode
}

export function SymbolPicture({ sidc, size, instead }: SymbolPictureProps) {
  const ready = useSymbolsReady()
  const svg = useMemo(() => (ready ? drawn(sidc, size) : null), [ready, sidc, size])
  return svg ? <SvgMarkup svg={svg} /> : instead
}

function drawn(sidc: string, size: number): string | null {
  try {
    return library.render?.(sidc, size) ?? null
  } catch {
    // Not a code the library knows (an imported one).
    return null
  }
}
