import { useEffect, useState } from 'react'
import { assetUrl } from '../edition'
import type { Suggestion } from '../discovery/rank'
import type { Note } from '../types'
import { compareTo, modelText } from './meaning'
import { readModel } from './vectors'
import type { Message, Response } from './meaning.worker'

let cached: ArrayBuffer | undefined
let loading: Promise<ArrayBuffer> | undefined
function readBytes() {
  if (cached) return cached
  if (!loading)
    loading = fetch(assetUrl('/potion-en-v1.bin'), {
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-cache',
    })
      .then((r) => {
        if (!r.ok) throw Error('Missing offline model')
        return r.arrayBuffer()
      })
      .finally(() => {
        loading = undefined
      })
  return loading
}

// Request only the next block once the previous one has been consumed.
// The worker keeps a short list of results. The library stays on this thread.
function scan(source: Note, rows: Suggestion[], done: (positions?: number[]) => void) {
  let cancelled = false
  let frame = 0
  let worker: Worker | undefined
  let bytes: ArrayBuffer
  function stop() {
    cancelled = true
    if (frame) cancelAnimationFrame(frame)
    worker?.terminate()
  }
  function finish(positions?: number[]) {
    if (cancelled) return
    // A host may return an HTML sign-in page with status 200. Cache only
    // bytes that the worker or the local fallback has actually used.
    if (positions) cached = bytes
    stop()
    done(positions)
  }
  async function start() {
    try {
      bytes = await readBytes()
    } catch {
      return finish()
    }
    if (cancelled) return
    const query = modelText(source)
    function fallback() {
      if (cancelled) return
      worker?.terminate()
      worker = undefined
      // Some local file viewers block workers. Keep the same bounded
      // comparison available there, yielding between short batches.
      let compare: ReturnType<typeof compareTo>
      let cursor = 0
      function advance() {
        if (cancelled) return
        try {
          const end = performance.now() + 6
          compare ??= compareTo(readModel(bytes), query)
          do {
            compare.add(modelText(rows[cursor++].n))
          } while (cursor < rows.length && performance.now() < end)
          if (cursor < rows.length) frame = requestAnimationFrame(advance)
          else finish(compare.positions())
        } catch {
          finish()
        }
      }
      frame = requestAnimationFrame(advance)
    }
    try {
      const runner = new Worker(new URL('./meaning.worker.ts', import.meta.url), { type: 'module' })
      worker = runner
      let cursor = 0
      runner.onerror = (e) => {
        e.preventDefault()
        if (worker === runner) fallback()
      }
      runner.onmessageerror = () => {
        if (worker === runner) fallback()
      }
      runner.onmessage = ({ data }: MessageEvent<Response>) => {
        if (cancelled || worker !== runner) return
        if ('positions' in data) return finish(data.positions)
        const next = Math.min(rows.length, cursor + 128)
        const passages = rows.slice(cursor, next).map((item) => modelText(item.n))
        cursor = next
        try {
          runner.postMessage({ passages, last: cursor === rows.length } satisfies Message)
        } catch {
          fallback()
        }
      }
      runner.postMessage({ bytes, source: query } satisfies Message)
    } catch {
      fallback()
    }
  }
  // Delay startup a beat when navigating quickly through notes.
  const timer = window.setTimeout(start, 60)
  return () => {
    clearTimeout(timer)
    stop()
  }
}
const none: Suggestion[] = []
type Result = { source: Note; rows: Suggestion[]; matches?: Suggestion[] }
export function useMeaning(source: Note, rows: Suggestion[] | undefined, enabled: boolean) {
  const [result, setResult] = useState<Result>()
  useEffect(() => {
    if (!enabled || !rows?.length) return
    setResult(undefined)
    return scan(source, rows, (positions) =>
      setResult({ source, rows, matches: positions?.map((i) => ({ ...rows[i], semantic: true })) }),
    )
  }, [source, rows, enabled])
  if (!enabled || !rows?.length) return { matches: rows, unavailable: false }
  const ready = result?.source === source && result.rows === rows
  return { matches: ready ? (result.matches ?? none) : undefined, unavailable: ready && !result.matches }
}
