import { uid } from '../utils'
import type { Flashcard } from './types'

export function createCard(draft: Partial<Flashcard>, now = Date.now()): Flashcard {
  return {
    ...draft,
    id: draft.id ?? uid(),
    front: draft.front?.trim() ?? '',
    back: draft.back?.trim() ?? '',
    deck: draft.deck?.trim() || 'General',
    created: draft.created ?? now,
    updated: draft.updated ?? now,
    due: draft.due ?? now,
  }
}
