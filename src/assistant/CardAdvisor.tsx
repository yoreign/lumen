import { useLayoutEffect, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { ProviderToggle, Workbench } from './ModelAid'
import { limits, suggestCard } from './local'
import { cardInput, draftCard, goals, type Goal, type Side } from './guidance'
import { useExcerpt } from './scope'
import { useVisibility } from './visibility'

export type DraftSession = { close: () => void }
type CardProps = {
  onSession: (session?: DraftSession) => void
  text: string
  front: string
  back: string
  onUse: (question: string, answer: string) => void
  warning?: string
  sourcePicker?: ReactNode
  onExpanded?: (open: boolean) => void
  sourceLabel?: string
  // Keep copied source material from an earlier selection out of the next
  // request. The visible flashcard sides still belong to the learner.
  copiedBack?: boolean
  copiedFront?: boolean
  rewrite?: boolean
}

export function CardAdvisor(props: CardProps) {
  const visible = useVisibility()
  if (
    !props.text.trim() ||
    !visible.text(props.text) ||
    !visible.text(props.front) ||
    !visible.text(props.back)
  )
    return null
  return (
    <ProviderToggle
      browser
      onExpanded={props.onExpanded}
      label={props.rewrite ? 'Improve with AI' : 'Draft with AI'}
    >
      {(codex, close) => (
        <Draft
          key={props.sourceLabel}
          {...props}
          codex={codex}
          close={close}
          onUse={(front, back) => {
            close()
            props.onUse(front, back)
          }}
        />
      )}
    </ProviderToggle>
  )
}

function Draft({
  close,
  onSession,
  codex,
  text,
  front,
  back,
  onUse,
  warning,
  copiedBack,
  copiedFront,
  sourcePicker,
  sourceLabel,
  rewrite,
}: CardProps & { codex: boolean; close: () => void }) {
  useLayoutEffect(() => {
    onSession({ close })
    return () => onSession()
  }, [onSession, close])
  const scope = useExcerpt(text, limits.text, 'Flashcard excerpt')
  const [chosen, choose] = useState<{ front: string; back: string; side: Side }>()
  const [goal, setGoal] = useState<Goal>('')
  // Re-evaluate on every edit. An explicit replacement applies only to the
  // two sides visible when the reader made that choice.
  const current = chosen?.front === front && chosen.back === back ? chosen.side : undefined
  const side =
    current ?? (!front.trim() ? (back.trim() ? 'front' : 'both') : !back.trim() ? 'back' : undefined)
  const context = cardInput(
    scope.value,
    copiedFront || rewrite ? '' : front,
    copiedBack || rewrite ? '' : back,
    side ?? 'both',
    goal,
  )
  // A retained side may be copied from another passage, even across a reload.
  // Only send it when the reader explicitly includes it for this exact input.
  const [include, setInclude] = useState(false)
  useLayoutEffect(() => setInclude(false), [front, back, side, text, scope.start, scope.value])
  const fields = include ? context : { ...context, question: undefined, answer: undefined }
  return (
    <Workbench
      draftSummary={
        <>
          <b>
            {sourceLabel ?? 'Current flashcard'} · {goals[goal]}
          </b>
          <p dir="auto">{fields.text}</p>
          {(fields.question || fields.answer) && (
            <>
              <b>{fields.question ? 'Front' : 'Back'}</b>
              <p dir="auto">{fields.question || fields.answer}</p>
            </>
          )}
        </>
      }
      codex={codex}
      snapshot={JSON.stringify([fields, text, front, back, side, scope.start, scope.selecting])}
      controls={
        <>
          <div className="model-fields">
            <label>
              Draft
              <select
                value={side ?? ''}
                onChange={(event) => choose({ front, back, side: event.target.value as Side })}
              >
                {!side && (
                  <option value="" disabled>
                    Choose what to replace
                  </option>
                )}
                <option value="front">{front.trim() ? 'Replace front' : 'Front only'}</option>
                <option value="back">{back.trim() ? 'Replace back' : 'Back only'}</option>
                <option value="both">
                  {front.trim() || back.trim() ? 'Replace both sides' : 'Both sides'}
                </option>
              </select>
            </label>
            <label>
              Recall goal
              <select value={goal} onChange={(event) => setGoal(event.target.value as Goal)}>
                {Object.entries(goals).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!side && (
            <p role="status">
              Both sides have text. Choose which side to draft above. You’ll review it before anything
              changes.
            </p>
          )}
        </>
      }
      instructionExample={rewrite ? 'Remove a clue from the front' : 'Test why this happens'}
      disabled={!side || scope.selecting}
      input={
        <div className="model-input draft-source">
          {sourcePicker || <b>{rewrite ? 'Current flashcard' : (sourceLabel ?? 'Source')}</b>}
          {scope.picker}
          {(context.question || context.answer) && (
            <label className="draft-context">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => setInclude(e.currentTarget.checked)}
              />
              Include my {context.question ? 'front' : 'back'} in this request
            </label>
          )}
          {fields.question && (
            <>
              <b>Keep front</b>
              <p dir="auto">{fields.question}</p>
            </>
          )}
          {fields.answer && (
            <>
              <b>Keep back</b>
              <p dir="auto">{fields.answer}</p>
            </>
          )}
        </div>
      }
      run={async (signal, download, remote, instruction) => {
        if (remote) return draftCard(fields, signal, instruction)
        const result = await suggestCard({ ...fields, instruction }, signal, download)
        return {
          question: side === 'back' ? undefined : result.question,
          answer: side === 'front' ? undefined : result.answer,
        }
      }}
      review={({ question, answer }) => (
        <>
          <strong>Review draft</strong>
          {question && (
            <>
              <b>Suggested front</b>
              <p dir="auto">{question}</p>
            </>
          )}
          {answer && (
            <>
              <b>Suggested back</b>
              <p dir="auto">{answer}</p>
            </>
          )}
          <p className="model-hint">
            {(question ?? front) === front && (answer ?? back) === back
              ? 'The draft matches your flashcard. Try changing the recall goal.'
              : 'Apply the draft to edit it, then choose Save flashcard.'}
          </p>
          <button
            type="button"
            className="btn primary"
            aria-describedby={warning}
            disabled={(question ?? front) === front && (answer ?? back) === back}
            onClick={() => onUse(question ?? front, answer ?? back)}
          >
            {side === 'both' ? 'Apply both sides' : 'Apply to ' + side}
            <ArrowRight aria-hidden size={14} />
          </button>
        </>
      )}
    />
  )
}
