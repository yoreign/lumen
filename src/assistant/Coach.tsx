import { useMemo, useState, type ReactNode } from 'react'
import { useWorkspace } from '../context'
import { useVisibility } from './visibility'
import { indexIdeas } from '../links'
import type { Board, Note } from '../types'
import { askCodex } from './codex'
import { readReply } from './guidance'
import { clip, limits } from './local'
import { ProviderToggle, Workbench } from './ModelAid'
import { useExcerpt } from './scope'
export { NoteCoach } from './NoteCoach'

type Step = { title: string; body: string }
type Direction = 'forward' | 'backward' | 'both'

// No assistant gets a workspace or a library. Each view builds one explicit
// projection, previews those same fields, then validates its own reply.
function ReadOnlyTask({
  fields,
  input,
  controls,
  adjust,
  share,
  question,
  identity,
  next,
  instructionExample,
}: {
  fields: object
  input: ReactNode
  controls?: ReactNode
  adjust?: ReactNode
  share: string
  question?: boolean
  identity?: string
  next?: ReactNode
  instructionExample: string
}) {
  return (
    <Workbench
      codex
      instructionExample={instructionExample}
      controls={controls}
      adjust={adjust}
      input={input}
      snapshot={JSON.stringify([identity, fields])}
      share={share}
      run={async (signal, _download, _remote, instruction) => {
        const reply = await askCodex('coach', { ...fields, instruction }, signal)
        const { feedback, question: prompt } = readReply(
          reply,
          question ? { question: 240 } : { feedback: 720 },
        )
        return prompt || feedback
      }}
      review={(text) => (
        <>
          <b>{question ? 'A question for you' : 'From Codex'}</b>
          <p dir="auto">{text}</p>
          {next}
        </>
      )}
    />
  )
}

export function PassageCoach({ quote, comment }: { quote: string; comment?: string }) {
  const visible = useVisibility()
  if (!quote.trim() || !visible.text(quote) || !visible.text(comment)) return null
  return (
    <ProviderToggle codexLabel="Explain this passage">
      {() => <Passage quote={quote} comment={comment?.trim()} />}
    </ProviderToggle>
  )
}

function Passage({ quote, comment }: { quote: string; comment?: string }) {
  const [check, choose] = useState(false)
  const compare = check && !!comment
  const scope = useExcerpt(quote, 1500, 'Passage excerpt')
  const text = compare ? clip(comment, 3000) : scope.value
  const fields = compare
    ? { task: 'interpretation', text, reference: scope.value }
    : { task: 'explain', text }
  return (
    <ReadOnlyTask
      key={fields.task}
      fields={fields}
      instructionExample={compare ? 'Check my interpretation' : 'Clarify the central term'}
      identity={compare ? comment : undefined}
      share={compare ? 'your comment and the passage' : 'this passage'}
      question={compare}
      controls={
        comment && (
          <div className="model-segments" role="group" aria-label="Passage help">
            <button type="button" aria-pressed={!compare} onClick={() => choose(false)}>
              Explain
            </button>
            <button type="button" aria-pressed={compare} onClick={() => choose(true)}>
              Check against passage
            </button>
          </div>
        )
      }
      adjust={scope.adjust}
      input={
        <>
          <b>Passage</b>
          <p dir="auto">{scope.value}</p>
          {scope.notice}
          {compare && (
            <>
              <b>My comment</b>
              <p dir="auto">{text}</p>
            </>
          )}
        </>
      }
    />
  )
}

type RecallProps = { attempt: string; reference: string; prompt?: string }
// Parents mount this only once the reference has been deliberately revealed.
export function RecallCoach(props: RecallProps) {
  const visible = useVisibility()
  if (
    !props.attempt.trim() ||
    !props.reference.trim() ||
    !visible.text(props.attempt) ||
    !visible.text(props.reference) ||
    !visible.text(props.prompt)
  )
    return null
  return (
    <ProviderToggle codexLabel="Check recall with Codex">{() => <Recall {...props} />}</ProviderToggle>
  )
}
function Recall({ attempt, reference, prompt }: RecallProps) {
  const scope = useExcerpt(reference, 2000, 'Revealed reference')
  const text = clip(attempt, 3000)
  const title = clip(prompt ?? '', 240) || undefined
  return (
    <ReadOnlyTask
      fields={{ task: 'recall', text, reference: scope.value, title }}
      instructionExample="Find one missing step"
      identity={attempt}
      share="your attempt and the revealed material below"
      adjust={scope.adjust}
      input={
        <>
          {title && (
            <>
              <b>Question</b>
              <p dir="auto">{title}</p>
            </>
          )}
          <b>My attempt</b>
          <p dir="auto">{text}</p>
          <b>Revealed reference</b>
          <p dir="auto">{scope.value}</p>
          {scope.notice}
        </>
      }
    />
  )
}

export function PracticeCoach({ front, back, edit }: { front: string; back: string; edit: () => void }) {
  const visible = useVisibility()
  if (!front.trim() || !back.trim() || !visible.text(front) || !visible.text(back)) return null
  const text = clip(front, 3000)
  const reference = clip(back, 2000)
  return (
    <ProviderToggle codexLabel="Check this flashcard">
      {() => (
        <ReadOnlyTask
          fields={{ task: 'practice', text, reference }}
          instructionExample="Check for hints in the front"
          share="the front and the revealed back"
          next={
            <>
              <span>
                In the editor, try Improve with Codex or use your own wording. Your schedule stays the
                same.
              </span>
              <button type="button" className="btn small-btn" onClick={edit}>
                Edit this flashcard
              </button>
            </>
          }
          input={
            <>
              <b>Front</b>
              <p dir="auto">{text}</p>
              <b>Back</b>
              <p dir="auto">{reference}</p>
            </>
          }
        />
      )}
    </ProviderToggle>
  )
}

export function OutlineCoach({ board, notes }: { board: Board; notes: Note[] }) {
  if (!board.structure?.steps.length || board.hidden) return null
  return (
    <ProviderToggle codexLabel={board.structure.kind === 'hub' ? 'Review Topic hub' : 'Review outline'}>
      {() => <StructureTask board={board} notes={notes} />}
    </ProviderToggle>
  )
}
function StructureTask({ board, notes }: { board: Board; notes: Note[] }) {
  const visible = useVisibility()
  const rows = useMemo(() => {
    const available = indexIdeas(notes).byId
    return board.structure!.steps.map(({ noteId, reason }) => {
      const note = available.get(noteId)
      return note && visible.note(note) && visible.text(reason)
        ? {
            title: clip(note.title, limits.title),
            body: clip([reason?.trim(), note.body.trim()].filter(Boolean).join('\n'), 400),
          }
        : undefined
    })
  }, [board.structure, notes, visible])
  if (rows.some((r) => !r) || !visible.text(board.title) || !visible.text(board.structure?.premise))
    return (
      <p role="status">
        Some main notes are missing or hidden during practice. Review the outline after resolving them.
      </p>
    )
  const text = clip([board.title, board.structure?.premise].filter(Boolean).join('\n'), 500)
  return <Steps rows={rows as Step[]} goal={text} isHub={board.structure!.kind === 'hub'} />
}

export function TrainCoach({ notes }: { notes: Note[]; directions?: Direction[] }) {
  const { data } = useWorkspace()
  const visible = useVisibility()
  if (notes.length < 2 || new Set(notes.map((n) => n.id)).size !== notes.length) return null
  const { byId, outgoing } = indexIdeas(data.notes)
  const directions: Direction[] = []
  const rows: Step[] = []
  for (const [i, item] of notes.entries()) {
    const note = byId.get(item.id)
    if (!note || !visible.note(note)) return null
    rows.push({ title: clip(note.title, limits.title), body: clip(note.body, 400) })
    if (!i) continue
    const previous = notes[i - 1].id
    const forward = outgoing.get(previous)?.some((n) => n.id === item.id)
    const backward = outgoing.get(item.id)?.some((n) => n.id === previous)
    if (!forward && !backward) return null
    directions.push(forward ? (backward ? 'both' : 'forward') : 'backward')
  }
  return (
    <ProviderToggle codexLabel="Explain this train">
      {() => <Steps rows={rows} directions={directions} />}
    </ProviderToggle>
  )
}

// A train is a contiguous slice of a verified path. The model cannot insert,
// redirect or save an edge. A structure note may cover just one step.
function Steps({
  rows,
  directions,
  goal,
  isHub,
}: {
  rows: Step[]
  directions?: Direction[]
  goal?: string
  isHub?: boolean
}) {
  const [start, setStart] = useState(0)
  const [count, setCount] = useState(8)
  const minimum = directions ? 2 : 1
  const at = Math.min(start, rows.length - minimum)
  const end = Math.min(at + count, rows.length)
  const steps = rows.slice(at, end)
  const fields = directions
    ? { task: 'train', steps, directions: directions.slice(at, end - 1) }
    : { task: isHub ? 'hub' : 'outline', text: goal, steps }
  return (
    <ReadOnlyTask
      fields={fields}
      instructionExample={
        directions
          ? 'Trace a change in reasoning'
          : isHub
            ? 'Find a missing perspective'
            : 'Check the sequence'
      }
      share={directions ? 'this saved path' : 'the goal and selected main notes'}
      question={!directions}
      controls={
        rows.length > minimum && (
          <div className="model-fields">
            <label>
              Start at
              <select value={at} onChange={(event) => setStart(Number(event.target.value))}>
                {rows.slice(0, rows.length - minimum + 1).map((row, i) => (
                  <option value={i} key={i}>
                    {i + 1}. {row.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Through
              <select value={end} onChange={(event) => setCount(Number(event.target.value) - at)}>
                {rows.slice(at + minimum - 1, at + 8).map((row, i) => (
                  <option value={i + at + minimum} key={i}>
                    {i + at + minimum}. {row.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )
      }
      input={
        <>
          {goal && (
            <>
              <b>Goal</b>
              <p dir="auto">{goal}</p>
            </>
          )}
          <ol start={at + 1}>
            {steps.map((step, i) => (
              <li key={i}>
                <b dir="auto">{step.title}</b>
                <p dir="auto">{step.body}</p>
                {directions && i < steps.length - 1 && (
                  <small>
                    {
                      {
                        forward: 'Links to the next main note',
                        backward: 'Linked from the next main note',
                        both: 'Linked both ways',
                      }[directions[at + i]]
                    }
                  </small>
                )}
              </li>
            ))}
          </ol>
        </>
      }
    />
  )
}
