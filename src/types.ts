export interface Source {
  bookId: string
  page: number
  fraction?: number
  quote: string
  start?: number
  end?: number
  highlightId?: string
}
export interface Highlight extends Source {
  id: string
  color: string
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
  descriptions?: LinkDescription[]
  /** Older notes and new independent claims are main notes by default. */
  role?: NoteRole
  /** Remove a processed capture from the inbox without removing its text. */
  filed?: boolean
  source?: Source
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
export interface Library {
  forecast?: import('./forecast/model').Forecast
  comparison?: import('./lab/records').Comparison
  /** New cards across every deck per local day. Null removes the limit. */
  dailyNew?: number | null
  noteHistory?: NoteVersion[]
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
