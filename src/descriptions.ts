import { indexNotes } from './links'
import { createCard } from './recall/scheduler'
import type { Library, LinkDescription, Note } from './types'
import { saveNote } from './versions'

export function descriptionFor(notes: Note[], here: string, there: string) {
  const { labels } = indexNotes(notes)
  const direct = labels.get(here + '/' + there)
  if (direct) return { info: direct, reverse: false }
  const back = labels.get(there + '/' + here)
  if (back) return { info: back, reverse: true }
}

export function describedText(a: Note, b: Note, info: LinkDescription) {
  return [a.title + ' ' + info.label + ' ' + b.title, info.reason].filter(Boolean).join('\n\n')
}

export const searchDescriptions = (n: Note) =>
  n.descriptions?.map((x) => x.label + ' ' + (x.reason ?? '')).join(' ')

export function existingLinkCard(data: Library, noteId: string, front: string, back: string) {
  const prompt = front.trim()
  const answer = back.trim()
  return data.cards.find(
    (c) => c.noteId === noteId && !c.figure && c.front === prompt && c.back === answer,
  )
}

export function describe(
  d: Library,
  from: string,
  to: string,
  value?: { label: string; reason?: string },
  question?: string,
  create = false,
) {
  const { byId, outgoing, adjacent } = indexNotes(d.notes)
  const a = byId.get(from),
    b = byId.get(to)
  if (!a || !b || a.id === b.id) return d
  // When accepting a suggestion, add the edge and its explanation as one
  // note revision. Never overwrite an existing relationship in either direction.
  if (create ? !value || adjacent.get(from)?.has(to) : !outgoing.get(a.id)?.includes(b)) return d
  const current = a.descriptions ?? []
  const updated = current.filter((x) => x.to !== to)
  const label = value?.label.trim()
  const reason = value?.reason?.trim() || undefined
  if (value && (!label || label.length > 60 || (reason?.length ?? 0) > 4000))
    throw Error('Use a short phrase and an explanation under 4,001 characters.')
  const info = label ? { to, label, reason } : undefined
  const previous = current.find((x) => x.to === to)
  if (info) updated.push(info)
  const same = previous?.label === info?.label && previous?.reason === info?.reason
  const now = Date.now()
  const links = create ? [...a.links, to] : a.links
  const next = same ? d : saveNote(d, a, { ...a, links, updated: now, descriptions: updated })
  if (!info || !question?.trim()) return next
  const back = describedText(a, b, info)
  // Saving the same explanation a second time must not create a fresh
  // copy of a scheduled or suspended card, even if its deck has changed.
  if (existingLinkCard(next, from, question, back)) return next
  const card = createCard({ noteId: from, deck: 'Connections', front: question.trim(), back }, now)
  return { ...next, cards: [...d.cards, card] }
}
