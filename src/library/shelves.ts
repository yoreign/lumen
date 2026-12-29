/** Preserve a legible display name while treating changes in spacing or case as the same shelf. */
export function cleanShelf(value: string): string {
  return Array.from(value.normalize('NFC').replace(/\s+/g, ' ').trim()).slice(0, 60).join('').trim()
}

export function shelfKey(value: string) {
  return cleanShelf(value).toLowerCase()
}
