import { askCodex, CodexError } from './codex'
import { checked, clip, limits, plain } from './local'

export type Side = 'front' | 'back' | 'both'

// Textareas expose LF offsets even when imported text still contains CRLF.
// Keep a selection anchored to the author's unchanged string.
export function editorOffset(text: string, offset: number) {
  let at = offset
  for (let i = text.indexOf('\r\n'); i >= 0 && i < at; i = text.indexOf('\r\n', i + 2)) at++
  return Math.min(at, text.length)
}

export const goals = {
  '': 'One specific idea',
  fact: 'Recall a fact',
  definition: 'Define a term',
  why: 'Explain why',
  apply: 'Apply the idea',
  compare: 'Compare two things',
}
export type Goal = keyof typeof goals
export type CardInput = {
  text: string
  question?: string
  answer?: string
  side: Side
  goal?: Goal
}

// Attach only the side the learner decided to keep. Neither another citation
// nor a previous draft should enter a request to replace a side.
export function cardInput(text: string, front: string, back: string, side: Side, goal: Goal): CardInput {
  const source = clip(text, limits.text)
  const question = side === 'back' && front.trim() !== text.trim() && clip(front, limits.question)
  const answer = side === 'front' && back.trim() !== text.trim() && clip(back, limits.answer)
  return {
    text: source,
    side,
    goal: goal || undefined,
    question: question || undefined,
    answer: answer || undefined,
  }
}

export async function draftCard(input: CardInput, signal: AbortSignal, instruction?: string) {
  const fields =
    input.side === 'both' ? ['question', 'answer'] : input.side === 'front' ? ['question'] : ['answer']
  const reply = checked(await askCodex('card', { ...input, instruction }, signal), fields)
  signal.throwIfAborted()
  if (fields.every((key) => reply[key] === ''))
    throw new CodexError(
      'This excerpt doesn’t support that flashcard. Choose a different passage or change the recall goal.',
    )
  const question = input.side === 'back' ? undefined : plain(reply.question, limits.question)
  const answer = input.side === 'front' ? undefined : plain(reply.answer, limits.answer)
  if (question && answer && question.toLowerCase() === answer.toLowerCase()) throw Error()
  return { question, answer }
}

export function readReply(response: unknown, fields: Record<string, number>) {
  const parsed = checked(response, Object.keys(fields))
  return Object.fromEntries(
    Object.entries(fields).map(([key, limit]) => [key, plain(parsed[key], limit)]),
  )
}

function insideLink(text: string) {
  return text.lastIndexOf('[') > text.lastIndexOf(']') || text.lastIndexOf('](') > text.lastIndexOf(')')
}

// Apply only an exact, unambiguous replacement inside the reviewed excerpt.
// Preserve wiki links, citation markers and surrounding text byte for byte.
export function wording(reply: unknown, excerpt: string, prefix = '') {
  const result = checked(reply, ['before', 'after', 'reason'])
  const reason = plain(result.reason, 240)
  if (result.before === '' && result.after === '') return { reason }
  const before = plain(result.before, 340)
  const after = plain(result.after, 340)
  const at = excerpt.indexOf(before)
  if (
    at < 0 ||
    at !== excerpt.lastIndexOf(before) ||
    before === after ||
    /[\[\]]/.test(before + after) ||
    insideLink(prefix + excerpt.slice(0, at))
  )
    throw new CodexError(
      'That edit doesn’t match one clear phrase. Select a shorter excerpt or edit by hand.',
    )
  return { before, after, at, reason }
}

export type Split = {
  first: { title: string; body: string }
  second: { title: string; body: string }
}
export function titleText(value: string) {
  const title = plain(value, limits.title)
  if (/[\[\]]/.test(title)) throw Error()
  return title
}

// Codex can choose a boundary, never supply or reorder either body. Avoid
// cutting through a reference, inline math or a fenced code block.
export function splitParts(text: string) {
  if (!text.trim() || text.length > 6000 || [...text].length > 3000 || /```|~~~|\$\$/.test(text))
    return []
  const breaks = /(?:[.!?。？！][”’"')]*[ \t]*(?:\[\^\d+\])*\s+|\r?\n\s*)(?=[^\s\]])/gu
  const parts: string[] = []
  let start = 0
  for (const match of text.matchAll(breaks)) {
    const end = match.index! + match[0].length
    const part = text.slice(start, end)
    if (!part.trim() || insideLink(part) || part.lastIndexOf('\\(') > part.lastIndexOf('\\)')) continue
    if ((part.match(/`/g)?.length ?? 0) % 2 || (part.match(/\$/g)?.length ?? 0) % 2) continue
    parts.push(part)
    start = end
    if (parts.length >= 24) return []
  }
  if (text.slice(start).trim()) parts.push(text.slice(start))
  return parts.length >= 2 ? parts : []
}

export function splitReply(reply: unknown, parts: string[]) {
  const value = checked(reply, ['slot', 'left', 'right', 'reason'])
  const reason = plain(value.reason, 240)
  if (value.slot === 'none' && !value.left && !value.right) return { reason }
  const at = parts.findIndex((_, i) => value.slot === 's' + (i + 1))
  if (at <= 0) throw Error()
  const left = titleText(value.left)
  const right = titleText(value.right)
  if (left.toLowerCase() === right.toLowerCase()) throw Error()
  return {
    reason,
    split: {
      first: { title: left, body: parts.slice(0, at).join('').trim() },
      second: { title: right, body: parts.slice(at).join('').trim() },
    },
  }
}
