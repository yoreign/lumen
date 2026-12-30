import { useRef } from 'react'
import { ArrowDown, ArrowRight, BookOpen, EyeOff } from 'lucide-react'
import { methodNames, reading } from './model'
import { maxWriting, methods, type Field, type Trial } from './records'

export type Edit = { t: Trial; change: (next: Trial) => void }
const missed = 'I don’t recall.'
export function Response({
  t,
  change,
  field,
  label,
  skip = false,
  placeholder,
  rows = 3,
}: Edit & { field: Field; label: string; placeholder?: string; rows?: number; skip?: boolean }) {
  const answer = useRef<HTMLTextAreaElement>(null)
  const value = t.text[field] ?? ''
  const write = (value: string) => change({ ...t, text: { ...t.text, [field]: value } })
  return (
    <div className="lab-response">
      <label>
        <span>{label}</span>
        <textarea
          ref={answer}
          rows={rows}
          maxLength={maxWriting}
          data-response={field}
          placeholder={placeholder}
          value={value}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {skip && !value.trim() && (
        <button
          type="button"
          className="inline-action"
          onClick={() => {
            answer.current?.focus()
            write(missed)
          }}
          aria-label={'I don’t recall · ' + label}
        >
          I don’t recall
        </button>
      )}
    </div>
  )
}

export function Passage({ t }: { t: Trial }) {
  const l = reading(t)
  return (
    <section
      aria-label="Original reading"
      className="lab-reading"
      tabIndex={t.stage === 'score' || t.stage === 'result' ? 0 : undefined}
    >
      <div className="eyebrow">
        <BookOpen size={16} /> Original reading
      </div>
      <h2>{l.title}</h2>
      {l.body.split('\n\n').map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </section>
  )
}
export function Ready({ t, change }: Edit) {
  return (
    <div className="lab-intro stack">
      {t.lesson === 'display' && (
        <div className="lab-picker" role="group" aria-label="Choose a study routine">
          {methods.map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={mode === t.mode}
              onClick={() => change({ ...t, mode })}
            >
              {methodNames[mode]}
            </button>
          ))}
        </div>
      )}
      <h2>{methodNames[t.mode]} exercise</h2>
      <ol className="lab-agenda">
        <li>
          <span>4 min</span> Read a passage and connect two ideas.
        </li>
        <li>
          <span>4 min</span>{' '}
          {t.mode === 'desk'
            ? 'Write two questions and try to answer from memory.'
            : t.mode === 'atlas'
              ? 'Hide one idea on your map and reconstruct its link.'
              : t.mode === 'flow'
                ? 'Explain the idea from memory and try a fresh example.'
                : 'Use a claim and a complication to answer a question.'}
        </li>
        <li>
          <span>2 min</span> Check what you wrote against the reading.
        </li>
      </ol>
      <p>
        {t.lesson === 'display'
          ? 'Try the whole sequence now. This sample stays in this tab and never enters your results.'
          : 'Come back 48 hours after finishing for a new problem. Avoid rereading this topic until then. Your ideas and attempts stay inside this comparison unless you choose to save them to your library.'}
      </p>
      <p className="lab-advice">
        Time starts when you open the passage and includes breaks. These timings are suggestions.
      </p>
    </div>
  )
}
export function Read(edit: Edit) {
  const { t, change } = edit
  return (
    <div className="lab-columns">
      <Passage t={t} />
      <section className="lab-writing stack">
        <h2>Two linked ideas</h2>
        <Response {...edit} field="first" label="First idea" placeholder="What happens?" />
        <Response
          {...edit}
          field="second"
          label="Second idea"
          placeholder="What changes, or limits, the outcome?"
        />
        <Response
          {...edit}
          field="bridge"
          label="Why do these ideas connect?"
          placeholder="Describe the relationship…"
          rows={2}
        />
        <label className="lab-tick">
          <input
            type="checkbox"
            checked={!!t.familiar}
            onChange={(e) => change({ ...t, familiar: e.target.checked })}
          />
          I already knew this material
        </label>
      </section>
    </div>
  )
}

function TwoNotes({ t, hide = false }: { t: Trial; hide?: boolean }) {
  const { text } = t
  return (
    <section className={'lab-pair' + (t.mode === 'atlas' ? ' lab-map' : '')} aria-label="Linked ideas">
      <div>
        <strong>First idea</strong>
        <p>{text.first}</p>
      </div>
      <div>
        <ArrowRight size={18} />
        <ArrowDown size={17} />
        <p>{hide ? 'Link hidden' : text.bridge}</p>
      </div>
      <div>
        <strong>Second idea</strong>
        <p>{hide ? 'Idea hidden' : text.second}</p>
      </div>
    </section>
  )
}

export function Prepare(edit: Edit) {
  const { t, change } = edit
  return (
    <div className="stack">
      <TwoNotes t={t} />
      {t.mode === 'desk' && (
        <div className="lab-columns">
          <Response
            {...edit}
            field="prompt"
            label="Question for the first idea"
            placeholder="Write a short question with a checkable answer."
          />
          <Response
            {...edit}
            field="another"
            label="Question for the second idea"
            placeholder="Ask for a reason or prediction."
          />
        </div>
      )}
      {t.mode === 'atlas' && (
        <p>
          Trace the link between your two ideas. Next you’ll see only the first one. Can you reconstruct
          the second and explain the connection?
        </p>
      )}
      {t.mode === 'flow' && (
        <p>
          Review the connection once. In the next step, explain it without the passage and give an
          example that wasn’t in the text.
        </p>
      )}
      {t.mode === 'studio' && (
        <div className="lab-columns">
          <div className="stack">
            <h2>Weigh two perspectives</h2>
            <label className="stack lab-select">
              Which idea supports your main claim?
              <select
                value={t.support ?? 'first'}
                onChange={(e) =>
                  change({ ...t, support: e.target.value === 'second' ? 'second' : 'first' })
                }
              >
                <option value="first">First idea</option>
                <option value="second">Second idea</option>
              </select>
            </label>
            <p className="lab-advice">
              Use the other idea to qualify your answer. Consider a limit or an assumption it brings into
              view.
            </p>
          </div>
          <Response
            {...edit}
            field="prompt"
            label="Open question"
            placeholder="What question could the two ideas help answer?"
          />
        </div>
      )}
    </div>
  )
}

const prompts = {
  desk: ['First answer', 'Second answer'],
  atlas: ['Which idea is missing?', 'Explain the hidden connection'],
  flow: ['Explain the idea to a friend', 'Give a new example'],
  studio: ['Answer your question, including a limitation', ''],
}
export function Practice(edit: Edit) {
  const { t } = edit
  return (
    <div className="stack lab-attempt">
      {t.mode === 'atlas' ? (
        <TwoNotes t={t} hide />
      ) : (
        <div className="eyebrow">
          <EyeOff size={16} /> Ideas hidden
        </div>
      )}
      <div className={t.mode === 'studio' ? 'lab-intro' : 'lab-columns'}>
        {prompts[t.mode].map(
          (label, i) =>
            label && (
              <section key={label} className="lab-prompt stack">
                {(t.mode === 'desk' || t.mode === 'studio') && (
                  <h2>{i === 0 ? t.text.prompt : t.text.another}</h2>
                )}
                <Response
                  {...edit}
                  field={i === 0 ? 'tryFirst' : 'trySecond'}
                  label={label}
                  rows={t.mode === 'studio' ? 7 : 5}
                  skip
                />
              </section>
            ),
        )}
      </div>
    </div>
  )
}
export function Feedback(edit: Edit) {
  const { t } = edit
  const supported = t.support === 'second' ? t.text.second : t.text.first
  const other = t.support === 'second' ? t.text.first : t.text.second
  return (
    <div className="lab-columns">
      <Passage t={t} />
      <section className="lab-writing stack">
        <h2>Compare your attempt</h2>
        {t.mode === 'studio' && (
          <>
            <p>
              <b>Supporting idea</b> · {supported}
            </p>
            <p>
              <b>Other perspective</b> · {other}
            </p>
          </>
        )}
        {prompts[t.mode].map(
          (label, i) =>
            label && (
              <div className="lab-answer" key={label}>
                <strong>{(i === 0 ? t.text.prompt : t.text.another) || label}</strong>
                <p>{i === 0 ? t.text.tryFirst : t.text.trySecond}</p>
                {t.mode === 'desk' && (
                  <p>
                    <b>Your idea</b> · {i === 0 ? t.text.first : t.text.second}
                  </p>
                )}
                {t.mode === 'atlas' && (
                  <p>
                    <b>On the map</b> · {i === 0 ? t.text.second : t.text.bridge}
                  </p>
                )}
              </div>
            ),
        )}
        <Response
          {...edit}
          field="adjust"
          label="Correction or addition (optional)"
          placeholder="What would you change?"
        />
      </section>
    </div>
  )
}
