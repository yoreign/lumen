import { indexNotes, literal, normalize, removeNote, wiki } from '../links'
import { removeStep } from '../maps/model'
import type { DeletedEntry, Library, Note, Source } from '../types'
import { uid } from '../utils'
import { saveNote } from '../versions'
import { captureTitle } from './roles'
import { entryForSource, entrySource, marker, replaceCitation, sourcesOf } from './references'

type Part = {
  kind:
    | 'citation'
    | 'link'
    | 'mention'
    | 'outgoing'
    | 'origin'
    | 'pin'
    | 'step'
    | 'result'
    | 'session'
    | 'branch'
  label: string
  index?: number
  pinId?: string
  context?: string[]
}
export interface Use {
  kind: 'note' | 'card' | 'board' | 'flow' | 'forecast'
  id: string
  title: string
  parts: Part[]
  hidden?: boolean
}

/** A use always points to a live, independently editable object. The owning
 * book, its mark, history and computed backlinks aren't extra dependencies. */
export function entryUses(data: Library, entry: Note): Use[] {
  const { id } = entry
  const hits: Use[] = []
  const index = indexNotes(data.notes)
  const references = (source?: Source) => entryForSource(data, source)?.id === id
  const ownsTitle = index.byName.get(normalize(entry.title))?.id === id
  const forecast = data.forecast?.active
  const flow = data.flow
  const active = (target?: string) =>
    !!target &&
    ((forecast?.noteId === target && ['waiting', 'answering'].includes(forecast.phase)) ||
      (flow?.noteId === target && flow.step === 1))
  for (const n of data.notes) {
    if (n.id === id) continue
    const parts: Part[] = []
    sourcesOf(n).forEach((s, i) => {
      if (!references(s)) return
      const context = [...n.body.matchAll(marker)]
        .filter((m) => Number(m[1]) === i + 1)
        .map((m) => n.body.slice(Math.max(0, m.index! - 90), m.index! + m[0].length + 38))
      parts.push({
        kind: 'citation',
        index: i,
        context,
        label:
          'Source ' +
          (i + 1) +
          (context.length
            ? ' · ' + context.length + (context.length === 1 ? ' inline citation' : ' inline citations')
            : ''),
      })
    })
    if (n.links.includes(id)) parts.push({ kind: 'link', label: 'Direct link' })
    if (ownsTitle) {
      const context = [...n.body.matchAll(wiki)]
        .filter((m) => normalize(m[1]) === normalize(entry.title))
        .map((m) => n.body.slice(Math.max(0, m.index! - 55), m.index! + m[0].length + 55))
      if (context.length) parts.push({ kind: 'mention', label: 'Written link in the text', context })
    }
    if (entry.links.includes(n.id) || index.outgoing.get(id)?.includes(n))
      parts.push({ kind: 'outgoing', label: 'Linked from this entry' })
    if (n.predecessor === id) parts.push({ kind: 'branch', label: 'Original predecessor' })
    if (parts.length)
      hits.push({
        kind: 'note',
        id: n.id,
        title: active(n.id) ? 'Active exercise' : n.title,
        parts,
        hidden: active(n.id),
      })
  }
  for (const card of data.cards) {
    const parts: Part[] = []
    if (references(card.source)) parts.push({ kind: 'citation', label: 'Flashcard source' })
    if (card.noteId === id) parts.push({ kind: 'origin', label: 'Originating note' })
    if (parts.length) hits.push({ kind: 'card', id: card.id, title: card.front || card.deck, parts })
  }
  for (const b of data.boards ?? []) {
    const parts: Part[] = []
    const step = b.structure?.steps.findIndex((s) => s.noteId === id) ?? -1
    if (step >= 0) parts.push({ kind: 'step', label: 'Step ' + (step + 1) })
    if (b.resultId === id) parts.push({ kind: 'result', label: 'Published work' })
    b.items.forEach((item, i) => {
      if (item.noteId === id || references(item.source))
        parts.push({
          kind: 'pin',
          label: 'Pin ' + (i + 1),
          pinId: item.id,
          context: b.hidden ? undefined : [item.title, item.memo ?? ''],
        })
    })
    if (parts.length)
      hits.push({
        kind: 'board',
        id: b.id,
        title: b.hidden ? 'Hidden sources in Studio' : b.title,
        parts,
        hidden: b.hidden,
      })
  }
  if (flow && flow.step < 4 && (flow.noteId === id || flow.link === id || references(flow.passage)))
    hits.push({
      kind: 'flow',
      id: 'flow',
      title: 'Flow',
      parts: [{ kind: 'session', label: 'Current exercise' }],
      hidden: true,
    })
  if (forecast?.noteId === id)
    hits.push({
      kind: 'forecast',
      id: forecast.id,
      title: 'One-day check',
      parts: [{ kind: 'session', label: 'Current exercise' }],
      hidden: true,
    })
  return hits
}

// Convert written links to ordinary prose without removing the words. Only
// replace the exact title whose resolved target the user just reviewed.
function unlinkText(body: string, from: Note, to?: Note) {
  return body.replace(wiki, (m, title: string) =>
    normalize(title) !== normalize(from.title) ? m : to ? '[[' + to.title + ']]' : literal(title),
  )
}

export function resolveUse(
  data: Library,
  entry: Note,
  use: Use,
  part: Part,
  replacement?: Note,
): Library {
  if (
    !data.notes.includes(entry) ||
    use.hidden ||
    (replacement &&
      (replacement.role !== 'reference' ||
        !replacement.source ||
        replacement.id === entry.id ||
        !data.notes.includes(replacement)))
  )
    return data
  const now = Date.now()
  const source = replacement && entrySource(replacement)
  if (use.kind === 'note') {
    const note = data.notes.find((n) => n.id === use.id)
    if (!note) return data
    const revise = (old: Note, changes: Partial<Note>) =>
      saveNote(data, old, { ...old, ...changes, updated: now })
    if (part.kind === 'citation' && part.index !== undefined)
      return revise(note, replaceCitation(note, part.index, source))
    if (part.kind === 'mention') return revise(note, { body: unlinkText(note.body, entry, replacement) })
    if (part.kind === 'link') {
      const links = note.links.filter((id) => id !== entry.id)
      if (replacement && !links.includes(replacement.id)) links.push(replacement.id)
      return revise(note, { links })
    }
    if (part.kind === 'outgoing')
      return revise(entry, {
        links: entry.links.filter((id) => id !== note.id),
        body: unlinkText(entry.body, note),
      })
    if (part.kind === 'branch') return revise(note, { predecessor: undefined })
  }
  if (use.kind === 'card') {
    return {
      ...data,
      cards: data.cards.map((c) =>
        c.id !== use.id
          ? c
          : {
              ...c,
              updated: now,
              ...(part.kind === 'origin' ? { noteId: replacement?.id } : { source }),
            },
      ),
    }
  }
  if (use.kind === 'board') {
    return {
      ...data,
      boards: data.boards?.map((b) => {
        if (b.id !== use.id || b.hidden) return b
        const next = { ...b, updated: now }
        if (part.kind === 'step' && b.structure) next.structure = removeStep(b.structure, entry.id)
        if (part.kind === 'result') {
          next.resultId = undefined
          next.publication = undefined
        }
        if (part.kind === 'pin') {
          next.items = b.items.flatMap((item) => {
            if (item.id !== part.pinId) return [item]
            if (replacement)
              return [
                {
                  ...item,
                  title: replacement.title,
                  noteId: item.noteId === entry.id ? replacement.id : item.noteId,
                  source: item.source ? source : undefined,
                },
              ]
            if (item.noteId && item.noteId !== entry.id) return [{ ...item, source: undefined }]
            // A memo is authored writing. Retain it as an independent idea.
            return item.memo?.trim()
              ? [{ ...item, source: undefined, noteId: undefined, title: 'Saved memo' }]
              : []
          })
        }
        return next
      }),
    }
  }
  return data
}

export function deleteEntry(data: Library, note: Note): Library {
  if (
    note.role !== 'reference' ||
    !note.source ||
    !data.notes.includes(note) ||
    entryUses(data, note).length
  )
    return data
  const highlight = data.highlights.find((h) => h.id === note.source?.highlightId)
  const bookTitle = data.books.find((b) => b.id === note.source?.bookId)?.title
  const recovery: DeletedEntry = { id: uid(), at: Date.now(), note, highlight, bookTitle }
  const next = removeNote(data, note.id)
  // The last version has its own unlimited lifetime. Expiring a rolling edit
  // or restoring an old note must not become another way to recover this entry.
  const flow = data.flow
  const completed =
    flow?.step === 4 &&
    (flow.noteId === note.id ||
      flow.link === note.id ||
      entryForSource(data, flow.passage)?.id === note.id)
  return {
    ...next,
    flow: completed ? undefined : next.flow,
    highlights: highlight ? data.highlights.filter((h) => h !== highlight) : data.highlights,
    noteHistory: data.noteHistory
      ?.filter((v) => v.note.id !== note.id)
      .map((v) => {
        // Never leave an active [[name]] in a restorable version after the
        // reader explicitly unlinked it. A new entry can reuse the old title.
        if (!v.wikiTargets?.some(([, id]) => id === note.id)) return v
        const targets = new Map(v.wikiTargets)
        const body = v.note.body.replace(wiki, (match, name: string) =>
          targets.get(normalize(name)) === note.id ? literal(name) : match,
        )
        return {
          ...v,
          note: { ...v.note, body },
          wikiTargets: v.wikiTargets.filter(([, id]) => id !== note.id),
        }
      }),
    deletedEntries: [recovery, ...(data.deletedEntries ?? [])],
  }
}

export function recoveryConflict(data: Library, item: DeletedEntry) {
  const s = item.note.source
  if (!s) return
  return entryForSource(data, { ...s, entryId: undefined, highlightId: undefined })
}

export function restoreEntry(data: Library, item: DeletedEntry, append = false): Library {
  const s = item.note.source
  if (!s || !data.deletedEntries?.includes(item) || !data.books.some((b) => b.id === s.bookId))
    return data
  const conflict = recoveryConflict(data, item)
  const now = Date.now()
  const deletedEntries = data.deletedEntries.filter((x) => x !== item)
  if (conflict) {
    if (!append || !item.note.body.trim()) return data
    const body = [conflict.body, item.note.body.replace(wiki, (_m, t: string) => literal(t))]
      .filter(Boolean)
      .join('\n\n')
    return { ...saveNote(data, conflict, { ...conflict, body, updated: now }), deletedEntries }
  }
  // New identities prevent an old version, URL or unfinished draft from
  // reconnecting to a passage that was deliberately unlinked.
  const id = uid()
  const highlightId = item.highlight ? uid() : undefined
  const note: Note = {
    ...item.note,
    id,
    updated: now,
    links: [],
    cardIds: undefined,
    descriptions: undefined,
    flagged: false,
    body: item.note.body.replace(wiki, (_m, t: string) => literal(t)),
    title: captureTitle(
      item.note.title,
      new Set(data.notes.map((n) => normalize(n.title))),
      'Restored entry',
    ),
    source: { ...s, entryId: id, highlightId },
  }
  return {
    ...data,
    notes: [...data.notes, note],
    deletedEntries,
    highlights:
      item.highlight && highlightId
        ? [...data.highlights, { ...item.highlight, id: highlightId, entryId: id }]
        : data.highlights,
  }
}

export function forgetEntries(data: Library, items: DeletedEntry[]): Library {
  const ids = new Set(items.map((x) => x.note.id))
  const marks = new Set(items.map((x) => x.note.source?.highlightId).filter(Boolean))
  return {
    ...data,
    deletedEntries: data.deletedEntries?.filter((x) => !items.includes(x)),
    noteHistory: data.noteHistory
      ?.filter((v) => !ids.has(v.note.id))
      .map((v) => {
        let note = v.note
        const sources = sourcesOf(note)
        for (let i = sources.length - 1; i >= 0; i--) {
          const s = sources[i]
          if ((s.entryId && ids.has(s.entryId)) || (s.highlightId && marks.has(s.highlightId)))
            note = replaceCitation(note, i)
        }
        return note === v.note ? v : { ...v, note }
      }),
  }
}
