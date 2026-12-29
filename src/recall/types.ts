import type { Book, Note, Source } from '../types'

export type Grade = 1 | 2 | 3 | 4

/** FSRS memory without Date objects so an exported library round-trips through JSON. */
export interface Schedule {
  stability: number
  difficulty: number
  scheduledDays: number
  learningStep: number
  scheduleStatus: 'new' | 'learning' | 'review'
  reps: number
  lapses: number
  state: 0 | 1 | 2 | 3
  lastReviewAt: number
}

export interface Flashcard {
  id: string
  front: string
  back: string
  deck: string
  created: number
  updated: number
  due: number
  schedule?: Schedule
  suspended?: boolean
  buriedUntil?: number
  flagged?: boolean
  source?: Source
  noteId?: string
}

export interface ReviewLog {
  id: string
  cardId: string
  deck: string
  at: number
  grade: Grade
  elapsed: number
}

/** Session limits are local to this review. They never change a card's schedule. */
export interface ReviewBatch {
  limit: 5 | 10 | 20
  newLimit: number
}

export interface ReviewOptions {
  /** Omit for all decks. */
  deck?: string
  /** A separate, untracked practice pass through the selected cards. */
  practice?: boolean
  ids?: string[]
  batch?: ReviewBatch
}

interface Library {
  cards: Flashcard[]
  books: Book[]
  notes: Note[]
}

interface BrowserActions extends Library {
  active: boolean
  onEdit: (draft: Partial<Flashcard>) => void
  onChange: (card: Flashcard) => void
  openNote: (id: string) => void
  openSource: (source: Source) => void
}

export interface FlashcardsProps extends BrowserActions {
  logs: ReviewLog[]
  onReview: (options: ReviewOptions) => void
  onImport?: (cards: Flashcard[]) => void
  onDelete: (card: Flashcard) => void
}

export interface ReviewProps extends BrowserActions {
  options: ReviewOptions
  onClose: () => void
  onGrade: (card: Flashcard, log: ReviewLog) => void
  onUndo: (card: Flashcard, logId: string) => void
}

export interface CardFormProps extends Library {
  draft: Partial<Flashcard>
  onDraft?: (card: Partial<Flashcard>) => void
  onSave: (card: Flashcard) => void
  onClose: () => void
}
