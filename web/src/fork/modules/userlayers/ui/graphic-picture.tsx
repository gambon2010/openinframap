// Fork: a tactical graphic in the picker, drawn small by the real renderer
// (graphics/svg.ts); what stands for it until it's drawn, given by who shows it.
import type { ReactNode } from 'react'
import { SvgMarkup } from '../../../ui/react/svg-markup.tsx'
import { useLoaded } from '../../../ui/react/use-loaded.ts'
import { labelLanguage } from '../graphics/labels.ts'
import { graphicSvg } from '../graphics/svg.ts'

/** Those drawn already, by code and the labels' language: each is drawn once. */
const drawn = new Map<string, Promise<string | null>>()

function pictureOf(sidc: string): Promise<string | null> {
  const key = `${sidc} ${labelLanguage()}`
  const known = drawn.get(key)
  if (known) return known
  const picture = graphicSvg(sidc).then((result) => result?.svg ?? null)
  drawn.set(key, picture)
  return picture
}

export function GraphicPicture({ sidc, instead }: { sidc: string; instead: ReactNode }) {
  const svg = useLoaded(pictureOf, sidc)
  return svg ? <SvgMarkup svg={svg} /> : instead
}
