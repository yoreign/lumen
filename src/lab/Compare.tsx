import { trial } from '../edition'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Download,
  FlaskConical,
  Hourglass,
  BookOpen,
  Trash2,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { afterSave } from '../drafts'
import { download, editable } from '../utils'
import { parts, dueAt, methods, type Comparison, type Trial } from './records'
import {
  canStart,
  dateLabel,
  emptyTrial,
  methodNames,
  newComparison,
  plannedDay,
  prioritized,
  reading,
  timeLabel,
  timeUsed,
  updateTrial,
} from './model'
import { sampleSchema } from './validation'
import { journal } from './journal'
import Session from './Session'
import './lab.css'

function status(t: Trial, index: number, run: Comparison, now: number) {
  if (t.stage === 'ready')
    return !canStart(run, index)
      ? 'Planned'
      : plannedDay(run.started, index) > now
        ? 'Start early'
        : 'Start reading'
  if (t.stage === 'result') return 'View result'
  if (t.stage === 'rest') return now >= dueAt(t) ? 'Take check' : 'Waiting'
  if (t.studied !== undefined) return 'Continue check'
  return 'Resume'
}
function RunList({ run }: { run: Comparison }) {
  const { go, show, write, store, toast } = useWorkspace()
  const now = Date.now()
  const next = prioritized(run, now)
  const finished = run.trials.filter((t) => t.stage === 'result')
  function remove() {
    show({
      kind: 'confirm',
      title: 'Delete this comparison?',
      description:
        'This removes the eight exercises and their recorded answers. Main notes and flashcards you saved to your library will stay. Export a backup first to keep a restorable copy.',
      label: 'Delete comparison',
      action: () => {
        write((d) => (d.comparison?.id === run.id ? { ...d, comparison: undefined } : d))
        afterSave(store, () => toast('Comparison removed'))
      },
    })
  }
  return (
    <>
      <div className="lab-queue">
        {[0, 1].map((week) => (
          <section key={week}>
            <h2>Week {week + 1}</h2>
            {run.trials.map((t, index) => {
              if (Math.floor(index / 4) !== week) return null
              const selected = index === next
              const state = status(t, index, run, now)
              const detail =
                t.stage === 'result'
                  ? reading(t).title
                  : t.studied !== undefined
                    ? 'Check from ' + timeLabel(dueAt(t))
                    : t.started !== undefined
                      ? 'Opened ' + timeLabel(t.started)
                      : 'Suggested ' + dateLabel(plannedDay(run.started, index))
              return (
                <button
                  key={t.lesson}
                  className={'lab-row method-' + t.mode}
                  disabled={state === 'Planned'}
                  aria-current={selected ? 'step' : undefined}
                  onClick={() => go('compare', String(index + 1))}
                >
                  <span aria-hidden="true" className="method-badge">
                    {t.stage === 'result' ? <Check size={17} /> : index + 1}
                  </span>
                  <span className="grow">
                    <strong>{methodNames[t.mode]}</strong>
                    <small>{detail}</small>
                  </span>
                  <span className="row">
                    {state}
                    {state === 'Waiting' ? (
                      <Hourglass size={15} />
                    ) : (
                      state !== 'Planned' && <ArrowRight size={15} />
                    )}
                  </span>
                </button>
              )
            })}
          </section>
        ))}
      </div>
      <p className="lab-advice">
        Aim for one reading on each of four days per week. Take any available checks before another
        reading. You can return on a different day. The 48 hours start when you finish studying the
        passage.
      </p>
      {finished.length > 0 && (
        <>
          <div className="between wrap">
            <h2>Your self-checks</h2>
            <button className="btn" onClick={() => download(journal(run), 'Lumen-study-comparison.md')}>
              <Download size={16} /> Export results
            </button>
          </div>
          <section className="lab-report" aria-label="Completed checks">
            <div aria-hidden="true">
              {['Activity', 'Fact', 'Explanation', 'Link', 'Application', 'Delay'].map((col) => (
                <span key={col}>{col}</span>
              ))}
            </div>
            {methods.map((method) =>
              finished
                .filter((t) => t.mode === method)
                .map((t) => (
                  <button
                    key={t.lesson}
                    onClick={() => go('compare', String(run.trials.indexOf(t) + 1))}
                  >
                    <span>
                      <strong>{methodNames[t.mode]}</strong> · {run.trials.indexOf(t) + 1}
                    </span>
                    {parts.map((key, i) => (
                      <span data-mark={t.grades[key]} key={key}>
                        <small>{['Fact', 'Explanation', 'Link', 'Application'][i]} </small>
                        {t.grades[key]}
                      </span>
                    ))}
                    <span>
                      <small>Delay </small>
                      {timeUsed(t.tested! - t.studied!)}
                      {(t.familiar || t.exposed) && ' *'}
                    </span>
                  </button>
                )),
            )}
          </section>
          <p className="lab-advice">
            Compare one column at a time. Open any row to check the answer and your reasoning. An
            asterisk marks previous familiarity or extra exposure. Delay runs from finishing the reading
            to opening its check. Results include only completed checks.
          </p>
        </>
      )}
      <div className="between wrap">
        <button className="inline-action" onClick={() => go('compare', 'sample')}>
          <FlaskConical size={16} /> Open sample
        </button>
        <button className="inline-action danger-text" onClick={remove}>
          <Trash2 size={15} /> Delete comparison
        </button>
      </div>
    </>
  )
}

function Welcome() {
  const { data, write, go } = useWorkspace()
  const run = data.comparison
  function begin() {
    const c = newComparison()
    write((d) => (d.comparison ? d : { ...d, comparison: c }))
    go('compare', '1')
  }
  return (
    <div className="page comparison stack">
      <button className="inline-action lab-back" onClick={() => go('tour')}>
        <ArrowLeft size={16} /> Study guide
      </button>
      {run ? (
        <>
          <div className="lab-heading">
            <div className="eyebrow">
              <FlaskConical size={16} />
              Personal comparison
            </div>
            <h1>Two weeks of study</h1>
            <p>
              {run.trials.filter((t) => t.studied !== undefined).length} of 8 readings finished ·{' '}
              {run.trials.filter((t) => t.completed !== undefined).length} of 8 checks complete
            </p>
          </div>
          {trial && (
            <p className="lab-advice">
              To return for your checks, export a backup and restore it in the portable edition.
            </p>
          )}
          <RunList run={run} />
        </>
      ) : (
        <>
          <div className="lab-welcome">
            <div className="lab-heading stack">
              <div className="eyebrow">
                <FlaskConical size={16} />
                Personal comparison
              </div>
              <h1>What stays with you?</h1>
              <p>
                Try four short study exercises across eight built-in readings. Two days after each
                reading, see what you can explain and how you handle a new problem.
              </p>
              <div className="row wrap">
                <button className="btn primary" onClick={() => go('compare', 'sample')}>
                  Try a sample <ArrowRight size={16} />
                </button>
                <button className="btn" onClick={begin}>
                  Start comparison
                </button>
              </div>
              <span className="lab-advice">
                The sample opens the check immediately and stays out of your results.
                {trial && ' Use the portable edition to keep your work over two weeks.'}
              </span>
            </div>
            <div className="lab-art" aria-hidden="true">
              {methods.map((mode) => (
                <span className={'method-' + mode} key={mode} />
              ))}
            </div>
          </div>
          <section className="lab-steps" aria-label="Plan">
            <div>
              <BookOpen size={19} />
              <h2>Study for ten minutes</h2>
              <p>
                Read one passage on four days each week. Link two ideas, then practice recall,
                reconstruct a connection, explain an idea or weigh two perspectives.
              </p>
            </div>
            <div>
              <Clock3 size={19} />
              <h2>Come back in 48 hours</h2>
              <p>
                Use four minutes to recall the reading, then apply it to a different situation. The
                answer stays hidden until you try both.
              </p>
            </div>
            <div>
              <Check size={19} />
              <h2>Check your reasoning</h2>
              <p>
                Use the source and answer key to judge your first attempt. Correct it and choose whether
                to keep the material in your library.
              </p>
            </div>
          </section>
        </>
      )}
      <details className="lab-method">
        <summary>How to interpret this comparison</summary>
        <p>
          Each method gets two different readings of similar length. The first week’s order is shuffled.
          The second week reverses it so each method has an earlier and a later turn. Readings are
          independently shuffled.
        </p>
        <p>
          These compact exercises sample activities from the four modes. Differences in difficulty, prior
          knowledge, extra reading and self-scoring can affect the result. Two attempts per method are a
          starting point for personal reflection. They cannot establish which interface causes better
          learning.
        </p>
        <p>
          This comparison uses the device clock. Elapsed time includes breaks. Exercises and answers stay
          in {trial ? 'this temporary library' : 'this browser'} and in backups. Choose{' '}
          <strong>Save to library</strong> to create two linked main notes and an optional flashcard.
        </p>
      </details>
    </div>
  )
}

const sampleKey = 'lumen-comparison-sample-1'
function restoreSample(): Trial {
  try {
    const parsed = sampleSchema.safeParse(JSON.parse(sessionStorage.getItem(sampleKey) ?? 'null'))
    if (parsed.success) return parsed.data
  } catch {
    /* session storage can be disabled */
  }
  return emptyTrial()
}

export default function Compare() {
  const { data, id, write, go, active } = useWorkspace()
  const run = data.comparison
  const index = Number(id) - 1
  const item = run?.trials[index]
  const [demo, setDemo] = useState(restoreSample)
  const saveDemo = (t: Trial) => {
    setDemo(t)
    try {
      if (t.stage === 'ready' && t.mode === 'desk') sessionStorage.removeItem(sampleKey)
      else sessionStorage.setItem(sampleKey, JSON.stringify(t))
    } catch {
      /* keep the walkthrough in memory */
    }
  }
  useStudyKeys(active, (e) => {
    if (e.key !== 'Escape' || e.repeat) return
    if (editable(e.target)) {
      if (e.target instanceof HTMLElement) e.target.blur()
      return
    }
    go(id ? 'compare' : 'tour')
  })
  if (id === 'sample') return <Session t={demo} change={saveDemo} />
  if (!item || !run || (item.stage === 'ready' && !canStart(run, index))) return <Welcome />
  return (
    <Session
      key={run.id + ':' + index}
      t={item}
      position={{ index, run: run.id }}
      change={(after) => write((d) => updateTrial(d, run.id, index, item, after))}
    />
  )
}
