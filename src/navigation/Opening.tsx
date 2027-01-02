import { useState } from 'react'
import { useWorkspace } from '../context'
import { starts, preference, setOpening } from './start'

export function Opening() {
  const { page, id } = useWorkspace()
  const [value, setValue] = useState(preference)
  const [error, setError] = useState(false)
  return (
    <section className="stack">
      <div className="opening between">
        <label htmlFor="lumen-start">Open Lumen to</label>
        <select
          id="lumen-start"
          value={value}
          aria-describedby="lumen-start-info"
          onChange={(e) => {
            const success = setOpening(e.target.value, page, id)
            setError(!success)
            if (success) setValue(preference())
          }}
        >
          {starts.map(([choice, label]) => (
            <option key={choice} value={choice}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <small className="muted" id="lumen-start-info">
        {value === 'resume'
          ? 'Reopen your last view here, including the current book or note. Reviews return to Flashcards. '
          : value === 'library'
            ? 'Resume the open book or browse all books if the reader is closed. '
            : 'This choice applies to the app’s main address in this browser. '}
        Direct links still open their destination.
      </small>
      {error && (
        <small role="alert" className="danger-text">
          This browser couldn’t save that preference.
        </small>
      )}
    </section>
  )
}
