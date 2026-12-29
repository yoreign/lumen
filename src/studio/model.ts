import { samePassage } from '../passages'
export { samePassage } from '../passages'
import { canUseWikiLink, indexNotes, wikiOrText, normalize } from '../links'
import { createCard } from '../recall/scheduler'
import type { Board, Evidence, EvidenceLane, Library, Note, Source } from '../types'
import { uid } from '../utils'

export type Pin = { noteId: string; source?: never } | { source: Source; noteId?: never }
export type StudioAction =
  | { kind: 'boards' | 'newBoard' }
  | { kind: 'renameBoard'; boardId: string }
  | { kind: 'publish'; boardId: string; repairOf?: string }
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

function sameInputs(data: Library, board: Board, saved: Board['publication']) {
  // Once the writer starts revising, skip walking the sources on each key.
  return (
    !!saved &&
    saved.response === stamp(board.draft.trim()) &&
    saved.material === materialStamp(data, board)
  )
}

// A book, page and quotation narrow the search. Only samePassage can decide
// whether two selections refer to the same occurrence, including legacy marks.
function passageNotes(notes: Note[]) {
  const groups = new Map<string, Note[]>()
  const key = (s: Source) => s.bookId + '/' + s.page + '/' + s.quote
  function add(note: Note) {
    const source = note.source
    if (!source) return
    const k = key(source)
    const group = groups.get(k)
    if (group) group.push(note)
    else groups.set(k, [note])
  }
  for (const note of notes) add(note)
  return {
    add,
    find: (s: Source) => groups.get(key(s))?.find((n) => samePassage(n.source, s)),
  }
}

export function passagesWithoutNotes(board: Board, notes: Note[]) {
  const missing = new Set<string>()
  if (!board.items.some((i) => i.source)) return missing
  const sources = passageNotes(notes)
  for (const item of board.items) if (item.source && !sources.find(item.source)) missing.add(item.id)
  return missing
}

export function unavailableNotes(items: Evidence[], notes: Note[]) {
  const missing = new Set<string>()
  if (!items.some((item) => item.noteId)) return missing
  const { byId } = indexNotes(notes)
  for (const item of items) if (item.noteId && !byId.has(item.noteId)) missing.add(item.id)
  return missing
}

export function publicationState(data: Library, board: Board) {
  if (!board.resultId || !sameInputs(data, board, board.publication))
    return { status: 'changed' } as const
  // A wiki title may now belong to another note. Even a restored source
  // elsewhere in the library only counts if this synthesis still links to it.
  const { byId, outgoing } = indexNotes(data.notes)
  const linked = outgoing.get(board.resultId)
  if (!linked) return { status: 'changed' } as const
  const passageGaps = passagesWithoutNotes(board, linked)
  const destinations = new Set(linked.map((note) => note.id))
  const noteGaps = new Set<string>()
  // A missing note was already absent when these inputs were published.
  // For live pins only the actual destination counts, even with identical titles.
  for (const { id, noteId } of board.items)
    if (noteId && byId.has(noteId) && !destinations.has(noteId)) noteGaps.add(id)
  if (noteGaps.size || passageGaps.size) return { status: 'broken', noteGaps, passageGaps } as const
  return { status: 'current' } as const
}

export function matchesPublication(data: Library, board: Board) {
  return publicationState(data, board).status === 'current'
}

export function hasSynthesisCard(data: Library, question: string, draft: string) {
  const front = question.trim(),
    back = draft.trim()
  return data.cards.some(
    (card) => card.deck === 'Synthesis' && card.front === front && card.back === back,
  )
}

function availableTitles(notes: Note[]) {
  const names = new Set(notes.map((n) => normalize(n.title)))
  // Several passages may begin with the same words. Continue from the last
  // suffix allocated in this publication instead of trying them all again.
  const suffixes = new Map<string, number>()
  return (base: string) => {
    const key = normalize(base)
    let i = suffixes.get(key) ?? 1
    let title = base
    while (names.has(normalize(title))) title = base + ' (' + ++i + ')'
    if (i > 1) suffixes.set(key, i)
    names.add(normalize(title))
    return title
  }
}

export function suggestTitle(data: Library, board: Board) {
  const uniqueTitle = availableTitles(data.notes)
  return uniqueTitle(cleanTitle(board.title))
}

export type Publication = {
  title: string
  question?: string
  includeOutline: boolean
  repairOf?: string
}
// A passage becomes its own source note so that every citation, even in a
// synthesis involving several books, can be followed from the map and cards.
// Publish the notes, optional card and board marker in one transaction.
export function publish(data: Library, board: Board, options: Publication) {
  const previous = getBoard(data, board.id)
  const result = previous?.resultId && indexNotes(data.notes).byId.get(previous.resultId)
  if (options.repairOf) {
    // Repair only the version the author inspected. A restored link or a
    // repeated submission must not publish an extra version or review card.
    if (!previous || !result)
      throw Error('The saved synthesis was removed. Return to Studio to check the board.')
    if (
      result.id !== options.repairOf ||
      previous.hidden ||
      publicationState(data, previous).status !== 'broken'
    )
      return { data, note: result }
    board = previous
  }
  const body = board.draft.trim()
  if (!body || !cleanTitle(options.title)) throw Error('Give the synthesis a title and a response.')
  if (
    !options.repairOf &&
    result &&
    sameInputs(data, board, previous.publication) &&
    (previous.publication?.includeOutline === options.includeOutline ||
      publicationState(data, previous).status === 'broken')
  )
    return { data, note: result }
  const t = Date.now()
  const uniqueTitle = availableTitles(data.notes)
  const title = uniqueTitle(cleanTitle(options.title))
  const index = indexNotes(data.notes)
  const sources = board.items.some((i) => i.source) ? passageNotes(data.notes) : undefined
  const added: Note[] = []
  const links = new Set<string>()
  const outline: string[] = []
  for (const lane of lanes) {
    const lines: string[] = []
    for (const item of board.items.filter((i) => i.lane === lane)) {
      const source = item.source
      const pinned = item.noteId ? index.byId.get(item.noteId) : undefined
      let ref = pinned
      if (source && sources) {
        ref = sources.find(source)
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
            title: uniqueTitle(label || pinLabel(data, item)),
            body: options.includeOutline ? item.memo || '' : '',
            tags: ['Sources'],
            links: [],
            source,
            created: t,
            updated: t,
          }
          added.push(ref)
          sources.add(ref)
        }
        // A restored board can carry a note ID and a separate passage on one pin.
        if (pinned && pinned !== ref) links.add(pinned.id)
      }
      if (!ref && item.noteId) continue
      // Inline wiki links are already indexed. A second explicit link would
      // survive deleting the reference from the outline.
      const inline = options.includeOutline && ref && canUseWikiLink(ref.title, data.notes)
      if (ref && !inline) links.add(ref.id)
      const label = ref ? wikiOrText(ref.title, data.notes) : item.title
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
