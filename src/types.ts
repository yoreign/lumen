/** A literal, individually verifiable range in one PDF page or EPUB section. */
export type PassagePart = { page: number; start: number; end: number; quote: string }

export interface Source {
  bookId: string
  page: number
  fraction?: number
  quote: string
  start?: number
  end?: number
  /** For a joined quote, the main offsets identify the first part only. */
  parts?: PassagePart[]
  highlightId?: string
  /** Stable identity of the entry within this book's reference note. */
  entryId?: string
}
export interface Highlight extends Source {
  id: string
  color: string
  style?: 'underline'
  hidden?: boolean
}
export interface Book {
  id: string
  title: string
  author: string
  format: 'pdf' | 'epub'
  pages: number
  page: number
  fraction: number
  updated: number
  cover?: string
  shelves?: string[]
  pinned?: boolean
  finished?: boolean
  opened?: number
  bookmarks?: { page: number; fraction: number; label: string }[]
}
export interface LinkDescription {
  to: string
  label: string
  reason?: string
}
export type NoteRole = 'fleeting' | 'reference' | 'main'
export interface Note {
  id: string
  title: string
  body: string
  question?: string
  tags: string[]
  links: string[]
  /** Related flashcards chosen independently of a flashcard's creation source. */
  cardIds?: string[]
  descriptions?: LinkDescription[]
  /** Older notes and new independent claims are main notes by default. */
  role?: NoteRole
  /** Remove a processed capture from the inbox without removing its text. */
  filed?: boolean
  /** Only flagged reference entries are in the Inbox. */
  flagged?: boolean
  /** A reference entry's own locator or the first citation for a main note. */
  source?: Source
  /** Ordered citations. The primary source above is maintained for older readers. */
  sources?: Source[]
  /** Original placement is independent of cross-links and structure notes. */
  address?: string
  predecessor?: string
  updated: number
  created: number
  pinned?: boolean
}
export interface ReaderProps {
  book: Book
  getBlob: (id: string) => Promise<Blob>
  highlights: Highlight[]
  notes: Note[]
  onBookmarks: (bookmarks: NonNullable<Book['bookmarks']>) => void
  onPosition: (page: number, fraction: number) => void
  onHighlight: (h: Highlight, saved: () => void) => void
  onDeleteHighlight: (id: string) => void
  onNote: (source: Source) => void
  onStudy: (source: Source) => void
  onPin: (source: Source) => void
  onCite: (source: Source) => void
  onFigure: (source: Source, image: Blob) => Promise<void>
  onCard: (source: Source) => void
  openNote: (id: string) => void
  onClose: () => void
  target?: Source & { fraction?: number }
  checkingSource?: boolean
  helpOpen?: boolean
  active: boolean
}

import type { Flashcard, ReviewLog } from './recall/types'
export type Point = { x: number; y: number }
export interface NoteVersion {
  id: string
  at: number
  kind: 'edit' | 'delete'
  note: Note
  wikiTargets?: [title: string, id: string][]
  incoming?: string[]
  incomingDescriptions?: { from: string; description: LinkDescription }[]
  cards?: string[]
  position?: Point
}

export type EvidenceLane = 'support' | 'challenge' | 'question'
export interface Evidence {
  id: string
  lane: EvidenceLane
  title: string
  noteId?: string
  source?: Source
  memo?: string
}
export interface MapStep {
  noteId: string
  reason?: string
  level?: number
}
export interface Structure {
  kind: 'hub' | 'train'
  premise?: string
  steps: MapStep[]
  showInConnections?: boolean
}
export interface Board {
  id: string
  title: string
  created: number
  updated: number
  items: Evidence[]
  /** Authored order is independent of how evidence is classified in Studio. */
  structure?: Structure
  draft: string
  first?: string
  recall?: string
  last?: string
  resultId?: string
  publication?: { response: string; material: string; includeOutline: boolean }
  hidden?: boolean
}
export interface DeletedEntry {
  id: string
  at: number
  note: Note
  highlight?: Highlight
  bookTitle?: string
}
export interface Library {
  forecast?: import('./forecast/model').Forecast
  comparison?: import('./lab/records').Comparison
  /** New cards across every deck per local day. Null removes the limit. */
  dailyNew?: number | null
  noteHistory?: NoteVersion[]
  deletedEntries?: DeletedEntry[]
  boards?: Board[]

  books: Book[]
  notes: Note[]
  cards: Flashcard[]
  highlights: Highlight[]
  logs: ReviewLog[]
  positions: Record<string, Point>
  flow?: {
    noteId?: string
    passage?: Source
    prompt?: 'explain' | 'apply' | 'challenge'
    first?: string
    title?: string
    laterQuestion?: string
    step: number
    draft: string
    started: number
    link?: string
    rationale?: string
    resultId?: string
  }
}
export type Write = (update: (data: Library) => Library, files?: Record<string, Blob>) => void
export type Mode = 'Desk' | 'Atlas' | 'Flow' | 'Studio'
