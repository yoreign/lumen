import { z } from '../archive/validation'
import {
  dueAt,
  fields,
  marks,
  maxWriting,
  methods,
  parts,
  readings,
  required,
  stages,
  waitHours,
  type Stage,
  type Trial,
} from './records'

const at = z
  .int()
  .nonnegative()
  .max(8_640_000_000_000_000 - waitHours * 3_600_000)
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .refine((v) => !(v in Object.prototype))

const trial = z.object({
  lesson: z.enum(readings),
  mode: z.enum(methods),
  stage: z.enum(stages),
  text: z.partialRecord(z.enum(fields), z.string().max(maxWriting)),
  grades: z.partialRecord(z.enum(parts), z.enum(marks)),
  support: z.enum(['first', 'second']).optional(),
  familiar: z.boolean().optional(),
  exposed: z.boolean().optional(),
  started: at.optional(),
  practiceAt: at.optional(),
  feedbackAt: at.optional(),
  studied: at.optional(),
  tested: at.optional(),
  completed: at.optional(),
  savedId: id.optional(),
})

function validProgress(t: Trial) {
  const step = stages.indexOf(t.stage)
  const reached = (stage: Stage) => step >= stages.indexOf(stage)
  if (
    reached('read') !== (t.started !== undefined) ||
    reached('prepare') !== (t.practiceAt !== undefined) ||
    reached('check') !== (t.feedbackAt !== undefined) ||
    reached('rest') !== (t.studied !== undefined) ||
    reached('recall') !== (t.tested !== undefined) ||
    reached('result') !== (t.completed !== undefined)
  )
    return false

  // A learner may stop in the middle of a response or a self-check. Only
  // steps they have already left must pass the normal completion checks.
  for (const stage of stages.slice(0, step)) {
    if (required({ ...t, stage }).some((key) => !t.text[key]?.trim())) return false
  }
  if (!reached('score') && Object.keys(t.grades).length) return false
  if (t.stage === 'result' && parts.some((key) => !t.grades[key])) return false
  if (t.savedId && (t.stage !== 'result' || t.lesson === 'display')) return false

  const times = [t.started, t.practiceAt, t.feedbackAt, t.studied, t.tested, t.completed].filter(
    (x) => x !== undefined,
  )
  return (
    times.every((time, i) => i === 0 || time >= times[i - 1]) &&
    (t.tested === undefined || t.tested >= dueAt(t))
  )
}

// The immediate walkthrough is a single tab-local trial, never a reading in
// the delayed comparison. Its delay and its eligibility to save work differ.
export const sampleSchema = trial.extend({ lesson: z.literal('display') }).refine(validProgress)

export const comparisonSchema = z
  .object({
    version: z.literal(1),
    id,
    started: at,
    trials: z.array(trial.refine(validProgress)).length(readings.length),
  })
  .refine(({ trials }) => {
    if (new Set(trials.map((t) => t.lesson)).size !== readings.length) return false
    if (new Set(trials.slice(0, methods.length).map((t) => t.mode)).size !== methods.length) return false
    return trials.every(
      (t, i) =>
        t.mode === trials[trials.length - 1 - i]?.mode &&
        (i === 0 || t.stage === 'ready' || trials[i - 1].studied !== undefined),
    )
  })
