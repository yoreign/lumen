import { canUseWikiLink, indexNotes, literal, normalize, removeNote, rename, wiki } from './links'
import { sameSource } from './passages'
import type { MarkEdit } from './marks'
import { saveEntryMark } from './zettel/entryMark'
export { sameSource } from './passages'
import { deleteEntry } from './zettel/deletion'
import { entryForSource, sourcesOf, replaceCitation } from './zettel/references'
import { validPredecessor } from './zettel/branches'
import { normalizeNoteTopics } from './zettel/libraryTopics'
import { normalizeTopics } from './zettel/topics'
import { uid } from './utils'
import type { Library, Note, NoteVersion, LinkDescription } from './types'

const maxBytes = 6 * 1024 * 1024
const sizes = new WeakMap<NoteVersion, number>()

// Record each resolved name once. The archived Markdown stays exactly as written.
function wikiTargets(notes: Note[], body: string) {
  const targets = new Map<string, string>()
  if (!body.includes('[[')) return targets
  const { byName } = indexNotes(notes)
  for (const [, name] of body.matchAll(wiki)) {
    const key = normalize(name)
    const target = byName.get(key)
    if (target) targets.set(key, target.id)
  }
  return targets
}

// Entries are immutable. Measure each once using its actual UTF-8 JSON size.
function remember(d: Library, event: Omit<NoteVersion, 'id' | 'at'>, at = Date.now()): NoteVersion[] {
  const newest: NoteVersion = { ...event, note: normalizeNoteTopics(event.note), at, id: uid() }
  const targets = wikiTargets(d.notes, event.note.body)
  if (targets.size) newest.wikiTargets = [...targets]
  const kept: NoteVersion[] = []
  let used = 2 // array delimiters
  for (const item of [newest, ...(d.noteHistory ?? [])]) {
    if (kept.length === 50) break
    const bytes = sizes.get(item) ?? new TextEncoder().encode(JSON.stringify(item)).length
    sizes.set(item, bytes)
    used += bytes + (kept.length ? 1 : 0)
    if (kept.length && used > maxBytes) break
    kept.push(item)
  }
  return kept
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((item, i) => item === b[i])
}

function sameDescriptions(a: LinkDescription[] = [], b: LinkDescription[] = []) {
  return (
    a.length === b.length &&
    a.every((x, i) => x.to === b[i].to && x.label === b[i].label && x.reason === b[i].reason)
  )
}

// The wiki text or explicit link is authoritative. Removing the last
// reference removes its caption too, with the earlier value in history.
function retainDescriptions(notes: Note[], note: Note) {
  if (!note.descriptions?.length) return note
  const links = new Set([...note.links, ...wikiTargets(notes, note.body).values()])
  const { byId } = indexNotes(notes)
  const descriptions = note.descriptions.filter(
    (d) => d.to !== note.id && links.has(d.to) && byId.has(d.to),
  )
  return descriptions.length === note.descriptions.length ? note : { ...note, descriptions }
}

export function sameContent(a: Note, b: Note) {
  return (
    a.title === b.title &&
    a.body === b.body &&
    a.question === b.question &&
    (a.role ?? 'main') === (b.role ?? 'main') &&
    !!a.filed === !!b.filed &&
    !!a.flagged === !!b.flagged &&
    a.predecessor === b.predecessor &&
    sourcesOf(a).length === sourcesOf(b).length &&
    sourcesOf(a).every((s, i) => sameSource(s, sourcesOf(b)[i])) &&
    (a.tags === b.tags || sameList(normalizeTopics(a.tags), normalizeTopics(b.tags))) &&
    sameList(a.links, b.links) &&
    sameList(a.cardIds ?? [], b.cardIds ?? []) &&
    sameDescriptions(a.descriptions, b.descriptions)
  )
}

export function saveNote(d: Library, old: Note | undefined, note: Note, mark?: MarkEdit): Library {
  note = normalizeNoteTopics(note)
  if (note.role === 'reference' && note.source && note.source.entryId !== note.id)
    note = { ...note, source: { ...note.source, entryId: note.id } }
  note = retainDescriptions(d.notes, note)
  const changed = old && !sameContent(old, note)
  // A restored session may come from a device with a faster clock.
  // Order real edits after the reading, even within one clock tick. A
  // no-op Save must not make an earlier prompt appear to be missing.
  let at = Date.now()
  if (old && d.flow?.noteId === old.id && d.flow.step < 4) {
    if (changed) at = Math.max(at, Math.min(d.flow.started + 1, 8_640_000_000_000_000))
    note = { ...note, updated: changed ? Math.max(note.updated, at) : old.updated }
  }
  const next = { ...d, notes: rename(d.notes, old, note) }
  if (old && changed) next.noteHistory = remember(d, { kind: 'edit', note: old }, at)
  return saveEntryMark(next, note, mark)
}

export function setNoteLink(d: Library, from: string, to: string, linked = true): Library {
  const note = d.notes.find((n) => n.id === from)
  if (!note || note.links.includes(to) === linked) return d
  if (linked && (from === to || !d.notes.some((n) => n.id === to))) return d
  const links = linked ? [...note.links, to] : note.links.filter((id) => id !== to)
  return saveNote(d, note, { ...note, links, updated: Date.now() })
}

export function deleteNote(d: Library, id: string, detachBranches = false): Library {
  const note = d.notes.find((n) => n.id === id)
  if (!note) return d
  if (note.role === 'reference' && note.source) return deleteEntry(d, note)
  if (d.notes.some((n) => n.predecessor === id)) {
    if (!detachBranches) return d
    d = {
      ...d,
      notes: d.notes.map((n) => (n.predecessor === id ? { ...n, predecessor: undefined } : n)),
    }
  }
  const incomingDescriptions = d.notes.flatMap((n) => {
    const description = n.descriptions?.find((x) => x.to === id)
    return description ? [{ from: n.id, description }] : []
  })
  const noteHistory = remember(d, {
    ...(incomingDescriptions.length ? { incomingDescriptions } : {}),
    kind: 'delete',
    note,
    incoming: d.notes.filter((n) => n.id !== id && n.links.includes(id)).map((n) => n.id),
    cards: d.cards.filter((c) => c.noteId === id).map((c) => c.id),
    position: d.positions[id],
  })
  return { ...removeNote(d, id), noteHistory }
}

export function restoredTitle(notes: Note[], { id, title }: Note, copy = false) {
  const current = !copy && notes.find((n) => n.id === id)
  const taken = new Set(notes.filter((n) => n !== current).map((n) => normalize(n.title)))
  if (!copy) {
    if (!taken.has(normalize(title))) return title
    if (current) return current.title
  }
  const label = copy ? 'copy' : 'restored'
  let candidate = title + ' (' + label + ')'
  for (let i = 2; taken.has(normalize(candidate)); i++) candidate = title + ' (' + label + ' ' + i + ')'
  return candidate
}

function restoredBody(
  notes: Note[],
  version: NoteVersion,
  title: string,
  links: Set<string>,
  baseline?: Note,
) {
  const { note, wikiTargets } = version
  if (!note.body.includes('[[')) return note.body
  const targets = new Map(wikiTargets)
  const { byId, byName } = indexNotes(notes)
  const live = baseline ?? byId.get(note.id)
  const stillWritten = new Set(
    live ? [...live.body.matchAll(wiki)].map((m) => byName.get(normalize(m[1]))?.id) : [],
  )
  return note.body.replace(wiki, (match, name: string) => {
    const key = normalize(name)
    const id = targets.get(key)
    // A historical draft may predate both the manual unlink and a subsequent
    // rename. An older entry must not silently gain a new incoming link.
    const resolved = id ? byId.get(id) : byName.get(key)
    if (
      resolved &&
      (resolved.role === 'reference' || note.role === 'reference') &&
      !stillWritten.has(resolved.id)
    )
      return literal(name)
    if (!id) return match // Unresolved names still work as ordinary wiki links.
    const target = id === note.id ? title : byId.get(id)?.title
    if (target) {
      if (canUseWikiLink(target, notes) && (id === note.id || byName.get(normalize(target))?.id === id))
        return normalize(target) === key ? match : '[[' + target + ']]'
      // A restored library can contain two titles with the same spelling.
      // Keep this target by identity instead of citing its namesake.
      if (id !== note.id) links.add(id)
    } else if (!byName.has(key)) return match
    // Keep the old reference legible without making a link to another note.
    // Backslash brackets start TeX.
    return literal(match)
  })
}

/** Identical Markdown can point at another note after a title was reused. */
export function changesReferences(notes: Note[], version: NoteVersion) {
  const { note } = version
  const links = new Set(note.links)
  const before = links.size
  return restoredBody(notes, version, note.title, links) !== note.body || links.size !== before
}

// An older edit may be selected instead of the final deletion. Use the
// latest deletion for both the recovery notice and the links to restore.
export function deletionFor(d: Library, version: NoteVersion) {
  return (
    d.noteHistory?.find((v) => v.note.id === version.note.id && v.kind === 'delete') ??
    (version.kind === 'delete' ? version : undefined)
  )
}

export function restoreVersion(d: Library, version: NoteVersion, copy = false) {
  // Deleting or purging an entry can revoke citations in a previously
  // selected version. Respect those changes even when the preview was open.
  version = d.noteHistory?.find((v) => v.id === version.id && v.note.id === version.note.id) ?? version
  const saved = version.note
  const current = copy ? undefined : d.notes.find((n) => n.id === saved.id)
  const deleted = !copy && !current ? deletionFor(d, version) : undefined
  const valid = indexNotes(d.notes).byId
  const now = Date.now()
  const title = restoredTitle(d.notes, saved, copy)
  const baseline = valid.get(saved.id) ?? deletionFor(d, version)?.note
  const links = new Set(
    saved.links.filter((id) => {
      const target = valid.get(id)
      return (
        id !== saved.id &&
        target &&
        ((target.role !== 'reference' && saved.role !== 'reference') || baseline?.links.includes(id))
      )
    }),
  )
  const body = restoredBody(d.notes, version, title, links, baseline)
  let candidate: Note = {
    ...saved,
    id: copy ? uid() : saved.id,
    title,
    body,
    created: copy ? now : (current?.created ?? saved.created),
    updated: now,
    pinned: copy ? false : (current ?? deleted?.note ?? saved).pinned,
    links: [...links],
  }
  // Never reassign someone's original placement during a text restore.
  candidate.cardIds = saved.cardIds?.filter((id) => d.cards.some((c) => c.id === id))
  if (copy) {
    candidate.address = undefined
    candidate.predecessor = undefined
  } else {
    candidate.address = current?.address ?? saved.address
    candidate.predecessor = current ? current.predecessor : saved.predecessor
    if (!validPredecessor(d.notes, candidate.id, candidate.predecessor))
      candidate.predecessor = undefined
    if (!current && candidate.address && d.notes.some((n) => n.address === candidate.address))
      candidate.address = undefined
  }
  if (saved.role === 'reference' && saved.source) {
    if (!current) return { data: d, note: saved }
    candidate.source = current.source
    candidate.flagged = current.flagged
  } else {
    // A version can show historical evidence without reviving a removed
    // citation. Keep only references that still belong to this note.
    const sources = sourcesOf(candidate)
    for (let i = sources.length - 1; i >= 0; i--) {
      const s = sources[i]
      if (
        s.entryId &&
        (!entryForSource(d, s) ||
          (baseline && !sourcesOf(baseline).some((x) => x.entryId === s.entryId)))
      )
        candidate = replaceCitation(candidate, i)
    }
  }
  const data = saveNote(d, current, candidate)
  // Use the filtered note again below, never the unvalidated snapshot.
  const note = data.notes.find((n) => n.id === candidate.id)!
  if (deleted) {
    // Older edits may predate a rename. Retarget wiki links only when the
    // name at deletion hasn't since been claimed by another note.
    if (
      deleted.note.title !== note.title &&
      !d.notes.some((n) => normalize(n.title) === normalize(deleted.note.title))
    )
      data.notes = rename(data.notes, deleted.note, note)
    const incoming = new Set(deleted.incoming)
    const cards = new Set(deleted.cards)
    data.notes = data.notes.map((n) =>
      n.id !== note.id && incoming.has(n.id) && !n.links.includes(note.id)
        ? { ...n, links: [...n.links, note.id] }
        : n,
    )
    if (deleted.incomingDescriptions?.length) {
      const descriptions = new Map(
        deleted.incomingDescriptions.map(({ from, description }) => [from, description]),
      )
      const idx = indexNotes(data.notes)
      data.notes = data.notes.map((n) => {
        const info = descriptions.get(n.id)
        if (!info || info.to !== note.id || !idx.outgoing.get(n.id)?.some((dest) => dest.id === note.id))
          return n
        return { ...n, descriptions: [...(n.descriptions ?? []).filter((x) => x.to !== note.id), info] }
      })
    }
    if (cards.size)
      data.cards = d.cards.map((c) => (!c.noteId && cards.has(c.id) ? { ...c, noteId: note.id } : c))
    if (deleted.position) data.positions = { ...d.positions, [note.id]: deleted.position }
  }
  return { data, note }
}
