import { Cloud, RefreshCw } from 'lucide-react'
import { connection, useConnection } from './codex'

export function CodexSetting() {
  const { state, refresh } = useConnection()
  return (
    <section className="stack" aria-label="Codex">
      <h3 className="row">
        <Cloud size={18} aria-hidden /> Codex
      </h3>
      <p role="status">{connection[state]}</p>
      <p className="muted">
        Draft cards, compare notes, rank matches or transcribe a PDF scan. Choosing{' '}
        <strong>Send to Codex</strong> shares the previewed text or image with OpenAI and uses your
        ChatGPT allowance. Local tools still work offline.
      </p>
      <button type="button" className="inline-action" disabled={state === 'checking'} onClick={refresh}>
        <RefreshCw size={15} aria-hidden /> Check connection
      </button>
    </section>
  )
}
