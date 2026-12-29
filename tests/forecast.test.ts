import { describe, expect, it } from 'vitest'
import {
  canOpen,
  clear,
  completedChecks,
  delayMs,
  emptyForecast,
  exclusion,
  exposures,
  grade,
  grades,
  lateAt,
  maxText,
  maxTime,
  open,
  opensAt,
  predictions,
  start,
  submit,
  type CheckInput,
  type Forecast,
} from '../src/forecast/model'
import { forecastSchema } from '../src/forecast/validation'

const input: CheckInput = {
  id: 'try-1',
  noteId: 'note_2',
  cue: 'What supplies a cue for each next note?',
  reference: 'The visible score provides cues while playing.',
  prediction: 'likely',
}
const { id } = input
const created = Date.parse('2026-03-07T11:00:00-05:00')
const due = created + delayMs
const late = due + delayMs
const waiting = start(undefined, input, created)!
const answering = open(waiting, id, due)
const grading = submit(answering, id, 'The score.', due + 30)
const result = grade(grading, id, 'partial', 'none', late + 1)

function restore(f: Forecast) {
  return forecastSchema.parse(JSON.parse(JSON.stringify(f)))
}

describe('one-day recall check', () => {
  it('uses elapsed time across daylight saving changes and opens only once', () => {
    const c = waiting.active!
    expect(opensAt(c)).toBe(Date.parse('2026-03-08T12:00:00-04:00'))
    expect(lateAt(c)).toBe(Date.parse('2026-03-09T12:00:00-04:00'))
    expect(canOpen(c, due - 1)).toBe(false)
    expect(open(waiting, id, due - 1)).toBe(waiting)
    expect(canOpen(c, due)).toBe(true)
    expect(answering.active).toEqual({ ...c, phase: 'answering', opened: due })
    expect(canOpen(answering.active!, late)).toBe(false)
    expect(open(answering, id, late)).toBe(answering)
    expect(open(waiting, id, late + delayMs).active?.phase).toBe('answering')
  })

  it('takes the delay at first submission, independent of opening and self-grading times', () => {
    for (const at of [due, late - 1, late, late + 1]) {
      const locked = submit(answering, id, 'Answer', at)
      const done = grade(locked, id, 'complete', 'none', late + delayMs)
      if (done.active?.phase !== 'result') throw Error('Expected feedback')
      expect(done.active.submitted).toBe(at)
      expect(exclusion(done.active)).toBe(at < late ? undefined : 'late')
      expect(done.totals.byPrediction.likely.complete).toBe(at < late ? 1 : 0)
      expect(done.totals.excluded.late).toBe(at < late ? 0 : 1)
    }
  })

  it('ignores stale, duplicate and out-of-order actions without overwriting an existing check', () => {
    expect(start(waiting, { ...input, id: 'different' }, due)).toBe(waiting)
    expect(open(waiting, 'stale', due)).toBe(waiting)
    expect(submit(waiting, id, 'too early', due)).toBe(waiting)
    expect(submit(answering, 'stale', 'old', due)).toBe(answering)
    expect(submit(grading, id, 'replacement', late)).toBe(grading)
    expect(grade(answering, id, 'complete', 'none', due)).toBe(answering)
    expect(grade(grading, 'stale', 'partial', 'help', late)).toBe(grading)
    expect(grade(result, id, 'missed', 'studied', late + 5)).toBe(result)
    expect(start(result, input, late + 5)).toBe(result)
    expect(clear(result, 'stale')).toBe(result)
    expect(grading.totals).toEqual(emptyForecast().totals)
    expect(result.totals.byPrediction.likely.partial).toBe(1)
    expect(completedChecks(result.totals)).toBe(1)
  })

  it('preserves state on clock rollback, impossible dates and invalid judgments', () => {
    for (const at of [-1, 0.5, NaN, Infinity, maxTime + 1]) {
      expect(start(undefined, input, at)).toBeUndefined()
      expect(open(waiting, id, at)).toBe(waiting)
      expect(submit(answering, id, 'A', at)).toBe(answering)
      expect(grade(grading, id, 'missed', 'none', at)).toBe(grading)
    }
    expect(submit(answering, id, 'A', due - 1)).toBe(answering)
    expect(grade(grading, id, 'complete', 'none', due + 29)).toBe(grading)
    expect(grade(grading, id, 'unknown' as never, 'none', late)).toBe(grading)
    expect(grade(grading, id, 'missed', 'unknown' as never, late)).toBe(grading)
    expect(start(undefined, input, maxTime - 2 * delayMs + 1)).toBeUndefined()
    const last = start(undefined, input, maxTime - 2 * delayMs)!
    expect(lateAt(last.active!)).toBe(maxTime)
    expect(restore(open(last, id, maxTime)).active?.phase).toBe('answering')
  })

  it('freezes only the requested fields, trims input and rejects blank or oversized text', () => {
    const limit = 'x'.repeat(maxText)
    const draft = { ...input, cue: '  ' + limit, reference: ' \nReference  ', unrelated: 'secret' }
    const saved = start(undefined, draft, 0)!
    draft.cue = 'changed afterward'
    expect(restore(saved).active).toEqual({
      ...input,
      cue: limit,
      reference: 'Reference',
      phase: 'waiting',
      created: 0,
    })
    const given = submit(answering, id, ' ' + limit + '\n', due)
    expect(restore(given).active).toMatchObject({ phase: 'grading', response: limit })
    for (const value of ['', ' \t\n', limit + 'x']) {
      expect(start(undefined, { ...input, cue: value }, created)).toBeUndefined()
      expect(start(undefined, { ...input, reference: value }, created)).toBeUndefined()
      expect(submit(answering, id, value, due)).toBe(answering)
    }
    for (const value of ['', 'a'.repeat(101), 'a/b', 'constructor', '__proto__']) {
      expect(start(undefined, { ...input, id: value }, created)).toBeUndefined()
      expect(start(undefined, { ...input, noteId: value }, created)).toBeUndefined()
    }
    expect(start(undefined, { ...input, prediction: 'unknown' as never }, created)).toBeUndefined()
  })

  it('distinguishes an explicit forgotten answer from cancelling, including after reload', () => {
    const forgot = restore(submit(answering, id, null, due))
    expect(forgot.active).toMatchObject({ phase: 'grading', response: '' })
    expect(grade(forgot, id, 'complete', 'none', due)).toBe(forgot)
    expect(grade(forgot, id, 'partial', 'help', due)).toBe(forgot)
    const missed = restore(grade(forgot, id, 'missed', 'none', due))
    expect(missed.totals.byPrediction.likely.missed).toBe(1)
    for (const f of [waiting, answering, grading, forgot]) expect(clear(f, id)).toEqual(emptyForecast())
    const done = clear(missed, id)
    expect(done).toEqual({ totals: missed.totals })
    expect(clear(done, id)).toBe(done)
    const next = start(done, { ...input, id: 'next' }, late)!
    expect(clear(next, 'next')).toEqual(done)
  })

  it('counts each graded check once, with late taking priority over any exposure', () => {
    let f = emptyForecast()
    for (const prediction of predictions) {
      for (const mark of grades) {
        for (const exposure of exposures) {
          for (const day of [1, 2]) {
            const key = 'check-' + completedChecks(f.totals)
            const t = completedChecks(f.totals) * 2 * delayMs
            const at = t + day * delayMs
            const ready = start(f, { ...input, id: key, prediction }, t)!
            const locked = submit(open(ready, key, at), key, 'Attempt', at)
            const done = restore(grade(locked, key, mark, exposure, at))
            expect(completedChecks(done.totals)).toBe(completedChecks(f.totals) + 1)
            f = clear(done, key)
          }
        }
      }
    }
    expect(completedChecks(f.totals)).toBe(72)
    for (const p of predictions)
      expect(f.totals.byPrediction[p]).toEqual({ missed: 1, partial: 1, complete: 1 })
    expect(f.totals.excluded).toEqual({ late: 36, studied: 9, help: 9, unsure: 9 })
  })
})

describe('forecast backup validation', () => {
  it('round-trips every phase without re-counting feedback', () => {
    for (const f of [emptyForecast(), waiting, answering, grading, result, clear(result, id)])
      expect(restore(f)).toEqual(f)
    const loaded = restore(result)
    expect(grade(loaded, id, 'partial', 'none', late + 2)).toBe(loaded)
    expect(completedChecks(clear(loaded, id).totals)).toBe(1)
  })

  it('keeps counts alone after dismissal and reserves room for one precise increment on restore', () => {
    const history = clear(restore(result), id)
    const expected = emptyForecast()
    expected.totals.byPrediction.likely.partial = 1
    expect(history).toStrictEqual(expected)
    const full = emptyForecast()
    full.totals.excluded.unsure = Number.MAX_SAFE_INTEGER
    expect(restore(full)).toEqual(full)
    expect(start(full, input, created)).toBe(full)
    expect(forecastSchema.safeParse({ ...full, active: waiting.active }).success).toBe(false)
  })

  it('rejects inconsistent stages, chronology, missing fields and invalid text', () => {
    const w = waiting.active!
    const a = answering.active!
    const g = grading.active!
    const r = result.active!
    for (const active of [
      { ...w, created: NaN },
      { ...w, created: maxTime - 2 * delayMs + 1 },
      { ...w, id: 'toString' },
      { ...w, noteId: ' ' },
      { ...w, prediction: 'good' },
      { ...w, cue: ' untrimmed' },
      { ...w, reference: '' },
      { ...w, response: 'premature' },
      { ...a, opened: due - 1 },
      { ...a, opened: Infinity },
      { ...a, opened: undefined },
      { ...a, grade: 'complete' },
      { ...g, submitted: due - 1 },
      { ...g, response: undefined },
      { ...g, response: '  ' },
      { ...g, response: 'x'.repeat(maxText + 1) },
      { ...r, response: '' },
      { ...r, graded: due + 29 },
      { ...r, graded: maxTime + 1 },
      { ...r, exposure: undefined },
      { ...r, grade: 'good' },
      { ...r, draft: 'Private' },
    ])
      expect(forecastSchema.safeParse({ ...result, active }).success).toBe(false)
  })

  it('requires exact numeric cells, safe totals and a cell for the active result', () => {
    const { byPrediction, excluded } = result.totals
    const row = byPrediction.likely
    for (const totals of [
      emptyForecast().totals,
      { byPrediction, excluded: { ...excluded, help: undefined } },
      { byPrediction, excluded: { ...excluded, other: 1 } },
      { byPrediction, excluded: { ...excluded, late: Number.MAX_SAFE_INTEGER } },
      { byPrediction, excluded, cue: 'Private' },
      { byPrediction: { ...byPrediction, custom: row }, excluded },
      { byPrediction: { ...byPrediction, unlikely: undefined }, excluded },
      { byPrediction: { ...byPrediction, unsure: { ...row, extra: 1 } }, excluded },
      ...[-1, 0.5, NaN, Infinity, '1', undefined].map((missed) => ({
        byPrediction: { ...byPrediction, likely: { ...row, missed } },
        excluded,
      })),
    ])
      expect(forecastSchema.safeParse({ ...result, totals }).success).toBe(false)
    for (const change of [{ grade: 'complete' }, { exposure: 'help' }, { submitted: late }]) {
      const active = { ...result.active, ...change }
      expect(forecastSchema.safeParse({ ...result, active }).success).toBe(false)
    }
  })
})
