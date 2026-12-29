import { indexNotes, normalize } from '../links'
import { createCard } from '../recall/scheduler'
import type { Board, Evidence, EvidenceLane, Library, Note, Source } from '../types'
import { uid } from '../utils'

export type Pin = { noteId: string; source?: never } | { source: Source; noteId?: never }
export type StudioAction =
  | { kind: 'boards' | 'newBoard' }
  | { kind: 'renameBoard' | 'publish'; boardId: string }
  | { kind: 'collect'; boardId: string; lane: EvidenceLane }
  | { kind: 'evidence'; boardId: string; itemId: string }
  | { kind: 'pin'; material: Pin }
export const lanes = ['support', 'challenge', 'question'] as const
export const labels = { support: 'Supports', challenge: 'Complicates', question: 'Open questions' }

export function newBoard(title: string): Board {
  const now = Date.now()
  return { id: uid(), title: title.trim(), created: now, updated: now, items: [], draft: '' }
}
export function putBoard(data: Library, board: Board) {
  const boards = data.boards ?? []
  const i = boards.findIndex((b) => b.id === board.id)
  const next = { ...board, updated: Date.now() }
  return { ...data, boards: i < 0 ? [...boards, next] : boards.map((b) => (b === boards[i] ? next : b)) }
}
export function getBoard(data: Library, id?: string) {
  const boards = data.boards ?? []
  if (id) return boards.find((b) => b.id === id)
  return boards.reduce<Board | undefined>((a, b) => (!a || b.updated > a.updated ? b : a), undefined)
}

export function pinLabel(data: Library, pin: Pin | Evidence) {
  if (pin.noteId) {
    return (
      indexNotes(data.notes).byId.get(pin.noteId)?.title ??
      data.noteHistory?.find((x) => x.note.id === pin.noteId && x.kind === 'delete')?.note.title ??
      'Note removed'
    )
  }
  if (pin.source) {
    const b = data.books.find((book) => book.id === pin.source?.bookId)
    return (b?.title || 'Saved passage') + (b?.format === 'epub' ? ' · § ' : ' · p. ') + pin.source.page
  }
  return 'title' in pin ? pin.title : ''
}
export function pinText(data: Library, pin: Pin | Evidence) {
  const note = pin.noteId ? indexNotes(data.notes).byId.get(pin.noteId) : undefined
  return note?.body || note?.source?.quote || pin.source?.quote || ''
}
export function samePassage(a?: Source, b?: Source) {
  if (!a || !b || a.bookId !== b.bookId || a.page !== b.page || a.quote !== b.quote) return false
  if (!a.quote) return a.start === b.start && a.fraction === b.fraction

  // The same saved mark can be missing an offset in an older citation.
  // Conflicting IDs or known coordinates must never merge two occurrences.
  if (a.highlightId && b.highlightId)
    return (
      a.highlightId === b.highlightId &&
      (a.start == null || b.start == null || a.start === b.start) &&
      (a.end == null || b.end == null || a.end === b.end)
    )

  if (a.start !== b.start || a.end !== b.end) return false
  // Keep legacy unmarked pins reusable. A fresh selection can stand in for
  // a saved mark only when its complete span matches, even after reflow.
  if (!a.highlightId && !b.highlightId) return true
  return a.start != null && a.end != null && a.end > a.start
}
export function hasPin(board: Board, pin: Pin) {
  return board.items.some((e) =>
    pin.noteId ? e.noteId === pin.noteId : samePassage(e.source, pin.source),
  )
}
export function addPin(board: Board, pin: Pin, lane: EvidenceLane, memo = '') {
  if (hasPin(board, pin)) return board
  const evidence: Evidence = { id: uid(), lane, ...pin, title: '', memo: memo.trim() }
  return { ...board, items: [...board.items, evidence] }
}
export function arrange(board: Board, id: string, lane: EvidenceLane, before?: string) {
  const active = board.items.find((e) => e.id === id)
  if (!active || id === before) return board
  const items = board.items.filter((e) => e !== active)
  const next = items.findIndex((e) => e.id === before && e.lane === lane)
  items.splice(next < 0 ? items.length : next, 0, { ...active, lane })
  return { ...board, items }
}
export function shift(board: Board, item: Evidence, key: string) {
  const pos = lanes.indexOf(item.lane)
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const lane = lanes[pos + (key === 'ArrowLeft' ? -1 : 1)]
    return lane ? arrange(board, item.id, lane) : board
  }
  const items = board.items.filter((i) => i.lane === item.lane)
  const index = items.indexOf(item)
  if (key === 'ArrowUp' && index > 0) return arrange(board, item.id, item.lane, items[index - 1].id)
  if (key === 'ArrowDown' && index < items.length - 1)
    return arrange(board, item.id, item.lane, items[index + 2]?.id)
  return board
}

export function cleanTitle(s: string) {
  return s
    .replace(/[\[\]\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// A compact change detector for the board. The saved note can be edited
// independently, so comparing its body to the draft would be misleading.
function stamp(value: string) {
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i)
    a = Math.imul(a ^ unit, 16777619)
    b = Math.imul(b, 33) ^ unit
  }
  return [value.length, a >>> 0, b >>> 0].map((n) => n.toString(36)).join('-')
}

function citation(s?: Source) {
  return s && [s.bookId, s.page, s.fraction, s.quote, s.start, s.end, s.highlightId]
}

function materialStamp(data: Library, board: Board) {
  const notes = indexNotes(data.notes).byId
  // Follow the visible order in each column. Ignore internal pin IDs,
  // timestamps and blind trials, including after a backup round trip.
  const columns = lanes.map((lane) =>
    board.items
      .filter((i) => i.lane === lane)
      .map((i) => {
        const note = i.noteId ? notes.get(i.noteId) : undefined
        return [
          i.title,
          i.memo || '',
          i.noteId,
          citation(i.source),
          note?.title,
          note?.body,
          citation(note?.source),
        ]
      }),
  )
  return stamp(JSON.stringify([board.title.trim(), columns]))
}

export function matchesPublication(data: Library, board: Board, saved = board.publication) {
  // Once the writer starts revising, skip walking the sources on each key.
  return (
    !!saved &&
    saved.response === stamp(board.draft.trim()) &&
    saved.material === materialStamp(data, board)
  )
}

export function hasSynthesisCard(data: Library, question: string, draft: string) {
  const front = question.trim(),
    back = draft.trim()
  return data.cards.some(
    (card) => card.deck === 'Synthesis' && card.front === front && card.back === back,
  )
}

function uniqueTitle(base: string, names: Set<string>) {
  let i = 1,
    title = base
  while (names.has(normalize(title))) title = base + ' (' + ++i + ')'
  names.add(normalize(title))
  return title
}

export function suggestTitle(data: Library, board: Board) {
  return uniqueTitle(cleanTitle(board.title), new Set(data.notes.map((n) => normalize(n.title))))
}

export type Publication = { title: string; question?: string; includeOutline: boolean }
// A passage becomes its own source note so that every citation, even in a
// synthesis involving several books, can be followed from the map and cards.
// Publish the notes, optional card and board marker in one transaction.
export function publish(data: Library, board: Board, options: Publication) {
  const body = board.draft.trim()
  if (!body || !cleanTitle(options.title)) throw Error('Give the synthesis a title and a response.')
  const previous = getBoard(data, board.id)
  const result = previous?.resultId && indexNotes(data.notes).byId.get(previous.resultId)
  if (
    result &&
    previous.publication?.includeOutline === options.includeOutline &&
    matchesPublication(data, board, previous.publication)
  )
    return { data, note: result }
  const t = Date.now()
  const names = new Set(data.notes.map((n) => normalize(n.title)))
  const title = uniqueTitle(cleanTitle(options.title), names)
  const index = indexNotes(data.notes)
  const added: Note[] = []
  const links = new Set<string>()
  const outline: string[] = []
  for (const lane of lanes) {
    const lines: string[] = []
    for (const item of board.items.filter((i) => i.lane === lane)) {
      const source = item.source
      let ref = item.noteId ? index.byId.get(item.noteId) : undefined
      if (source) {
        ref =
          data.notes.find((n) => samePassage(n.source, source)) ??
          added.find((n) => samePassage(n.source, source))
        if (!ref) {
          const name = cleanTitle(source.quote)
          const label =
            name.length > 78
              ? name
                  .slice(0, 76)
                  .replace(/[\uD800-\uDBFF]$/, '')
                  .replace(/\s+\S*$/, '') + '…'
              : name
          ref = {
            id: uid(),
            title: uniqueTitle(label || pinLabel(data, item), names),
            body: options.includeOutline ? item.memo || '' : '',
            tags: ['Sources'],
            links: [],
            source,
            created: t,
            updated: t,
          }
          added.push(ref)
        }
      }
      if (!ref && item.noteId) continue
      // Inline wiki links are already indexed. A second explicit link would
      // survive deleting the reference from the outline.
      const inline = options.includeOutline && ref && !/[\[\]\n]/.test(ref.title)
      if (ref && !inline) links.add(ref.id)
      const label = ref ? (inline ? '[[' + ref.title + ']]' : ref.title) : item.title
      if (label || item.memo)
        lines.push('- ' + [label, item.memo].filter(Boolean).join(' — ').replaceAll('\n', '\n  '))
    }
    if (lines.length) outline.push('### ' + labels[lane] + '\n\n' + lines.join('\n'))
  }
  const record: Note = {
    id: uid(),
    title,
    body: options.includeOutline && outline.length ? [body, ...outline].join('\n\n') : body,
    links: [...links],
    tags: ['Synthesis'],
    created: t,
    updated: t,
  }
  const card =
    options.question?.trim() && !hasSynthesisCard(data, options.question, body)
      ? createCard({ front: options.question, back: body, deck: 'Synthesis', noteId: record.id }, t)
      : undefined
  const next = putBoard(
    {
      ...data,
      notes: [...data.notes, ...added, record],
      cards: card ? [...data.cards, card] : data.cards,
    },
    {
      ...board,
      resultId: record.id,
      hidden: false,
      publication: {
        response: stamp(body),
        material: materialStamp(data, board),
        includeOutline: options.includeOutline,
      },
    },
  )
  return { data: next, note: record }
}

// A hidden trial must begin without answers, even when the learner has
// already written a synthesis while viewing the material.
export function toggleTrial(board: Board): Board {
  if (!board.hidden) return { ...board, hidden: true, recall: '' }
  const attempt = board.recall?.trim()
  if (!attempt) return { ...board, hidden: false, recall: undefined }
  return {
    ...board,
    hidden: false,
    recall: undefined,
    draft: board.draft.trim() ? board.draft : attempt,
    first: board.first || attempt,
    last: attempt,
  }
}
