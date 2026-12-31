import { uid } from '../utils'
import { normalize } from '../links'
import type { Library, Note } from '../types'
import { createCard } from '../recall/scheduler'
import { demo, lessons, type MiniLesson } from './lessons'
import {
  methods,
  readings,
  stages,
  dueAt,
  parts,
  type Trial,
  type Method,
  type Stage,
  type Comparison,
  required,
} from './records'

export const methodNames: Record<Method, string> = {
  desk: 'Desk',
  atlas: 'Connections',
  flow: 'Flow',
  studio: 'Studio',
}
export const partNames = {
  fact: 'Key fact',
  explanation: 'Explanation',
  connection: 'Connection',
  application: 'New problem',
}

export function reading(t: Trial): MiniLesson {
  return t.lesson === demo.id ? demo : lessons.find((l) => l.id === t.lesson)!
}
function shuffle<T>(items: readonly T[], random: () => number) {
  const result = items.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
export function emptyTrial(lesson: Trial['lesson'] = 'display', mode: Method = 'desk'): Trial {
  return { lesson, mode, stage: 'ready', text: {}, grades: {} }
}
export function newComparison(now = Date.now(), random = Math.random): Comparison {
  const week = shuffle(methods, random)
  const order = [...week, ...week.slice().reverse()]
  return {
    version: 1,
    id: uid(),
    started: now,
    trials: shuffle(readings, random).map((lesson, i) => emptyTrial(lesson, order[i])),
  }
}
export function plannedDay(start: number, index: number) {
  const date = new Date(start)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + index + (index >= 4 ? 3 : 0))
  return date.getTime()
}
export function activeStudy(t: Trial) {
  return ['read', 'prepare', 'practice', 'check'].includes(t.stage)
}
export function canStart(c: Comparison, index: number) {
  return (
    c.trials[index]?.stage === 'ready' && c.trials.findIndex((t) => t.studied === undefined) === index
  )
}
export function prioritized(c: Comparison, now: number) {
  for (const condition of [
    (t: Trial) => ['recall', 'apply', 'score'].includes(t.stage),
    (t: Trial) => t.stage === 'rest' && dueAt(t) <= now,
    activeStudy,
    (t: Trial) => t.stage === 'ready',
    (t: Trial) => t.stage === 'rest',
  ]) {
    const i = c.trials.findIndex(condition)
    if (i >= 0) return i
  }
  return -1
}

export { required }

const timeFor: Partial<Record<Stage, keyof Trial>> = {
  ready: 'started',
  read: 'practiceAt',
  practice: 'feedbackAt',
  check: 'studied',
  rest: 'tested',
  score: 'completed',
}

/** The source and the unseen problem become available in separate stages.
 * All checks are self-rated. Responses are frozen once the model answer opens. */
export function advance(t: Trial, now = Date.now()): Trial {
  if (t.stage === 'result' || required(t).some((k) => !t.text[k]?.trim())) return t
  if (t.stage === 'rest' && now < dueAt(t)) return t
  if (t.stage === 'score' && parts.some((k) => !t.grades[k])) return t
  const stamp = timeFor[t.stage]
  const time = Math.max(now, t.tested ?? t.studied ?? t.feedbackAt ?? t.practiceAt ?? t.started ?? 0)
  const stage = stages[stages.indexOf(t.stage) + 1]
  return { ...t, stage, ...(stamp ? { [stamp]: time } : {}) }
}

export function updateTrial(
  d: Library,
  id: string,
  index: number,
  before: Trial,
  after: Trial,
): Library {
  const c = d.comparison
  if (!c || c.id !== id || c.trials[index] !== before || before === after) return d
  if (before.stage === 'ready' && !canStart(c, index)) return d
  return { ...d, comparison: { ...c, trials: c.trials.map((x, i) => (i === index ? after : x)) } }
}
export const timeUsed = (duration: number) => {
  const m = Math.floor(Math.max(0, duration) / 60000)
  if (m < 1) return 'under 1 min'
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'
}
export const dateLabel = (stamp: number) =>
  new Date(stamp).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
export const timeLabel = (stamp: number) =>
  new Date(stamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

// Copy only completed work chosen by the learner. Keep the original reading
// separate from the learner's account, and use the checked answer for a new flashcard.
export function keepWork(
  d: Library,
  run: string,
  index: number,
  includeCard: boolean,
  now = Date.now(),
) {
  const c = d.comparison
  const trial = c?.trials[index]
  if (!c || c.id !== run || trial?.stage !== 'result' || trial.savedId || trial.lesson === 'display')
    return d
  const lesson = reading(trial)
  const titles = new Set(d.notes.map((n) => normalize(n.title)))
  function draft(label: string, body: string): Note {
    let title = label
    for (let i = 2; titles.has(normalize(title)); i++) title = label + ' (' + i + ')'
    titles.add(normalize(title))
    return { id: uid(), tags: ['study comparison'], body, title, created: now, updated: now, links: [] }
  }
  const original = draft(lesson.title, lesson.body + '\n\n*Lumen · Study comparison*')
  const { text } = trial
  const reflection = draft(
    lesson.title + ' · Application',
    [
      text.revision && '## My correction\n\n' + text.revision,
      '## New problem\n\n' + lesson.question,
      '## Reference answer\n\n' + lesson.answer,
      '## First attempt\n\n' + text.application,
      '## My study notes\n\n' +
        [text.first, text.second, text.bridge, text.adjust].filter(Boolean).join('\n\n'),
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
  reflection.links = [original.id]
  reflection.descriptions = [{ to: original.id, label: 'applies' }]
  const next = updateTrial(d, run, index, trial, { ...trial, savedId: reflection.id })
  const card =
    includeCard &&
    createCard(
      { front: lesson.question, back: lesson.answer, noteId: reflection.id, deck: 'Applications' },
      now,
    )
  return {
    ...next,
    notes: [...d.notes, original, reflection],
    cards: card ? [...d.cards, card] : d.cards,
  }
}
