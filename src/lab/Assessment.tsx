import { useState } from 'react'
import { ArrowRight, Check, FilePlus2 } from 'lucide-react'
import { useWorkspace } from '../context'
import { afterSave } from '../drafts'
import { Passage, Response, type Edit } from './Exercise'
import { keepWork, partNames, reading, timeLabel, timeUsed } from './model'
import { parts, marks, type Trial } from './records'

export type Position = { index: number; run: string }

export function Recall(edit: Edit) {
  return (
    <section className="stack lab-intro">
      <h2>{reading(edit.t).title}</h2>
      <p>Use only what you remember. You’ll see the reading again after the next problem.</p>
      <Response {...edit} field="fact" label="What key fact do you remember?" skip />
      <Response {...edit} field="explanation" label="How or why does it work?" skip />
      <Response
        {...edit}
        field="connection"
        label="How did two ideas in the reading fit together?"
        skip
      />
    </section>
  )
}

export function Apply(edit: Edit) {
  return (
    <section className="stack lab-intro">
      <h2 className="lab-problem">{reading(edit.t).question}</h2>
      <p>Answer every part and show how you know. A sentence, list of steps or calculation is enough.</p>
      <Response {...edit} field="application" label="Your solution" rows={6} skip />
      <p className="lab-advice">
        Opening the key saves your first attempt. You can add a correction after you see the answer.
      </p>
    </section>
  )
}

export function Score(edit: Edit) {
  const { t, change } = edit
  const done = t.stage === 'result'
  const l = reading(t)
  return (
    <div className="lab-columns">
      <Passage t={t} />
      <section className="lab-writing lab-score stack">
        <h2>{done ? 'Your first attempt' : 'Check your answers'}</h2>
        {!done && (
          <p>
            Any key fact, explanation or connection supported by the text counts. For the new problem,
            check each part and your reasoning. A different valid method counts too.
          </p>
        )}
        {parts.map((part, i) => {
          const applied = part === 'application'
          const mark = t.grades[part]
          return (
            <div className="lab-answer stack" key={part}>
              <div className="between wrap">
                <h3>
                  {i + 1}. {partNames[part]}
                </h3>
                {done && <strong data-mark={mark}>{mark}</strong>}
              </div>
              {applied && <p>{l.question}</p>}
              <p className="lab-yours">{t.text[part]}</p>
              <div>
                <strong>{applied ? 'Reference answer' : 'One valid example'}</strong>
                <p>{applied ? l.answer : l.rubric[part]}</p>
              </div>
              {!done && (
                <div className="lab-picker" role="group" aria-label={partNames[part]} data-part={part}>
                  {marks.map((m) => (
                    <button
                      type="button"
                      key={m}
                      aria-pressed={m === mark}
                      data-mark={m}
                      onClick={() => change({ ...t, grades: { ...t.grades, [part]: m } })}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
        {done ? (
          t.text.revision && (
            <div className="lab-answer">
              <h3>Your correction</h3>
              <p>{t.text.revision}</p>
            </div>
          )
        ) : (
          <>
            <label className="lab-tick">
              <input
                type="checkbox"
                checked={!!t.exposed}
                onChange={(e) => change({ ...t, exposed: e.target.checked })}
              />
              I saw the material again or got help before answering.
            </label>
            <Response
              {...edit}
              field="revision"
              label="Correction or addition (optional)"
              placeholder="What should you remember next time?"
            />
          </>
        )}
      </section>
    </div>
  )
}

function Transfer({ t, position }: { t: Trial; position: Position }) {
  const { openNote, data, store, write, toast } = useWorkspace()
  const [card, setCard] = useState(false)
  if (t.savedId)
    return (
      <div className="lab-transfer between wrap">
        <span className="row">
          <Check size={17} /> Copied to your library
        </span>
        {data.notes.some((n) => n.id === t.savedId) ? (
          <button type="button" className="inline-action" onClick={() => openNote(t.savedId!)}>
            Open main note <ArrowRight size={15} />
          </button>
        ) : (
          <span>The main note with your solution has since been removed.</span>
        )}
      </div>
    )
  function save() {
    write((d) => keepWork(d, position.run, position.index, card))
    afterSave(store, () =>
      toast(card ? 'Two main notes and one flashcard saved' : 'Two linked main notes saved'),
    )
  }
  return (
    <section className="lab-transfer stack">
      <h2>Keep two linked main notes</h2>
      <p>
        One keeps the original reading. The other includes your ideas, the new problem, your first
        attempt and the reference answer.
      </p>
      <div className="between wrap">
        <label className="lab-tick">
          <input type="checkbox" checked={card} onChange={(e) => setCard(e.target.checked)} />
          Add a flashcard to the Applications deck
        </label>
        <button className="btn" type="button" onClick={save}>
          <FilePlus2 size={16} /> Save to library
        </button>
      </div>
    </section>
  )
}

export function Result({ edit, position }: { edit: Edit; position?: Position }) {
  const { t } = edit
  return (
    <>
      {position ? (
        <section className="lab-summary stack">
          <p>
            Studied for {timeUsed(t.studied! - t.started!)} · Checked {timeUsed(t.tested! - t.studied!)}{' '}
            later · Finished {timeLabel(t.completed!)}
          </p>
          <p className="lab-advice">
            {t.familiar ? 'Familiar material' : 'New material'} ·{' '}
            {t.exposed ? 'Extra exposure' : 'No extra exposure reported'} · Times include breaks
          </p>
          <Transfer t={t} position={position} />
        </section>
      ) : (
        <p>Sample complete. These immediate self-checks stay out of your results and review schedule.</p>
      )}
      <Score {...edit} />
      <details className="lab-method">
        <summary>Your original ideas and practice</summary>
        {[
          t.text.first,
          t.text.second,
          t.text.bridge,
          t.text.prompt,
          t.text.tryFirst,
          t.text.another,
          t.text.trySecond,
          t.text.adjust,
        ].map((v, i) => v && <p key={i}>{v}</p>)}
      </details>
    </>
  )
}
