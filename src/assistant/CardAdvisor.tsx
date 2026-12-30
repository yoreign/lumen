import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { ProviderToggle, Workbench } from './ModelAid'
import { clip, limits, suggestCard } from './local'
import { cardInput, draftCard, goals, type Goal, type Side } from './guidance'
import { useExcerpt } from './scope'
import { useVisibility } from './visibility'

type CardProps = {
  text: string
  front: string
  back: string
  onUse: (question: string, answer: string) => void
  warning?: string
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
      action={props.rewrite ? undefined : 'Suggest a flashcard'}
      codexLabel={props.rewrite ? 'Improve with Codex' : 'Draft with Codex'}
    >
      {(codex) => <Draft key={String(codex)} {...props} codex={codex} />}
    </ProviderToggle>
  )
}

function Draft({
  codex,
  text,
  front,
  back,
  onUse,
  warning,
  copiedBack,
  copiedFront,
  rewrite,
}: CardProps & { codex: boolean }) {
  const scope = useExcerpt(text, limits.text, 'Flashcard excerpt')
  const [chosen, choose] = useState<{ front: string; back: string; side: Side }>()
  const [goal, setGoal] = useState<Goal>('')
  // Re-evaluate on every edit. An explicit replacement applies only to the
  // two sides visible when the reader made that choice.
  const current = chosen?.front === front && chosen.back === back ? chosen.side : undefined
  const side =
    current ?? (!front.trim() ? (back.trim() ? 'front' : 'both') : !back.trim() ? 'back' : undefined)
  const fields = codex
    ? cardInput(
        scope.value,
        copiedFront || rewrite ? '' : front,
        copiedBack || rewrite ? '' : back,
        side ?? 'both',
        goal,
      )
    : {
        text: scope.value,
        question: clip(front, limits.question),
        answer: back.trim() === text.trim() ? '' : clip(back, limits.answer),
      }
  const replacement =
    codex && side && ((front.trim() && side !== 'back') || (back.trim() && side !== 'front'))
  return (
    <Workbench
      codex={codex}
      snapshot={JSON.stringify([fields, text, front, back, side, scope.start])}
      controls={
        codex && (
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
        )
      }
      instructionExample={rewrite ? 'Remove a clue from the front' : 'Test why this happens'}
      adjust={scope.adjust}
      disabled={codex && !side}
      input={
        <>
          <b>{rewrite ? 'Current flashcard' : 'Source'}</b>
          <p dir="auto">{fields.text}</p>
          {codex && scope.notice}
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
        </>
      }
      action="Suggest a flashcard"
      share={
        fields.question || fields.answer
          ? 'the excerpt and the side shown below'
          : 'the text shown below'
      }
      run={(signal, download, remote, instruction) =>
        remote && 'side' in fields
          ? draftCard(fields, signal, instruction)
          : suggestCard(fields, signal, download)
      }
      review={({ question, answer }) => (
        <>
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
          <button
            type="button"
            className="btn small-btn"
            aria-describedby={warning}
            disabled={(question ?? front) === front && (answer ?? back) === back}
            onClick={() => onUse(question ?? front, answer ?? back)}
          >
            {replacement
              ? side === 'both'
                ? 'Replace both in editor'
                : 'Replace ' + side + ' in editor'
              : 'Use in editor'}
            <ArrowRight aria-hidden size={14} />
          </button>
        </>
      )}
    />
  )
}
