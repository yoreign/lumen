import { afterEach, describe, expect, it, vi } from 'vitest'
import { readPackage } from '../src/recall/anki/readPackage'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function reader() {
  const terminate = vi.fn()
  const postMessage = vi.fn()
  vi.stubGlobal(
    'Worker',
    class {
      postMessage = postMessage
      terminate = terminate
    },
  )
  const controller = new AbortController()
  const file = new File(['synthetic'], 'sample.apkg')
  return { file, controller, postMessage, terminate }
}

describe('package worker lifetime', () => {
  it('never starts work if the selection has already been canceled', async () => {
    const { file, controller, postMessage } = reader()
    controller.abort()
    await expect(readPackage(file, controller.signal)).rejects.toThrow()
    expect(postMessage).not.toHaveBeenCalled()
  })
  it('terminates the isolated worker on cancellation', async () => {
    const { file, controller, terminate, postMessage } = reader()
    const payload = await file.arrayBuffer()
    vi.spyOn(file, 'arrayBuffer').mockResolvedValue(payload)
    const pending = readPackage(file, controller.signal)
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith(payload, [payload]))
    controller.abort()
    await expect(pending).rejects.toThrow('canceled')
    expect(terminate).toHaveBeenCalledTimes(1)
  })
  it('never posts bytes that arrive after cancellation', async () => {
    const { file, controller, terminate, postMessage } = reader()
    let deliver!: (buffer: ArrayBuffer) => void
    const reading = new Promise<ArrayBuffer>((resolve) => {
      deliver = resolve
    })
    vi.spyOn(file, 'arrayBuffer').mockReturnValue(reading)
    const pending = readPackage(file, controller.signal)
    controller.abort()
    await expect(pending).rejects.toThrow('canceled')
    deliver(new ArrayBuffer(3))
    await reading
    expect(postMessage).not.toHaveBeenCalled()
    expect(terminate).toHaveBeenCalledTimes(1)
  })
  it('reports a file read error and releases the worker', async () => {
    const { file, controller, terminate, postMessage } = reader()
    vi.spyOn(file, 'arrayBuffer').mockRejectedValue(Error('file unavailable'))
    await expect(readPackage(file, controller.signal)).rejects.toThrow('Could not open')
    expect(postMessage).not.toHaveBeenCalled()
    expect(terminate).toHaveBeenCalledTimes(1)
  })
  it('terminates a stalled parse before committing any result', async () => {
    vi.useFakeTimers()
    const { file, controller, terminate } = reader()
    const outcome = expect(readPackage(file, controller.signal)).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(20000)
    await outcome
    controller.abort()
    expect(terminate).toHaveBeenCalledTimes(1)
  })
})
