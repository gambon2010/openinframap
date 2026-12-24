// Fork: a picture that comes as SVG text (a military symbol from its library, a
// status's badge, the same as drawn on the map): the only place the fork puts markup it
// didn't write as elements in the page. Never for text from people or from the data.
export function SvgMarkup({ svg, className = 'oim-slot' }: { svg: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: svg }} />
}
