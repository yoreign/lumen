import { useEffect, useState } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import { canConnect, connection, useConnection } from './codex'
import { availability } from './local'
import { chooseProvider, useProviderSetting } from './provider'
import './provider.css'

const browserStatus = {
  checking: 'Checking this browser…',
  unavailable: 'The English model is unavailable in this browser.',
  downloadable: 'This browser needs a model download first. Lumen asks before starting it.',
  downloading: 'Your browser is downloading the English model.',
  available: 'The English model is ready on this device.',
}

function BrowserStatus() {
  const [state, setState] = useState<keyof typeof browserStatus>('checking')
  useEffect(() => {
    let active = true
    function finish(status: keyof typeof browserStatus) {
      if (!active) return
      active = false
      clearTimeout(timer)
      setState(status)
    }
    const timer = window.setTimeout(() => finish('unavailable'), 7000)
    // Capability check only. Creating a session could start a download.
    void availability().then(finish)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])
  return (
    <>
      <p role="status">{browserStatus[state]}</p>
      <p className="muted">
        Draft or improve flashcards and suggest a link between main notes. Your text stays on this
        device.
      </p>
    </>
  )
}

export function CodexSetting() {
  const { state, refresh } = useConnection()
  const { provider, detected, temporary } = useProviderSetting(state)
  return (
    <section className="stack ai-setting" aria-label="AI assistance">
      <h3 className="row">
        <Sparkles size={18} aria-hidden /> AI assistance
      </h3>
      <label>
        AI connector
        <select
          value={provider}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'browser' || value === 'codex' || value === 'off') chooseProvider(value)
          }}
        >
          {provider === 'checking' && (
            <option value="checking" disabled>
              Checking…
            </option>
          )}
          <option value="codex">Codex (ChatGPT)</option>
          <option value="browser">On-device browser model</option>
          <option value="off">Off</option>
        </select>
      </label>
      {detected && provider !== 'checking' && (
        <div className="row wrap muted">
          Detected automatically
          <button type="button" className="inline-action" onClick={() => chooseProvider(provider)}>
            Keep this choice
          </button>
        </div>
      )}
      {temporary && <p role="status">Storage is unavailable. This choice lasts until you reload.</p>}
      {provider === 'codex' && (
        <>
          {canConnect() ? (
            <div className="row wrap">
              <p role="status">{connection[state]}</p>
              <button
                type="button"
                className="inline-action"
                disabled={state === 'checking'}
                onClick={refresh}
              >
                <RefreshCw size={15} aria-hidden /> Check connection
              </button>
            </div>
          ) : (
            <p role="status">
              Codex requires the local Lumen app at 127.0.0.1 with the connector enabled.
            </p>
          )}
          <p className="muted">
            Each request sends the previewed text or image to OpenAI only when you confirm that action.
            It uses your ChatGPT allowance. You decide what to keep.
          </p>
        </>
      )}
      {provider === 'browser' && <BrowserStatus />}
      {provider === 'off' && (
        <p role="status">AI actions are hidden. Local study tools still work offline.</p>
      )}
    </section>
  )
}
