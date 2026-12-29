import { z } from '../archive/validation'
import {
  completedChecks,
  delayMs,
  exclusion,
  exclusions,
  exposures,
  grades,
  maxText,
  maxTime,
  opensAt,
  predictions,
  validId,
  type Forecast,
} from './model'

const id = z.string().refine(validId)
const time = z.int().nonnegative().max(maxTime)
const text = z
  .string()
  .min(1)
  .max(maxText)
  .refine((s) => s === s.trim())
const prompt = {
  id,
  noteId: id,
  cue: text,
  reference: text,
  prediction: z.enum(predictions),
  created: time.max(maxTime - 2 * delayMs),
}
const attempt = { ...prompt, opened: time }
const submission = { ...attempt, submitted: time, response: z.union([text, z.literal('')]) }

// Keep each phase closed to later fields. Never silently strip a saved response
// or permit a restored check to replace a locked answer.
const check = z.discriminatedUnion('phase', [
  z.strictObject({ ...prompt, phase: z.literal('waiting') }),
  z.strictObject({ ...attempt, phase: z.literal('answering') }),
  z.strictObject({ ...submission, phase: z.literal('grading') }),
  z.strictObject({
    ...submission,
    phase: z.literal('result'),
    grade: z.enum(grades),
    exposure: z.enum(exposures),
    graded: time,
  }),
])

function validProgress({ active: c, totals }: Forecast) {
  const count = completedChecks(totals)
  // Reserve one exact integer increment for a pending submission.
  if (!Number.isSafeInteger(c && c.phase !== 'result' ? count + 1 : count)) return false
  if (!c || c.phase === 'waiting') return true
  if (c.opened < opensAt(c)) return false
  if (c.phase === 'answering') return true
  if (c.submitted < c.opened) return false
  if (c.phase === 'grading') return true
  if (c.graded < c.submitted || (!c.response && c.grade !== 'missed')) return false
  // A visible result was already counted before export. Dismissing it on a
  // second device must never add that observation again.
  const reason = exclusion(c)
  return (reason ? totals.excluded[reason] : totals.byPrediction[c.prediction][c.grade]) > 0
}

const count = z.int().nonnegative()
export const forecastSchema: z.ZodType<Forecast> = z
  .strictObject({
    active: check.optional(),
    totals: z.strictObject({
      byPrediction: z.record(z.enum(predictions), z.record(z.enum(grades), count)),
      excluded: z.record(z.enum(exclusions), count),
    }),
  })
  .refine(validProgress)
