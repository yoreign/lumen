import { noteLists } from './notes'
import type { Page } from '../context'
import type { Library } from '../types'

export const starts = [
  ['desk', 'Desk'],
  ['atlas', 'Connections'],
  ['maps', 'Maps'],
  ['flow', 'Flow'],
  ['studio', 'Studio'],
  ['library', 'Library'],
  ['notes', 'All notes'],
  ['cards', 'Flashcards'],
  ['resume', 'Last workspace'],
] as const
type Start = (typeof starts)[number][0]
export type Landing = { page: Page; id: string }
const optionKey = 'lumen-opening'
const lastKey = 'lumen-last-workspace'

export function preference(): Start {
  try {
    const saved = localStorage.getItem(optionKey)
    return starts.find(([v]) => v === saved)?.[0] ?? 'desk'
  } catch {
    return 'desk'
  }
}

// Only the workspace and (when relevant) one stable ID cross sessions, never
// the contents of a note, a search, a tag, a citation or a review attempt.
function locationFor(page: Page, id: string): Landing {
  if (page === 'maps' || page === 'bridge') return { page, id }
  if (page === 'reader' || page === 'notes' || page === 'studio' || page === 'atlas') {
    return { page, id: page === 'notes' && id.startsWith('tag:') ? '' : id }
  }
  if (page === 'review') return { page: 'cards', id: '' }
  return { page, id: '' }
}

export function remember(page: Page, id: string) {
  if (preference() !== 'resume') return
  try {
    localStorage.setItem(lastKey, JSON.stringify(locationFor(page, id)))
  } catch {
    /* An unavailable preference should never block navigation. */
  }
}

export function setOpening(value: string, page: Page, id: string) {
  const option = starts.find(([v]) => v === value)?.[0]
  if (!option) return false
  try {
    if (option === 'resume') localStorage.setItem(lastKey, JSON.stringify(locationFor(page, id)))
    else localStorage.removeItem(lastKey)
    localStorage.setItem(optionKey, option)
    return true
  } catch {
    return false
  }
}

export function opening(data: Library, readingBook?: string): Landing {
  const option = preference()
  if (option === 'library' && readingBook) return { page: 'reader', id: readingBook }
  if (option !== 'resume') return { page: option, id: '' }
  const home = { page: 'desk', id: '' } as const
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(lastKey) ?? 'null')
    if (
      !saved ||
      typeof saved !== 'object' ||
      !('page' in saved) ||
      !('id' in saved) ||
      typeof saved.id !== 'string'
    )
      return home
    const { page, id } = saved
    switch (page) {
      case 'reader':
        return data.books.some((b) => b.id === id) ? { page, id } : { page: 'library', id: '' }
      case 'maps':
      case 'bridge':
        return data.boards?.some((b) => b.id === id && b.structure)
          ? { page, id }
          : { page: 'maps', id: '' }
      case 'studio':
        return { page, id: data.boards?.some((b) => b.id === id) ? id : '' }
      case 'notes':
        if (noteLists.includes(id)) return { page, id }
        return { page, id: data.notes.some((n) => n.id === id) ? id : '' }
      case 'atlas':
        return { page, id: data.notes.some((n) => n.id === id) ? id : '' }
      case 'desk':
      case 'library':
      case 'flow':
      case 'cards':
      case 'discover':
      case 'tour':
      case 'compare':
        return { page, id: '' }
      default:
        return home
    }
  } catch {
    return home
  }
}
