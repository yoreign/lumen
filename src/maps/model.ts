import { isMain } from '../zettel/branches'
import { samePassage } from '../passages'
import type { Flashcard } from '../recall/types'
import { getBoard, newBoard } from '../studio/boards'
import type { Board, Library, MapStep, Source, Structure } from '../types'

export const mapLimit = 500
export const maxLevel = 5

export function newMap(
  title: string,
  kind: Structure['kind'],
  noteIds: string[] = [],
  premise?: string,
): Board {
  const structure: Structure = { kind, steps: [] }
  if (premise?.trim()) structure.premise = premise.trim()
  return appendSteps({ ...newBoard(title), structure }, noteIds)
}

export function isMember(board: Board, noteId: string): boolean {
  return board.structure?.steps.some((step) => step.noteId === noteId) ?? false
}

// An explicit addition can give an existing board a map. Keep its evidence,
// draft and publication independent. Accept the whole batch or leave it alone.
export function appendSteps(board: Board, ids: string[]): Board {
  const structure: Structure = board.structure ?? { kind: 'hub', steps: [] }
  const members = new Set(structure.steps.map((step) => step.noteId))
  const added: MapStep[] = []
  for (const noteId of ids) {
    if (!noteId || members.has(noteId)) continue
    if (structure.steps.length + added.length >= mapLimit) return board
    members.add(noteId)
    added.push({ noteId })
  }
  if (!added.length) return board
  return { ...board, structure: { ...structure, steps: [...structure.steps, ...added] } }
}

const level = (step: MapStep) => step.level ?? 0

// A branch is the consecutive range up to its next sibling or an ancestor's sibling.
function afterBranch(steps: MapStep[], start: number) {
  const depth = level(steps[start])
  let end = start + 1
  while (end < steps.length && level(steps[end]) > depth) end++
  return end
}

export type Placement = { mode: 'follow' | 'branch'; reason: string }

// Recompute against the current tree, never a position captured when the
// writer opened. Neither choice moves existing children under the new note.
export function planContinuation(data: Library, mapId: string | undefined, from: string) {
  const board = mapId ? getBoard(data, mapId) : undefined
  if (board?.hidden) return { problem: 'Show sources in Studio before adding to this map.' }
  if (!board || !board.structure) return { problem: 'This map is no longer available.' }
  const structure = board.structure
  const { steps } = structure
  if (steps.length >= mapLimit)
    return { problem: 'This map has reached its limit of ' + mapLimit + ' notes.' }
  const index = steps.findIndex((step) => step.noteId === from)
  if (index < 0) return { problem: 'The starting note is no longer on this map.' }
  const anchor = data.notes.find((note) => note.id === from && isMain(note))
  if (!anchor)
    return { problem: 'The starting note has been removed. You can restore it from note history.' }
  const depth = level(steps[index])
  const canBranch = depth < maxLevel
  const insert = (noteId: string, placement: Placement): Board | undefined => {
    if (
      !noteId ||
      steps.some((step) => step.noteId === noteId) ||
      data.notes.some((n) => n.id === noteId)
    )
      return
    if (placement.mode === 'branch' && !canBranch) return
    const reason = placement.reason.trim()
    if (reason.length > 2000) return
    const next: MapStep = { noteId }
    const indentation = depth + Number(placement.mode === 'branch')
    if (indentation) next.level = indentation
    if (reason) next.reason = reason
    const at = afterBranch(steps, index)
    return {
      ...board,
      structure: { ...structure, steps: [...steps.slice(0, at), next, ...steps.slice(at)] },
    }
  }
  return { anchor, canBranch, insert }
}

function shiftLevel(steps: MapStep[], by: 1 | -1) {
  return steps.map((step) => ({ ...step, level: level(step) + by }))
}

export function moveStep(
  structure: Structure,
  noteId: string,
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
): Structure {
  const start = structure.steps.findIndex((step) => step.noteId === noteId)
  if (start < 0) return structure
  const steps = structure.steps.slice()
  const depth = level(steps[start])
  let branch = steps.splice(start, afterBranch(steps, start) - start)
  let target = start
  if (key === 'ArrowUp' || key === 'ArrowRight') {
    let previous = start - 1
    while (previous >= 0 && level(steps[previous]) > depth) previous--
    if (previous < 0 || level(steps[previous]) !== depth) return structure
    if (key === 'ArrowUp') target = previous
    else {
      // In place, the indented branch becomes the previous sibling's last child.
      if (branch.some((item) => level(item) >= maxLevel)) return structure
      branch = shiftLevel(branch, 1)
    }
  } else if (key === 'ArrowDown') {
    if (start === steps.length || level(steps[start]) !== depth) return structure
    target = afterBranch(steps, start)
  } else if (key === 'ArrowLeft') {
    if (!depth) return structure
    // Leave all later siblings with their parent before outdenting this branch.
    while (target < steps.length && level(steps[target]) >= depth) target++
    branch = shiftLevel(branch, -1)
  } else return structure
  steps.splice(target, 0, ...branch)
  return { ...structure, steps }
}

export function removeStep(structure: Structure, noteId: string): Structure {
  const { steps } = structure
  const start = steps.findIndex((step) => step.noteId === noteId)
  if (start < 0) return structure
  const end = afterBranch(steps, start)
  const children = shiftLevel(steps.slice(start + 1, end), -1)
  return { ...structure, steps: [...steps.slice(0, start), ...children, ...steps.slice(end)] }
}

// A page position or repeated wording alone cannot place a card in a map.
// Keep raw offsets even when the reader has collapsed whitespace in a quote.
function precise(source?: Source) {
  if (!source) return
  const { bookId, page, start, end, highlightId } = source
  if (!bookId || !Number.isSafeInteger(page) || page < 1) return
  if (!highlightId && (start === undefined || end === undefined)) return
  if (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) return
  if (end !== undefined && (!Number.isSafeInteger(end) || end <= (start ?? 0))) return
  const quote = source.quote.replace(/\s+/g, ' ').trim()
  if (quote) return quote === source.quote ? source : { ...source, quote }
}

function keys(source: Source) {
  const { bookId, page, start, end, highlightId } = source
  const result = highlightId ? ['mark/' + highlightId] : []
  if (start !== undefined && end !== undefined) result.push(JSON.stringify([bookId, page, start, end]))
  return result
}

function matches(a: Source, b: Source) {
  if (!samePassage(a, b)) return false
  // Partial offsets on the same old mark must still form a possible span.
  const start = a.start ?? b.start
  const end = a.end ?? b.end
  return start === undefined || end === undefined || end > start
}

export function cardsForNotes(data: Library, noteIds: string[], resultId?: string): Flashcard[] {
  if (!data.cards.length || (!noteIds.length && !resultId)) return []
  const wanted = new Set(noteIds)
  // A published synthesis contributes direct cards only. Its own citation
  // counts as a passage only if the learner explicitly mapped the note.
  const directOnly = resultId && !wanted.has(resultId) ? resultId : undefined
  if (directOnly) wanted.add(directOnly)
  const live = new Set<string>()
  const sources = new Map<string, Source[]>()
  for (const note of data.notes) {
    if (!wanted.has(note.id)) continue
    live.add(note.id)
    const source = note.id === directOnly ? undefined : precise(note.source)
    if (source) {
      for (const key of keys(source)) {
        const group = sources.get(key)
        if (group) group.push(source)
        else sources.set(key, [source])
      }
    }
    if (live.size === wanted.size) break
  }
  if (!live.size) return []
  return data.cards.filter((card) => {
    if (card.noteId && live.has(card.noteId)) return true
    if (!sources.size) return false
    const source = precise(card.source)
    return source && keys(source).some((key) => sources.get(key)?.some((ref) => matches(ref, source)))
  })
}

export function mapCards(data: Library, board: Board): Flashcard[] {
  if (!board.structure || board.hidden) return []
  return cardsForNotes(
    data,
    board.structure.steps.map((step) => step.noteId),
    board.resultId,
  )
}
