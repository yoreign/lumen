import type { Library, Note } from './types'

type Session = NonNullable<Library['flow']>

export function hasUnfinishedFlow(flow?: Session) {
  if (!flow || flow.step === 4) return false
  return [flow.draft, flow.first, flow.title, flow.laterQuestion, flow.rationale].some((value) =>
    value?.trim(),
  )
}

// A page or section can contain several ideas. Prefer a title the learner
// supplied and never use the quotation or the answer as a hint.
export function suggestedQuestion(
  title: string | undefined,
  source: string,
  prompt: string,
  notes: readonly Pick<Note, 'question'>[],
) {
  const topic = title?.trim()
  if (topic && topic.length <= 4000 && /[?？؟]$/.test(topic)) return topic
  const heading = (topic || source).slice(0, 220).replace(/[\uD800-\uDBFF]$/, '')
  const cue = heading + '\n' + prompt
  const previous = heading + '\n\n' + prompt
  // Leave the question optional instead of silently reusing a generic cue.
  return notes.some((n) => n.question === cue || n.question === previous) ? '' : cue
}
