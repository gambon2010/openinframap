// Fork: words as people read them.

/** With a capital: "bakery" as "Bakery". */
export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
