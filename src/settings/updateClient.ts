import { trial } from '../edition'

export const appVersion: string = import.meta.env.LUMEN_VERSION

export const messages = {
  ready: 'Check GitHub for the latest stable Lumen release. Your library stays on this device.',
  current: 'You’re up to date.',
  unpublished: 'No stable release has been published yet. You can keep using this version.',
  incompatible: 'A newer release needs a newer launcher. Your current version is unchanged.',
  unreachable: 'Couldn’t reach GitHub. Check your internet connection or proxy and try again.',
  limited: 'GitHub is limiting requests. Please try again later.',
  unverified: 'The release could not be verified. Lumen kept your current installation.',
  storage: 'Couldn’t save the update. Check free space and write access to the Lumen folder.',
  changed: 'The release or installation changed. Check again before installing.',
  busy: 'Another update request is in progress…',
  disabled: 'In-app updates are available when you start the local edition with its bundled launcher.',
  disconnected: 'Couldn’t reach the local launcher. Start Lumen from the same folder and try again.',
  older:
    'This tab is newer than the local launcher. Start your most recent copy of Lumen at this address.',
} as const
type Info = { version: string; build: string }
export type Offer = { state: 'available'; release: string; hash: string; size: number }
export type Update = { recovered?: boolean } & (
  { state: keyof typeof messages } | Offer | ({ state: 'installed' } & Info)
)
const version = (v: unknown): v is string =>
  typeof v === 'string' && /^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(v)

function compare(left: string, right: string) {
  const b = right.split('.')
  for (const [i, n] of left.split('.').entries()) {
    if (n !== b[i]) return Number(n) - Number(b[i])
  }
  return 0
}

// A launcher may have advanced while this tab stayed open or offline. Never
// reload into an older version, even if it is the one currently on disk.
export function interpret(data: unknown, here = appVersion, requested?: Offer): Update {
  if (!data || typeof data !== 'object') return { state: 'unverified' }
  const r = data as Record<string, unknown>
  const { version: running, build, release, hash, size, state } = r
  const recovered = r.recovered === true
  if (!version(running) || typeof build !== 'string' || !/^[0-9a-f]{18}$/.test(build))
    return { state: 'unverified' }
  if (state === 'busy') return { state }
  const difference = compare(running, here)
  if (difference > 0) return { state: 'installed', version: running, build, recovered }
  // A damaged managed update can leave a newer copy running offline. Allow
  // repairing the launcher's files without ever reloading an earlier app.
  if (
    difference < 0 &&
    (!recovered ||
      state === 'ready' ||
      state === 'installed' ||
      state === 'current' ||
      (state === 'available' && version(release) && compare(release, here) < 0))
  )
    return { state: 'older', recovered }
  if (state === 'installed' && difference === 0 && requested?.release === here)
    return { state: 'current', recovered }
  if (
    state === 'available' &&
    version(release) &&
    compare(release, running) > 0 &&
    typeof hash === 'string' &&
    /^[0-9a-f]{64}$/.test(hash) &&
    typeof size === 'number' &&
    Number.isSafeInteger(size) &&
    size > 0 &&
    size <= 32 * 1024 * 1024
  )
    return { state, release, hash, size, recovered }
  if (typeof state === 'string' && Object.hasOwn(messages, state))
    return { state: state as keyof typeof messages, recovered }
  return { state: 'unverified' }
}

export async function updateRequest(action: 'status' | 'check' | Offer): Promise<Update> {
  if (
    trial ||
    !import.meta.env.PROD ||
    location.protocol !== 'http:' ||
    location.hostname !== '127.0.0.1'
  )
    return { state: 'disabled' }
  const install = typeof action === 'object'
  const headers: Record<string, string> = { 'X-Lumen-Update': '1' }
  if (install) {
    headers['X-Lumen-Version'] = action.release
    headers['X-Lumen-Digest'] = action.hash
  }
  try {
    const response = await fetch(
      '/api/updates' + (install ? '/install' : action === 'check' ? '/check' : ''),
      {
        method: action === 'status' ? 'GET' : 'POST',
        headers,
        mode: 'same-origin',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(install ? 155_000 : action === 'check' ? 25_000 : 8000),
      },
    )
    if ([403, 404, 405].includes(response.status)) return { state: 'disabled' }
    if (!response.ok) return { state: 'disconnected' }
    if (!response.headers.get('content-type')?.startsWith('application/json'))
      return { state: 'disabled' }
    return interpret(await response.json(), appVersion, install ? action : undefined)
  } catch {
    return { state: 'disconnected' }
  }
}
