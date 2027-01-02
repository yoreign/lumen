import { createContext, useContext, useLayoutEffect, type RefObject } from 'react'
import { entrySource } from './zettel/references'
import type { Book, Library, Note, Source, Write } from './types'
import type { dailyPlan } from './recall/daily'
import type { ReviewOptions, CardDraft } from './recall/types'
import type { Store } from './store'
import type { StudioAction } from './studio/model'
export type Page =
  | 'desk'
  | 'atlas'
  | 'maps'
  | 'bridge'
  | 'flow'
  | 'notes'
  | 'library'
  | 'reader'
  | 'cards'
  | 'review'
  | 'studio'
  | 'tour'
  | 'compare'
  | 'discover'
export const collectionActions = {
  fresh: { busy: 'Starting a fresh library', failed: 'Library could not be cleared' },
  backup: { busy: 'Restoring your library', failed: 'Backup was not restored' },
  examples: { busy: 'Updating examples', failed: 'Examples could not be updated' },
  books: { busy: 'Saving your books', failed: 'Books could not be added' },
  notes: { busy: 'Saving your notes', failed: 'Notes could not be imported' },
  cards: { busy: 'Saving your flashcards', failed: 'Flashcards could not be imported' },
}
export type CollectionUpdate = keyof typeof collectionActions
export type Overlay =
  | StudioAction
  | import('./maps/workspace').MapAction
  | { kind: 'plan' }
  | { kind: 'forecast'; noteId?: string }
  | { kind: 'timer' }
  | { kind: 'protectFigures' }
  | { kind: 'storage' }
  | { kind: 'restoreFailure'; changed: boolean; operation: CollectionUpdate; reason?: string }
  | { kind: 'bookDetails'; id: string }
  | { kind: 'shelf'; name: string; onSave: (key: string) => void }
  | { kind: 'bookNotebook'; id: string; entryId?: string }
  | { kind: 'cite'; source: Source }
  | { kind: 'mapCard'; id: string; hide?: string }
  | {
      kind: 'describe'
      from: string
      to?: string
      directed?: boolean
      proposed?: string
      onCreated?: () => void
    }
  | { kind: 'history'; id?: string }
  | { kind: 'recallMap'; id: string }
  | { kind: 'connection'; left: string; right?: string }
  | { kind: 'extract'; id: string }
  | { kind: 'linkNote' | 'removeNote' | 'removeMark' | 'removeBook'; id: string }
  | {
      kind: 'note'
      quick?: boolean
      mapId?: string
      continueFrom?: string
      placement?: import('./maps/model').Placement
      resume?: string
      draft: Partial<Note>
      extraction?: import('./zettel/passages').Extraction
      onCancel?: () => void
    }
  | { kind: 'card'; resume?: string; draft: CardDraft; compareLinked?: boolean }
  | { kind: 'settings'; section?: import('./settings/SettingsLayout').SettingsSection }
  | { kind: 'create'; focusDrafts?: boolean }
  | { kind: 'search' | 'help' | 'import' | 'science' | 'guide' | 'markdown' }
  | {
      kind: 'confirm'
      title: string
      description: string
      label: string
      action: () => void
      tone?: 'primary' | 'danger'
    }
export type SavedItem = { kind: 'note' | 'card'; id: string; undo?: () => void; followUp?: string }
export type DeletionTarget = { kind: 'removeNote' | 'removeMark'; id: string }
export interface Workspace {
  rememberReview: (target: DeletionTarget) => void
  guidePractice?: { title: string; count: number }
  data: Library
  write: Write
  store: Store
  startFresh: () => void
  restoreBackup: (next: { data: Library; files: Record<string, Blob> }) => void
  updateExamples: (next: { data: Library; files: Record<string, Blob> }) => void
  importNotes: (notes: Note[]) => void
  importBooks: (books: Book[], files: Record<string, Blob>, open: boolean) => void
  plan: ReturnType<typeof dailyPlan>
  active: boolean
  page: Page
  id: string
  now: number
  go: (page: Page, id?: string) => void
  resumeBook?: string
  visitLibrary: () => 'reader' | 'library'
  selectedNote: RefObject<{ id?: string; topic?: string } | undefined>
  openNote: (id: string) => void
  openSource: (source: Source, intent?: 'continue' | 'preview') => void
  studyPassage: (source: Source) => void
  edit: (draft?: Partial<Note>) => void
  card: (draft?: CardDraft) => void
  review: (options?: ReviewOptions) => void
  show: (overlay: Overlay | null) => void
  toast: (message: string, item?: SavedItem) => void
  back: (fallback: Page) => void
}
export const Context = createContext<Workspace>(null!)
export const useWorkspace = () => useContext(Context)
// Atlas can move without rewriting the route. Expose its selection to
// command callbacks, without rerendering the shell on every arrow press.
export function useSelectedNote(id?: string, topic?: string) {
  const { selectedNote } = useWorkspace()
  useLayoutEffect(() => {
    selectedNote.current = { id, topic }
    return () => {
      selectedNote.current = undefined
    }
  }, [id, topic, selectedNote])
}
export function byDate<T extends { updated: number }>(a: T, b: T) {
  return b.updated - a.updated
}
export function replace<T extends { id: string }>(items: T[], item: T) {
  return items.some((x) => x.id === item.id)
    ? items.map((x) => (x.id === item.id ? item : x))
    : [...items, item]
}
const tones = ['#db754a', '#47927b', '#7f79b6', '#c39a34', '#5a88bd', '#bf6881']
export function color(tag?: string) {
  if (!tag) return '#83898b'
  const i = ['memory', 'systems', 'attention'].indexOf(tag.toLowerCase())
  return tones[i < 0 ? [...tag].reduce((a, b) => a + b.charCodeAt(0), 0) % tones.length : i]
}
// One frequency index per immutable library snapshot. The sidebar and every
// editor see the same saved topics, including after restores and deletions.
const tagIndexes = new WeakMap<Note[], readonly [string, number][]>()
export function tagsOf(notes: Note[]) {
  const saved = tagIndexes.get(notes)
  if (saved) return saved
  const counts = new Map<string, number>()
  for (const n of notes) for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  const index = [...counts.entries()].sort((a, b) => b[1] - a[1])
  tagIndexes.set(notes, index)
  return index
}
export function relative(t: number, now = Date.now()) {
  const minutes = Math.floor((now - t) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return minutes + 'm ago'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago'
  if (minutes < 10080) return Math.floor(minutes / 1440) + 'd ago'
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
export function noteCard(n: Note): CardDraft {
  const deck = n.tags[0]
  if (n.role === 'reference')
    return {
      deck,
      source: entrySource(n),
      front: n.question || undefined,
      back: n.body.trim() || n.source?.quote,
    }
  if (n.role === 'fleeting')
    return { deck, noteId: n.id, front: n.question || undefined, back: n.body.trim() }
  return { deck, noteId: n.id }
}
