import { expect, it } from 'vitest'
import { blank } from '../src/seed'
import { indexNotes } from '../src/links'
import { journal } from '../src/lab/journal'
import { comparisonSchema } from '../src/lab/validation'
import {
  activeStudy,
  advance,
  canStart,
  emptyTrial,
  keepWork,
  methodNames,
  newComparison,
  plannedDay,
  prioritized,
  reading,
  updateTrial,
} from '../src/lab/model'
import {
  dueAt,
  methods,
  pendingChecks,
  readings,
  required,
  type Method,
  type Trial,
} from '../src/lab/records'

const monday = new Date(2026, 2, 2, 10, 10).getTime()
const delay = 48 * 3600000
const answered = (t: Trial) => ({
  ...t,
  text: { ...t.text, ...Object.fromEntries(required(t).map((k) => [k, 'Response for ' + k])) },
})
function study(trial: Trial, now = monday) {
  let t = advance(trial, now)
  for (let i = 0; i < 4; i++) {
    expect(activeStudy(t)).toBe(true)
    t = advance(answered(t), now + 1000 + i)
  }
  expect(t.stage).toBe('rest')
  return t
}
function finish(t: Trial) {
  const now = dueAt(t)
  const recall = advance(t, now)
  const apply = advance(answered(recall), now + 60_000)
  const score = advance(answered(apply), now + 120_000)
  return advance(
    {
      ...score,
      grades: { fact: 'Partial', explanation: 'Missed', connection: 'Yes', application: 'Partial' },
    },
    now + 130_000,
  )
}

it('keeps saved atlas records and uses Connections in the journal', async () => {
  const comparison = newComparison(monday, () => 0)
  const first = finish(study(comparison.trials[0]))
  expect(first.mode).toBe('atlas')
  comparison.trials[0] = first
  const restored = comparisonSchema.parse(JSON.parse(JSON.stringify(comparison)))
  expect(restored.trials[0]).toEqual(first)
  expect(methodNames[restored.trials[0].mode]).toBe('Connections')
  expect(await journal(restored).text()).toContain('## 1. ' + reading(first).title + ' · Connections')
})

it('keeps each assignment unique while balancing methods, even near the shuffle bounds', () => {
  for (const n of [0, 0.12, 0.35, 0.52, 0.999999]) {
    const c = newComparison(monday, () => n)
    expect(new Set(c.trials.map((t) => t.lesson))).toEqual(new Set(readings))
    const order = c.trials.map((t) => t.mode)
    expect(new Set(order.slice(0, 4))).toEqual(new Set(methods))
    expect(order.slice(4)).toEqual(order.slice(0, 4).reverse())
    expect(c.trials.filter((_, i) => canStart(c, i))).toEqual([c.trials[0]])
    expect(c.trials.map((_, i) => new Date(plannedDay(monday, i)).getDay())).toEqual([
      1, 2, 3, 4, 1, 2, 3, 4,
    ])
    expect(new Date(plannedDay(monday, 4)).getHours()).toBe(0)
  }
})

it.each([...methods] as Method[])(
  'requires every written field in %s, locks answers before scoring and has no sample delay',
  (mode) => {
    let t = emptyTrial('display', mode)
    for (let i = 0; i < 9; i++) {
      const filled = answered(t)
      for (const field of required(t)) {
        const missing = { ...filled, text: { ...filled.text, [field]: '   ' } }
        expect(advance(missing, monday)).toBe(missing)
      }
      if (t.stage === 'score') {
        const incomplete: Trial = {
          ...filled,
          grades: { explanation: 'Yes', application: 'Yes', connection: 'Missed' },
        }
        expect(advance(incomplete, monday)).toBe(incomplete)
        filled.grades = { ...incomplete.grades, fact: 'Partial' }
      }
      t = advance(filled, monday)
    }
    expect(t.stage).toBe('result')
    expect(t.studied).toBe(t.tested)
    expect(advance(t, monday)).toBe(t)
  },
)

it('enforces 48 elapsed hours across clock changes, even on the last millisecond, and prioritizes due checks', () => {
  const before = new Date(2026, 2, 7, 10, 10).getTime()
  const c = newComparison(before)
  const t = study(c.trials[0], before)
  c.trials[0] = t
  const time = t.studied! + delay
  expect(advance(t, time - 1)).toBe(t)
  expect(prioritized(c, time - 1)).toBe(1)
  expect(pendingChecks(c, time - 1)).toBe(0)
  expect(prioritized(c, time)).toBe(0)
  expect(pendingChecks(c, time)).toBe(1)
  c.trials[0] = advance(t, time)
  expect(c.trials[0].stage).toBe('recall')
  c.trials[1] = study(c.trials[1], time)
  expect(pendingChecks(c, time + delay + 10_000)).toBe(2)
  expect(prioritized(c, time + delay + 10_000)).toBe(0)
  c.trials[0] = finish(t)
  expect(prioritized(c, time + delay + 10_000)).toBe(1)
  expect(pendingChecks(c, time + delay + 10_000)).toBe(1)
})

it('never replaces a newer trial with older event state or exports unseen answers', async () => {
  const comparison = newComparison(monday)
  const [t, other] = comparison.trials
  const d = { ...blank(), comparison }
  expect(updateTrial(d, comparison.id, 1, other, advance(other))).toBe(d)
  expect(updateTrial(d, 'different', 0, t, advance(t))).toBe(d)
  const waiting = study(t)
  const after = updateTrial(d, comparison.id, 0, t, waiting)
  expect(updateTrial(after, comparison.id, 0, t, advance(t))).toBe(after)
  expect(keepWork(after, comparison.id, 0, true)).toBe(after)
  const plain = await journal(after.comparison!).text()
  expect(plain).not.toContain(reading(t).title)
  expect(plain).not.toContain(reading(t).answer)
  const result = finish(waiting)
  const done = updateTrial(after, comparison.id, 0, waiting, result)
  const text = await journal(done.comparison!).text()
  expect(text).toContain(reading(t).answer)
  expect(text).toContain('Response for application')
  expect(text).not.toContain(reading(other).question)
  expect(done.notes).toHaveLength(0)
  expect(done.cards).toHaveLength(0)
  expect(done.logs).toHaveLength(0)
})

it('copies only completed work once, preserves checked answers, and avoids colliding with an existing title', () => {
  const c = newComparison(monday)
  const trial = finish(study(c.trials[0]))
  const lesson = reading(trial)
  c.trials[0] = trial
  const base = blank()
  base.notes.push({
    id: 'previous',
    title: lesson.title.toUpperCase(),
    links: [],
    created: monday,
    updated: monday,
    tags: [],
    body: 'Unrelated note',
  })
  const d = { ...base, comparison: c }
  const noCard = keepWork(d, c.id, 0, false)
  expect(noCard.cards).toHaveLength(0)
  const saved = keepWork(d, c.id, 0, true)
  expect(saved.notes).toHaveLength(3)
  const [, source, reflection] = saved.notes
  expect(source.title).toEqual(lesson.title + ' (2)')
  expect(saved.cards[0]).toMatchObject({
    noteId: reflection.id,
    deck: 'Applications',
    front: lesson.question,
    back: lesson.answer,
  })
  expect(saved.logs).toHaveLength(0)
  expect(indexNotes(saved.notes).incoming.get(source.id)).toEqual([reflection])
  expect(keepWork(saved, c.id, 0, true)).toBe(saved)
  expect(d.notes).toHaveLength(1)
})
