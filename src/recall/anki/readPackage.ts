import { maxPackage, type PackageDeck, type ImportResult } from './common'

export function readPackage(file: File, signal: AbortSignal) {
  return new Promise<PackageDeck>((resolve, reject) => {
    if (signal.aborted) throw signal.reason
    if (file.size > maxPackage)
      throw Error('Choose an Anki deck up to 16 MiB. Try exporting without media.')
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
      name: 'anki-reader',
    })
    const timeout = setTimeout(
      () => finish({ error: 'Import timed out. Try a smaller deck or a plain-text file.' }),
      20_000,
    )
    const abort = () => finish({ error: 'Import canceled.' })
    let settled = false
    function finish(result: ImportResult) {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      worker.terminate()
      if ('error' in result) reject(Error(result.error))
      else resolve(result.deck)
    }
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = (event: MessageEvent<ImportResult>) => finish(event.data)
    worker.onerror = worker.onmessageerror = (event: Event) => {
      event.preventDefault()
      finish({ error: 'Could not start the local Anki reader. Try reloading or importing plain text.' })
    }
    // A file and an embedded worker may have separate opaque origins.
    // Read the bounded bytes here, then transfer ownership without copying.
    async function send() {
      try {
        const bytes = await file.arrayBuffer()
        if (!settled) worker.postMessage(bytes, [bytes])
      } catch {
        finish({ error: 'Could not open the selected Anki package.' })
      }
    }
    void send()
  })
}
