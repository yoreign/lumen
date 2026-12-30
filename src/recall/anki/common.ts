import type { TextDeck } from '../plainText'

export const maxPackage = 16 * 1024 * 1024
export const maxDatabase = 24 * 1024 * 1024
export const maxCards = 10_000

export const skipLabels = {
  media: 'Images, sound or other media',
  model: 'Unsupported Anki note type or flashcard template',
  markup: 'Unsupported formatting or scripts',
  cloze: 'Missing or complex cloze deletions',
  incomplete: 'Missing field, flashcard side or deck',
  oversized: 'Text or deck name too long',
} as const

export type Reason = keyof typeof skipLabels
export type Candidate = TextDeck['cards'][number]
export interface PackageDeck extends TextDeck {
  summary: { total: number; skipped: Partial<Record<Reason, number>> }
}
export type ImportResult = { deck: PackageDeck } | { error: string }

export class PackageError extends Error {}

export function check(
  condition: unknown,
  message = 'This Anki package is damaged or incomplete. Export it again from Anki.',
): asserts condition {
  if (!condition) throw new PackageError(message)
}
