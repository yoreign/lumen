// This check has no dependency on the scheduler, card records or device clock.
export const delayMs = 24 * 60 * 60 * 1000
export const maxText = 2000
export const maxTime = 8_640_000_000_000_000
export const predictions = ['unlikely', 'unsure', 'likely'] as const
export const grades = ['missed', 'partial', 'complete'] as const
export const exposures = ['none', 'studied', 'help', 'unsure'] as const
export const exclusions = ['late', 'studied', 'help', 'unsure'] as const

export type Prediction = (typeof predictions)[number]
export type Grade = (typeof grades)[number]
export type Exposure = (typeof exposures)[number]
export type Exclusion = (typeof exclusions)[number]

export type CheckInput = {
  id: string
  noteId: string
  cue: string
  reference: string
  prediction: Prediction
}

type Prompt = CheckInput & { created: number }
type Attempt = Prompt & { opened: number }
type Submission = Attempt & { submitted: number; response: string }
export type Waiting = Prompt & { phase: 'waiting' }
export type Answering = Attempt & { phase: 'answering' }
export type Grading = Submission & { phase: 'grading' }
export type Result = Submission & {
  phase: 'result'
  graded: number
  grade: Grade
  exposure: Exposure
}
export type Check = Waiting | Answering | Grading | Result
export type Totals = {
  byPrediction: Record<Prediction, Record<Grade, number>>
  excluded: Record<Exclusion, number>
}
export type Forecast = { active?: Check; totals: Totals }

export function emptyForecast(): Forecast {
  const row = () => ({ missed: 0, partial: 0, complete: 0 })
  return {
    totals: {
      byPrediction: { unlikely: row(), unsure: row(), likely: row() },
      excluded: { late: 0, studied: 0, help: 0, unsure: 0 },
    },
  }
}

export function completedChecks(totals: Totals) {
  const sum = (row: Record<string, number>) => Object.values(row).reduce((a, b) => a + b, 0)
  return predictions.reduce((n, p) => n + sum(totals.byPrediction[p]), sum(totals.excluded))
}

export function validId(id: string) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id) && !(id in Object.prototype)
}

function validTime(now: number) {
  return Number.isInteger(now) && now >= 0 && now <= maxTime
}

function text(value: string) {
  const cleaned = typeof value === 'string' && value.trim()
  return cleaned && cleaned.length <= maxText ? cleaned : undefined
}

export const opensAt = (c: Check) => c.created + delayMs
export const lateAt = (c: Check) => c.created + 2 * delayMs
export const canOpen = (c: Check, now: number) =>
  c.phase === 'waiting' && validTime(now) && now >= opensAt(c)

// Use submission time even if the cue was opened earlier or grading took days.
// Each result belongs to exactly one cell of the comparison or one exclusion.
export function exclusion(c: Result): Exclusion | undefined {
  if (c.submitted >= lateAt(c)) return 'late'
  return c.exposure === 'none' ? undefined : c.exposure
}

/** A rejected transition returns the same object, including stale or repeated actions. */
export function start(f: Forecast | undefined, input: CheckInput, now: number): Forecast | undefined {
  if (f?.active || !validTime(now) || now > maxTime - 2 * delayMs) return f
  const { id, noteId, prediction } = input
  const cue = text(input.cue)
  const reference = text(input.reference)
  if (!validId(id) || !validId(noteId) || !predictions.includes(prediction) || !cue || !reference)
    return f
  const { totals } = f ?? emptyForecast()
  if (!Number.isSafeInteger(completedChecks(totals) + 1)) return f
  return {
    totals,
    active: { phase: 'waiting', id, noteId, cue, reference, prediction, created: now },
  }
}

export function open(f: Forecast, id: string, now: number): Forecast {
  const c = f.active
  if (!c || c.id !== id || !canOpen(c, now)) return f
  return { ...f, active: { ...c, phase: 'answering', opened: now } }
}

/** Only the explicit “I don’t recall” action sends null. Ignore accidental blank submissions. */
export function submit(f: Forecast, id: string, response: string | null, now: number): Forecast {
  const c = f.active
  if (c?.phase !== 'answering' || c.id !== id || !validTime(now) || now < c.opened) return f
  const answer = response === null ? '' : text(response)
  if (answer === undefined) return f
  return { ...f, active: { ...c, phase: 'grading', submitted: now, response: answer } }
}

export function grade(f: Forecast, id: string, mark: Grade, exposure: Exposure, now: number): Forecast {
  const c = f.active
  if (c?.phase !== 'grading' || c.id !== id || !validTime(now) || now < c.submitted) return f
  if (!grades.includes(mark) || !exposures.includes(exposure) || (!c.response && mark !== 'missed'))
    return f
  const active: Result = { ...c, phase: 'result', graded: now, grade: mark, exposure }
  const { excluded, byPrediction } = f.totals
  const reason = exclusion(active)
  const row = byPrediction[c.prediction]
  const totals = reason
    ? { byPrediction, excluded: { ...excluded, [reason]: excluded[reason] + 1 } }
    : {
        excluded,
        byPrediction: { ...byPrediction, [c.prediction]: { ...row, [mark]: row[mark] + 1 } },
      }
  return { active, totals }
}

/** Discard an unfinished check or dismiss feedback. Retain only anonymous counts. */
export function clear(f: Forecast, id: string): Forecast {
  return f.active && f.active.id === id ? { totals: f.totals } : f
}
