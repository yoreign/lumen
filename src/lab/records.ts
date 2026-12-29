/** Data-only description of a personal comparison. Teaching material is lazy-loaded. */
export const methods = ['desk', 'atlas', 'flow', 'studio'] as const
export const readings = [
  'prints',
  'mural',
  'sketches',
  'courtyard',
  'matinee',
  'planetarium',
  'gallery',
  'quartet',
] as const
export const stages = [
  'ready',
  'read',
  'prepare',
  'practice',
  'check',
  'rest',
  'recall',
  'apply',
  'score',
  'result',
] as const
export const parts = ['fact', 'explanation', 'connection', 'application'] as const
export const marks = ['Yes', 'Partial', 'Missed'] as const
export const fields = [
  'first',
  'second',
  'bridge',
  'prompt',
  'another',
  'tryFirst',
  'trySecond',
  'adjust',
  'fact',
  'explanation',
  'connection',
  'application',
  'revision',
] as const
export const waitHours = 48
export const maxWriting = 2400

export type Method = (typeof methods)[number]
export type Part = (typeof parts)[number]
export type Mark = (typeof marks)[number]
export type Field = (typeof fields)[number]
export type Stage = (typeof stages)[number]
export type Reading = (typeof readings)[number]
export type Trial = {
  lesson: Reading | 'display'
  mode: Method
  stage: Stage
  text: Partial<Record<Field, string>>
  grades: Partial<Record<Part, Mark>>
  /** Used only to put a note in the Supports column of the Studio exercise. */
  support?: 'first' | 'second'
  familiar?: boolean
  exposed?: boolean
  started?: number
  practiceAt?: number
  feedbackAt?: number
  studied?: number
  tested?: number
  completed?: number
  savedId?: string
}
export type Comparison = {
  version: 1
  id: string
  started: number
  trials: Trial[]
}

// The live form and a restored session must agree on what counts as a finished step.
export function required(t: Trial): Field[] {
  switch (t.stage) {
    case 'read':
      return ['first', 'second', 'bridge']
    case 'prepare':
      return t.mode === 'desk' ? ['prompt', 'another'] : t.mode === 'studio' ? ['prompt'] : []
    case 'practice':
      return t.mode === 'studio' ? ['tryFirst'] : ['tryFirst', 'trySecond']
    case 'recall':
      return ['fact', 'explanation', 'connection']
    case 'apply':
      return ['application']
    default:
      return []
  }
}

export function dueAt(t: Trial) {
  if (t.studied === undefined) return Infinity
  return t.studied + (t.lesson === 'display' ? 0 : waitHours * 3600000)
}
export function pendingChecks(data: Comparison | undefined, now: number) {
  return data?.trials.filter((t) => t.stage !== 'result' && dueAt(t) <= now).length ?? 0
}
