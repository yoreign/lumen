import { isMain } from '../zettel/branches'
import { entryForSource, entrySource, sameCitation } from '../zettel/references'
import { getBoard, putBoard } from './boards'
export { getBoard, putBoard, newBoard } from './boards'
import { passagePlace, samePassage, sameSource } from '../passages'
export { samePassage } from '../passages'
import { canUseWikiLink, indexNotes, literal, wikiOrText, normalize } from '../links'
import { createCard } from '../recall/scheduler'
import type { Board, Evidence, EvidenceLane, Library, Note, Source, Structure } from '../types'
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

export function pinLabel(data: Library, pin: Pin | Evidence) {
  if (pin.noteId) {
    return (
      indexNotes(data.notes).byId.get(pin.noteId)?.title ??
      data.noteHistory?.find(
        (x) => x.note.id === pin.noteId && x.kind === 'delete' && x.note.role !== 'reference',
      )?.note.title ??
      'Note removed'
    )
  }
  if (pin.source) {
    const b = data.books.find((book) => book.id === pin.source?.bookId)
    return (b?.title || 'Saved passage') + ' · ' + passagePlace(pin.source, b?.format, 'short')
  }
  return 'title' in pin ? pin.title : ''
}
export function pinText(data: Library, pin: Pin | Evidence) {
  const note = pin.noteId
    ? indexNotes(data.notes).byId.get(pin.noteId)
    : entryForSource(data, pin.source)
  if (note?.role === 'reference') return [note.source?.quote, note.body].filter(Boolean).join('\n\n')
  return note?.body || note?.source?.quote || pin.source?.quote || ''
}
export function hasPin(board: Board, pin: Pin) {
  return board.items.some((e) =>
    pin.noteId
      ? e.noteId === pin.noteId || e.source?.entryId === pin.noteId
      : (pin.source?.entryId !== undefined && pin.source.entryId === e.noteId) ||
        samePassage(e.source, pin.source),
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
  return (
    s && [
      s.bookId,
      s.page,
      s.fraction,
      s.quote,
      s.start,
      s.end,
      s.highlightId,
      ...(s.parts ? [s.parts] : []),
    ]
  )
}

function noteCitations(note?: Note) {
  // Keep existing single-passage fingerprints valid after migration.
  return note?.sources && note.sources.length > 1 ? note.sources.map(citation) : citation(note?.source)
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
        // A reader pin displays its entry's live comment. Keep the old
        // empty slot for a bare quotation, including older unbound pins.
        const comment = !i.noteId && i.source ? entryForSource(data, i.source)?.body : undefined
        return [
          i.title,
          i.memo || '',
          i.noteId,
          citation(i.source),
          note?.title,
          note?.body ?? (comment?.trim() ? comment : undefined),
          noteCitations(note),
        ]
      }),
  )
  // Keep the exact pre-map stamp for existing Studio publications.
  const inputs: unknown[] = [board.title.trim(), columns]
  if (board.structure) {
    const { kind, premise, steps } = board.structure
    const ordered = steps.map(({ noteId, level = 0, reason }) => {
      const note = notes.get(noteId)
      return [noteId, level, reason?.trim() || '', note?.title, note?.body, noteCitations(note)]
    })
    inputs.push([kind, premise?.trim() || '', ordered])
  }
  return stamp(JSON.stringify(inputs))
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
  const byEntry = new Map<string, Note>()
  const key = (s: Source) => s.bookId + '/' + s.page + '/' + s.quote
  function add(note: Note) {
    const source = note.source
    if (!source) return
    if (note.role === 'reference') byEntry.set(note.id, note)
    const k = key(source)
    const group = groups.get(k)
    if (group) group.push(note)
    else groups.set(k, [note])
  }
  for (const note of notes) add(note)
  return {
    add,
    find(s: Source) {
      if (s.entryId) {
        const exact = byEntry.get(s.entryId)
        return exact && samePassage(entrySource(exact), s) ? exact : undefined
      }
      const group = groups.get(key(s))
      return (
        group?.find((n) => n.role === 'reference' && samePassage(n.source, s)) ??
        group?.find((n) => !n.source?.entryId && samePassage(n.source, s))
      )
    },
  }
}

export function passagesWithoutNotes(board: Board, notes: Note[]) {
  const missing = new Set<string>()
  if (!board.items.some((i) => i.source)) return missing
  const sources = passageNotes(notes)
  for (const item of board.items) if (item.source && !sources.find(item.source)) missing.add(item.id)
  return missing
}

// Pin IDs cannot contain a slash. A member can also be pinned as evidence,
// in which case that pin already accounts for its missing link.
export const stepKey = (noteId: string) => 'step/' + noteId

function noteIssues(items: Evidence[], structure: Structure | undefined, test: (id: string) => boolean) {
  const keys = new Set<string>()
  const pinned = new Set<string>()
  for (const { id, noteId } of items) {
    if (!noteId || !test(noteId)) continue
    keys.add(id)
    pinned.add(noteId)
  }
  for (const { noteId } of structure?.steps ?? [])
    if (!pinned.has(noteId) && test(noteId)) keys.add(stepKey(noteId))
  return keys
}

export function unavailableNotes(items: Evidence[], notes: Note[], structure?: Structure) {
  if (!structure?.steps.length && !items.some((item) => item.noteId)) return new Set<string>()
  const { byId } = indexNotes(notes)
  return noteIssues(items, structure, (id) => !byId.has(id))
}

export function publicationState(data: Library, board: Board) {
  // Keep skipped members visible even after publishing the remaining steps.
  // Repairing the links alone cannot restore those notes.
  const availability: { unavailableSteps?: Set<string> } = {}
  if (board.structure) {
    const { byId } = indexNotes(data.notes)
    availability.unavailableSteps = new Set()
    for (const { noteId } of board.structure.steps)
      if (!byId.has(noteId)) availability.unavailableSteps.add(noteId)
  }
  if (!board.resultId || !sameInputs(data, board, board.publication))
    return { status: 'changed', ...availability } as const
  // A wiki title may now belong to another note. Even a restored source
  // elsewhere in the library only counts if this synthesis still links to it.
  const { byId, outgoing } = indexNotes(data.notes)
  const linked = outgoing.get(board.resultId)
  if (!linked) return { status: 'changed', ...availability } as const
  const passageGaps = passagesWithoutNotes(board, linked)
  const destinations = new Set(linked.map((note) => note.id))
  // A missing note was already absent when these inputs were published.
  // For live pins and members, check actual destinations even with identical titles.
  const noteGaps = noteIssues(
    board.items,
    board.structure,
    (id) => byId.has(id) && !destinations.has(id),
  )
  if (noteGaps.size || passageGaps.size)
    return { status: 'broken', noteGaps, passageGaps, ...availability } as const
  return { status: 'current', ...availability } as const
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

export function synthesisQuestion(board: Board) {
  const premise = board.structure?.premise?.trim()
  return premise && /[?？؟]$/.test(premise) ? premise.replace(/\s+/g, ' ') : board.title
}

export type Publication = {
  title: string
  question?: string
  answer?: string
  includeOutline: boolean
  repairOf?: string
  predecessor?: string
}

function mapOutline(structure: Structure, notes: Map<string, Note>, reference: (n: Note) => string) {
  const { steps, kind, premise } = structure
  const train = kind === 'train'
  const lines: string[] = []
  const indents = ['']
  let number = 0
  for (const { noteId, level = 0, reason } of steps) {
    const member = notes.get(noteId)
    const indent = indents[level]
    // A missing parent cannot make its children part of the preceding branch.
    indents[level + 1] = indent
    if (!member || !isMain(member)) continue
    const marker = train && !indent ? ++number + '. ' : '- '
    const next = indent + ' '.repeat(marker.length)
    indents[level + 1] = next
    const label = reference(member) || 'Untitled note'
    const detail = reason?.trim() ? ' — ' + literal(reason.trim()).replaceAll('\n', '\n' + next) : ''
    lines.push(indent + marker + label + detail)
  }
  if (!lines.length && !premise?.trim()) return
  const heading = train ? '### Structure note' : '### Topic hub'
  return [heading, literal(premise?.trim() || ''), lines.join('\n')].filter(Boolean).join('\n\n')
}

// A passage becomes its own reference entry. Give the pin, entry and
// synthesis the same identity in the same transaction, including raw PDF
// passages that were never highlighted.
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
  // A repeated submission can still carry the raw pin from before the first
  // save assigned its entry ID. Reuse only that pin's unchanged locator.
  if (
    previous &&
    result &&
    previous.items !== board.items &&
    board.items.some((i) => i.source && !i.source.entryId)
  ) {
    const saved = new Map(previous.items.map((i) => [i.id, i.source]))
    board = {
      ...board,
      items: board.items.map((item) => {
        const source = saved.get(item.id)
        return source?.entryId && sameSource(item.source, { ...source, entryId: undefined })
          ? { ...item, source }
          : item
      }),
    }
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
  const citations: Source[] = []
  const pinEntries = new Map<string, string>()
  function reference(note: Note) {
    const source = entrySource(note)
    if (source && !citations.some((s) => sameCitation(s, source))) citations.push(source)
    // An explicit duplicate would survive removing the wiki link in Notes.
    if (!options.includeOutline || !canUseWikiLink(note.title, data.notes)) links.add(note.id)
    return options.includeOutline ? wikiOrText(note.title, data.notes) : ''
  }
  if (board.structure) {
    if (options.includeOutline) {
      const section = mapOutline(board.structure, index.byId, reference)
      if (section) outline.push(section)
    } else {
      for (const { noteId } of board.structure.steps) {
        const member = index.byId.get(noteId)
        if (member && isMain(member)) links.add(noteId)
      }
    }
  }
  for (const lane of lanes) {
    const lines: string[] = []
    for (const item of board.items.filter((i) => i.lane === lane)) {
      const source = item.source
      const pinned = item.noteId ? index.byId.get(item.noteId) : undefined
      let ref = pinned
      if (source && sources) {
        ref = sources.find(source)
        if (!ref) {
          if (source.entryId) throw new Error('This reference entry changed. Check the pin in Studio.')
          const name = cleanTitle(source.quote)
          const label =
            name.length > 78
              ? name
                  .slice(0, 76)
                  .replace(/[\uD800-\uDBFF]$/, '')
                  .replace(/\s+\S*$/, '') + '…'
              : name
          const id = uid()
          ref = {
            id,
            title: uniqueTitle(label || pinLabel(data, item)),
            body: options.includeOutline ? item.memo || '' : '',
            tags: ['sources'],
            role: 'reference',
            filed: true,
            links: [],
            source: { ...source, entryId: id },
            created: t,
            updated: t,
          }
          added.push(ref)
          sources.add(ref)
        }
        if (ref.role === 'reference' && !source.entryId) pinEntries.set(item.id, ref.id)
        // A restored board can carry a note ID and a separate passage on one pin.
        if (pinned && pinned !== ref) links.add(pinned.id)
      }
      if (!ref && item.noteId) continue
      const label = ref ? reference(ref) : item.title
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
    tags: ['synthesis'],
    predecessor: options.predecessor,
    ...(citations.length ? { source: citations[0], sources: citations } : {}),
    created: t,
    updated: t,
  }
  const answer = (options.answer ?? body).trim()
  const card =
    answer && options.question?.trim() && !hasSynthesisCard(data, options.question, answer)
      ? createCard({ front: options.question, back: answer, deck: 'Synthesis', noteId: record.id }, t)
      : undefined
  // Publication can create both an entry and its first comment from a
  // pin memo. Compare future edits against the committed material.
  const published = {
    ...data,
    notes: [...data.notes, ...added, record],
    cards: card ? [...data.cards, card] : data.cards,
  }
  const resolved = {
    ...board,
    items: pinEntries.size
      ? board.items.map((item) => {
          const entryId = pinEntries.get(item.id)
          return entryId && item.source ? { ...item, source: { ...item.source, entryId } } : item
        })
      : board.items,
  }
  const next = putBoard(published, {
    ...resolved,
    resultId: record.id,
    hidden: false,
    publication: {
      response: stamp(body),
      material: materialStamp(published, resolved),
      includeOutline: options.includeOutline,
    },
  })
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
