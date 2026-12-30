import type { Book, Note, NoteVersion, Source } from '../types'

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

/** A rectangle in fractions of the image dimensions, independent of viewport or zoom. */
export type Mask = { x: number; y: number; w: number; h: number }
export type Figure = {
  id: string
  width: number
  height: number
  masks: Mask[]
  description?: string
  cue?: string
}
/** Unsaved images live in the tab. Only figure metadata belongs in the card block. */
export type CardDraft = Partial<Flashcard> & {
  imageData?: string
  selection?: string
  withholdCoach?: boolean
}
export interface Flashcard {
  figure?: Figure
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
  /** True only on the first scheduled grade. Older logs omit this property. */
  introduced?: boolean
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
  /** Explicitly include unseen cards beyond today's allowance. */
  allDue?: boolean
  /** Leave untouched starter introductions for later. Keep every scheduled step. */
  skipNewExamples?: boolean
  ids?: string[]
  batch?: ReviewBatch
}

interface Library {
  getBlob: (id: string) => Promise<Blob>
  cards: Flashcard[]
  books: Book[]
  notes: Note[]
}

interface BrowserActions extends Library {
  dailyNew?: number | null
  active: boolean
  onEdit: (draft: CardDraft) => void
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
  noteHistory?: NoteVersion[]
  onCompare: (card: Flashcard) => void
  logs: ReviewLog[]
  options: ReviewOptions
  onClose: () => void
  onGrade: (card: Flashcard, log: ReviewLog) => void
  onUndo: (card: Flashcard, logId: string) => void
}

export interface CardFormProps extends Library {
  compareLinked?: boolean
  draft: CardDraft
  onDraft?: (card: CardDraft) => void
  onSave: (card: Flashcard, imageData?: string) => void
  onClose: () => void
}
