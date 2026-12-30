import { sameSource } from './passages'
import { titleFromText } from './zettel/roles'
import type { Library, Note } from './types'

type Session = NonNullable<Library['flow']>

export const flowSteps = ['Read', 'Recall', 'Check', 'Connect']

export function hasUnfinishedFlow(flow?: Session) {
  if (!flow || flow.step === 4) return false
  return [flow.draft, flow.first, flow.title, flow.laterQuestion, flow.rationale].some((value) =>
    value?.trim(),
  )
}

// Resume from other workspaces without disclosing a cue or an answer.
export function flowProgress(flow?: Session) {
  if (flow && hasUnfinishedFlow(flow))
    return flowSteps[flow.step] + ' · ' + (flow.step + 1) + '/' + flowSteps.length
}

// Recover only the learner's writing. Neither link has been checked against
// a source, and opening a copy must leave the paused session untouched.
export function detachedReflection({ title, laterQuestion, draft, rationale, first }: Session) {
  const parts = [draft, rationale]
  if (first?.trim() && first.trim() !== draft.trim()) parts.push('First attempt\n' + first)
  return { title, question: laterQuestion, body: parts.filter((s) => s?.trim()).join('\n\n') }
}

// A capture can have its first line as the title, sometimes shortened
// or numbered for uniqueness. Do not put that observation on the front.
function repeatsAnswer(heading: string, answers: readonly (string | undefined)[]) {
  const plain = (text: string) =>
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.！!。]+$/, '')
  const label = plain(heading.replace(/ \(\d+\)$/, ''))
  if (!label) return false
  return answers.some((answer) => {
    if (!answer) return false
    const start = answer.trimStart().slice(0, 512)
    const line = plain(titleFromText(start))
    if (line === label || plain(start) === label) return true
    // A short capture can keep several sentences in its generated title.
    // Match the opening claim, preserving shorter topic cues and decimals.
    return line.split(/[.!](?=\s)|。/u, 1)[0] === label
  })
}

// A page or section can contain several ideas. Prefer a title the learner
// supplied. A missing suggestion distinguishes answer leakage (null) from
// a repeated prompt ('') so each case can offer relevant advice.
export function suggestedQuestion(
  title: string | undefined,
  source: string,
  prompt: string,
  notes: readonly Pick<Note, 'question'>[],
  answers: readonly (string | undefined)[] = [],
) {
  const topic = title?.trim()
  if (topic && topic.length <= 4000 && /[?？؟]$/.test(topic)) return topic
  const heading = (topic || source).slice(0, 220).replace(/[\uD800-\uDBFF]$/, '')
  if (heading.includes('=') || repeatsAnswer(heading, answers)) return null
  const cue = heading + '\n' + prompt
  const previous = heading + '\n\n' + prompt
  // Leave the question optional instead of silently reusing a generic cue.
  return notes.some((n) => n.question === cue || n.question === previous) ? '' : cue
}

// A session must follow the edits it already includes, including on a
// device whose clock is behind a restored library.
export function startTime(note: Note | undefined, history: Library['noteHistory']) {
  const edit = note && history?.find((v) => v.note.id === note.id && v.kind === 'edit')
  return Math.max(Date.now(), note?.updated ?? 0, edit?.at ?? 0)
}

// History is newest first. The oldest edit since starting holds the
// reference the learner read. If it has expired, never substitute the
// current question for a prompt we can no longer recover.
export function originalFlowNote(session: Session, history: Library['noteHistory']) {
  if (!session.noteId) return
  const before = history?.findLast(
    (v) => v.kind === 'edit' && v.note.id === session.noteId && v.at > session.started,
  )?.note
  if (before && before.updated <= session.started) return before
}

export function changedSource(
  session: Session | undefined,
  note: Note | undefined,
  history: Library['noteHistory'],
): { earlier?: Note } | undefined {
  if (!session || session.step >= 4 || !note || session.noteId !== note.id) return
  const before = originalFlowNote(session, history)
  if (!before) {
    if (note.updated > session.started) return {}
    return
  }
  if (
    before.question !== note.question ||
    before.title !== note.title ||
    before.body !== note.body ||
    !sameSource(before.source, note.source)
  )
    return { earlier: before }
}
