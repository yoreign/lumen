import { validPredecessor } from '../zettel/branches'
import { sourcesOf } from '../zettel/references'
import { indexIdeas, indexNotes, normalize } from '../links'
import { createCard } from '../recall/scheduler'
import { getBoard, putBoard } from '../studio/boards'
import type { Book, Library, Note } from '../types'
import { uid } from '../utils'
import { saveNote } from '../versions'
import { captureTitle } from '../zettel/roles'
import { normalizeTopics } from '../zettel/topics'
import { appendSteps, isMember, mapLimit } from './model'
import type { MapBoard } from './workspace'

export function pairReason(board: MapBoard, n: Note) {
  return board.structure.steps.find((s) => s.noteId === n.id)?.reason
}

// Compare what the learner reviewed. Opening a book changes its reading
// position, but losing the citation target or revising a map reason matters.
export function pairEvidence(board: MapBoard, a: Note, b: Note, books: Book[]) {
  return JSON.stringify(
    [a, b].map((n) => {
      const citations = sourcesOf(n).map((source) => {
        const book = books.find((book) => book.id === source.bookId)
        return [source, book?.title, book?.format]
      })
      return [n.id, n.title, n.body, n.links, n.descriptions, pairReason(board, n), citations]
    }),
  )
}

export const lenses = {
  explain: 'What does the first idea help explain about the second?',
  limit: 'Where does the comparison break down?',
  apply: 'What example would bring both ideas into play?',
}
export type PairThought = {
  boardId: string
  first: string
  second: string
  lens: keyof typeof lenses
  output: 'main' | 'link' | 'card'
  answer: string
  title: string
  label: string
  question: string
  autoQuestion?: boolean
  addToMap: boolean
  makeCard: boolean
  predecessor?: string
}
export function pairPrompt(a: Note, b: Note, lens: PairThought['lens']) {
  // A title in an imported vault can be much longer than a useful prompt.
  // Ask the reader for a shorter cue rather than silently truncating a claim.
  if (a.title.length + b.title.length > 3900) return ''
  switch (lens) {
    case 'limit':
      return 'Where does the analogy between “' + a.title + '” and “' + b.title + '” break down?'
    case 'apply':
      return 'What is one example of “' + a.title + '” and “' + b.title + '” at work together?'
    case 'explain':
      return 'How does “' + a.title + '” help explain “' + b.title + '”?'
  }
}
export function startPair(boardId: string, a: Note, b: Note): PairThought {
  return {
    boardId,
    first: a.id,
    second: b.id,
    lens: 'explain',
    answer: '',
    title: '',
    label: '',
    output: 'main',
    question: pairPrompt(a, b, 'explain'),
    autoQuestion: true,
    addToMap: true,
    makeCard: false,
  }
}
export const pairTags = (a: Note, b: Note) => normalizeTopics([...a.tags, ...b.tags])

// A suspended exercise can outlive a map, a source note or a restored
// library. Keep a portable version of the user's words in the note draft.
export function pairDraft(thought: PairThought, a: Note, b: Note) {
  const custom = thought.question !== pairPrompt(a, b, thought.lens)
  const label = thought.output === 'link' && thought.label.trim()
  return {
    bridge: { ...thought, autoQuestion: !custom },
    draft: {
      title: thought.title || undefined,
      predecessor: thought.predecessor,
      body: label ? 'Relationship · ' + label + '\n\n' + thought.answer : thought.answer,
      question:
        (custom || thought.makeCard || thought.output === 'card') && thought.question.length <= 4000
          ? thought.question
          : undefined,
      links: [a.id, b.id],
      tags: pairTags(a, b),
    },
  }
}

export function revisit(t: PairThought, a: Note, b: Note) {
  return t.autoQuestion ? { ...t, question: pairPrompt(a, b, t.lens) } : t
}

export function checkThought(data: Library, t: PairThought) {
  const b = getBoard(data, t.boardId)
  if (
    !b?.structure ||
    b.hidden ||
    !isMember(b, t.first) ||
    !isMember(b, t.second) ||
    t.first === t.second
  )
    return 'This pair is no longer available on the map.'
  const { byName } = indexNotes(data.notes)
  const { byId } = indexIdeas(data.notes)
  if (!byId.has(t.first) || !byId.has(t.second)) return 'Restore both notes before using this pair.'
  if (!t.answer.trim()) return 'Write the connection in your own words first.'
  if (t.output === 'main') {
    if (!validPredecessor(data.notes, undefined, t.predecessor))
      return 'Choose another main note or start a new train.'
    if (/[\[\]\r\n]/.test(t.title)) return 'Use a title without square brackets or line breaks.'
    if (t.title.trim() && byName.has(normalize(t.title)))
      return 'Another note has this title. Give the new idea its own name.'
    if (t.addToMap && b.structure.steps.length >= mapLimit)
      return 'This map is full. Uncheck Add to map to save the note on its own.'
  }
  if (t.output === 'link') {
    if (!t.label.trim() || t.label.trim().length > 60)
      return 'Name the relationship in 60 characters or fewer.'
    if (t.answer.trim().length > 4000)
      return 'Shorten the explanation to 4,000 characters, or save it as a main note.'
  }
  if (t.output === 'card' || t.makeCard) {
    if (!t.question.trim() || t.question.trim().length > 4000)
      return 'Write a question of up to 4,000 characters.'
    if (data.cards.some((c) => normalize(c.front) === normalize(t.question)))
      return 'A flashcard already asks this question. Change the prompt or save the idea without a flashcard.'
  }
  return ''
}

// Commit the learner's explicit choices together. Describing a new link is
// a single note edit, including when a wiki link already points to the target.
export function keepThought(data: Library, t: PairThought) {
  const invalid = checkThought(data, t)
  if (invalid) throw Error(invalid)
  const board = getBoard(data, t.boardId)!
  const { byId, byName, outgoing } = indexNotes(data.notes)
  const a = byId.get(t.first)!,
    b = byId.get(t.second)!
  const now = Date.now(),
    body = t.answer.trim()
  let next = data,
    owner = a
  if (t.output === 'main') {
    const title = t.title.trim() || captureTitle(body, new Set(byName.keys()), 'Connection')
    owner = {
      id: uid(),
      predecessor: t.predecessor,
      title,
      body,
      tags: pairTags(a, b),
      links: [a.id, b.id],
      question: t.makeCard ? t.question.trim() : undefined,
      created: now,
      updated: now,
    }
    next = saveNote(data, undefined, owner)
    if (t.addToMap) next = putBoard(next, appendSteps(board, [owner.id]))
  } else if (t.output === 'link') {
    const label = t.label.trim()
    const current = a.descriptions?.find((d) => d.to === b.id)
    if (current?.label !== label || current.reason !== body) {
      const descriptions = [
        ...(a.descriptions ?? []).filter((d) => d.to !== b.id),
        { to: b.id, label, reason: body },
      ]
      const links = outgoing.get(a.id)?.includes(b) ? a.links : [...a.links, b.id]
      next = saveNote(data, a, { ...a, links, descriptions, updated: now })
    }
  }
  const card =
    t.output === 'card' || t.makeCard
      ? createCard(
          { noteId: owner.id, front: t.question, back: body, deck: board.title || 'Connections' },
          now,
        )
      : undefined
  if (card) next = { ...next, cards: [...next.cards, card] }
  return { data: next, noteId: owner.id, cardId: card?.id }
}
