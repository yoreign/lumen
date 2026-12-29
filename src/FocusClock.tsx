import { createContext, useContext, useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Check, Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react'
import { useWorkspace } from './context'
import {
  clockFace,
  duration,
  pauseTimer,
  ready,
  restoredTimer,
  shortBreak,
  startTimer,
  timeLeft,
  type Countdown,
} from './countdown'
import './timer.css'

const key = 'lumen-timer-v1'
function initial() {
  try {
    return restoredTimer(sessionStorage.getItem(key))
  } catch {
    return ready()
  }
}
type Clock = { timer: Countdown; seconds: number; change: (next: Countdown) => void }
const TimerContext = createContext<Clock>(null!)

export function TimerProvider({ children }: { children: ReactNode }) {
  const { toast } = useWorkspace()
  const [timer, setTimer] = useState(initial)
  const [seconds, setSeconds] = useState(() => Math.ceil(timeLeft(timer, Date.now()) / 1000))
  function change(next: Countdown) {
    setTimer(next)
    setSeconds(Math.ceil(timeLeft(next, Date.now()) / 1000))
    try {
      sessionStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* work in memory if storage is restricted */
    }
  }
  const update = useEffectEvent(() => {
    if (timer.deadline === null) return
    const now = Date.now()
    const left = timeLeft(timer, now)
    if (left) {
      setSeconds(Math.ceil(left / 1000))
      return
    }
    change(pauseTimer(timer, now))
    toast(
      timer.break ? 'Break complete. Ready when you are.' : 'Focus session complete. Time for a break.',
    )
  })
  useEffect(() => {
    if (timer.deadline === null) return
    const tick = () => update()
    tick()
    const interval = setInterval(tick, 500)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [timer.deadline])
  return <TimerContext.Provider value={{ timer, seconds, change }}>{children}</TimerContext.Provider>
}

function status(timer: Countdown, seconds: number) {
  if (!seconds) return 'Complete'
  if (timer.deadline !== null) return timer.break ? 'On break' : 'Focusing'
  return timer.remaining === duration(timer) ? 'Ready' : 'Paused'
}
export function TimerButton({ mobile = false, onOpen }: { mobile?: boolean; onOpen?: () => void }) {
  const { timer, seconds } = useContext(TimerContext)
  const { show } = useWorkspace()
  const state = status(timer, seconds)
  const active = state !== 'Ready'
  const label = seconds ? clockFace(seconds) : 'Done'
  const Icon = !seconds ? Check : timer.break ? Coffee : Timer
  return (
    <button
      type="button"
      className={(mobile ? 'timer-mobile' : 'clock-button') + (active ? ' running' : '')}
      aria-label="Focus timer"
      aria-haspopup="dialog"
      aria-description={state + ' · ' + label}
      title={'Focus timer (G B) · ' + state + ' · ' + label}
      onClick={() => {
        onOpen?.()
        show({ kind: 'timer' })
      }}
    >
      <Icon size={mobile ? 18 : 19} />
      {mobile && <span>Focus timer</span>}
      {active && <span>{label}</span>}
    </button>
  )
}

export function TimerPanel() {
  const { timer, seconds, change } = useContext(TimerContext)
  const { show } = useWorkspace()
  const [custom, setCustom] = useState(String(timer.minutes))
  const minutes = Number(custom)
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= 180
  const running = timer.deadline !== null
  const complete = !seconds
  const changed = !running && minutes !== timer.minutes
  const paused = !running && !complete && timer.remaining !== duration(timer)
  const action = running
    ? 'Pause'
    : changed
      ? 'Start'
      : paused
        ? 'Resume'
        : complete && !timer.break
          ? 'Start again'
          : timer.break && complete
            ? 'Start focus'
            : 'Start'
  const primary = () => {
    const now = Date.now()
    if (running) return change(pauseTimer(timer, now))
    if (!valid) return
    change(startTimer(changed ? ready(minutes) : timer, now))
    show(null)
  }
  const reset = (value: number) => {
    setCustom(String(value))
    change(ready(value))
  }
  const display = changed && valid ? ready(minutes) : timer
  const displaySeconds = display === timer ? seconds : minutes * 60
  const progress = 1 - (displaySeconds * 1000) / duration(display)
  return (
    <form
      className="focus-timer stack"
      onSubmit={(e) => {
        e.preventDefault()
        primary()
      }}
    >
      <h2>Focus timer</h2>
      <div className="timer-face">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="92" />
          <circle
            cx="100"
            cy="100"
            r="92"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - progress}
          />
        </svg>
        <div>
          <span className="eyebrow">
            {display.break && complete ? 'Break complete' : status(display, displaySeconds)}
          </span>
          <span
            className="timer-readout"
            role="timer"
            aria-label={display.break ? 'Break remaining' : 'Time remaining'}
          >
            {clockFace(displaySeconds)}
          </span>
          <small>{display.break ? 'Short break' : display.minutes + ' min focus'}</small>
        </div>
      </div>
      {!running && (
        <div className="timer-duration">
          <div className="timer-choices" role="group" aria-label="Focus duration">
            {[5, 15, 25, 50].map((m) => (
              <button
                aria-pressed={!display.break && minutes === m}
                className="btn small-btn"
                key={m}
                type="button"
                onClick={() => reset(m)}
              >
                {m}m
              </button>
            ))}
          </div>
          <label>
            Minutes
            <input
              type="number"
              min={1}
              max={180}
              step={1}
              required
              value={custom}
              onChange={(e) => setCustom(e.currentTarget.value)}
            />
          </label>
        </div>
      )}
      <p className="muted">
        {changed && valid
          ? 'Start a new ' + minutes + '-minute focus session.'
          : !valid
            ? 'Choose 1 to 180 minutes.'
            : paused
              ? 'Resume your session or choose a new duration.'
              : running
                ? 'Press Esc to keep studying. The timer stays in this tab.'
                : 'This timer stays in this tab, even after a refresh.'}
      </p>
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => reset(timer.minutes)}
          aria-label="Reset timer"
          title={'Reset to ' + timer.minutes + ' minutes'}
        >
          <RotateCcw size={17} />
        </button>
        <button data-initial-focus type="submit" className="btn primary grow" disabled={!valid}>
          {running ? <Pause size={16} /> : <Play size={16} />}
          {action}
        </button>
      </div>
      {complete && !timer.break && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            change(startTimer(ready(timer.minutes, true), Date.now()))
            show(null)
          }}
        >
          <Coffee size={17} />
          Take a {shortBreak}-minute break
        </button>
      )}
    </form>
  )
}
