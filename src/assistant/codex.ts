import { useEffect, useState } from 'react'
import { trial } from '../edition'

export function canConnect() {
  return !trial && location.protocol === 'http:' && location.hostname === '127.0.0.1'
}

const options = {
  headers: { 'X-Lumen-Codex': '1' },
  cache: 'no-store',
  credentials: 'omit',
  mode: 'same-origin',
  redirect: 'error',
} as const
export const connection = {
  ready: 'Connected to Codex using your ChatGPT sign-in.',
  login: 'Sign in with ChatGPT using codex login in a terminal, then check again.',
  missing: 'Install the Codex CLI on this computer, then run codex login.',
  disabled: 'To enable Codex, restart the local server with node serve.mjs --codex.',
  offline: 'The local server is unreachable. Start it and check again.',
  checking: 'Checking the local Codex connection…',
}
type Status = keyof typeof connection
async function check(): Promise<Status> {
  try {
    const res = await fetch('/api/codex', { ...options, signal: AbortSignal.timeout(8000) })
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return 'disabled'
    const { status } = await res.json()
    return status === 'ready' || status === 'login' || status === 'missing' ? status : 'disabled'
  } catch {
    return 'offline'
  }
}

// Only check the local CLI sign-in here. No model calls or excerpts on mount.
let pending: Promise<Status> | undefined
// An editor can contain several independent actions, and a study session can
// reveal a flashcard every few seconds. Share only the local availability
// check, never the prompt, answer or instruction. POST rechecks every login.
let lastCheck: { at: number; state: Status } | undefined
const recent = () => (lastCheck && Date.now() - lastCheck.at < 15_000 ? lastCheck.state : undefined)
export function useConnection() {
  const [state, setState] = useState<Status>(() => recent() ?? 'checking')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!canConnect()) return
    const cached = recent()
    if (!attempt && cached) {
      setState(cached)
      return
    }
    let valid = true
    pending ??= check().finally(() => {
      pending = undefined
    })
    void pending.then((status) => {
      lastCheck = { at: Date.now(), state: status }
      if (valid) setState(status)
    })
    return () => {
      valid = false
    }
  }, [attempt])
  return {
    state,
    refresh: () => {
      lastCheck = undefined
      setState('checking')
      retry((n) => n + 1)
    },
  }
}

export class CodexError extends Error {}
async function send(kind: string, body: string | Blob, signal: AbortSignal) {
  if (!canConnect()) throw new CodexError(connection.disabled)
  try {
    const res = await fetch('/api/codex/' + kind, {
      ...options,
      method: 'POST',
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(115000)]),
      headers: {
        ...options.headers,
        'Content-Type': kind === 'scan' ? 'image/png' : 'application/json',
      },
    })
    if (res.status === 429)
      throw new CodexError('Codex is busy with another request. Try again shortly.')
    if (res.status === 503) {
      lastCheck = undefined
      const status = await res.json().catch(() => undefined)
      throw new CodexError(status?.status === 'missing' ? connection.missing : connection.login)
    }
    if (res.status === 404 || res.status === 405) throw new CodexError(connection.disabled)
    if (!res.ok)
      throw new CodexError(
        'Codex could not finish. Check your connection and ChatGPT usage limits, or use the local option.',
      )
    return await res.json()
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof CodexError) throw error
    throw new CodexError('Couldn’t reach Codex. Check the local server and try again.')
  }
}

export function askCodex(
  kind: 'link' | 'card' | 'rank' | 'place' | 'coach',
  data: object,
  signal: AbortSignal,
) {
  return send(kind, JSON.stringify(data), signal)
}

export async function transcribe(image: Blob, signal: AbortSignal): Promise<string> {
  const { text } = await send('scan', image, signal)
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    [...text].length > 12000 ||
    /[\p{Cs}\p{Bidi_Control}\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u.test(text)
  )
    throw new CodexError('Codex couldn’t read this image. Try a closer crop.')
  return text.trim()
}
