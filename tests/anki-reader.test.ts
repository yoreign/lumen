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
    const pending = readPackage(file, controller.signal)
    expect(postMessage).toHaveBeenCalledWith(file)
    controller.abort()
    await expect(pending).rejects.toThrow('canceled')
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
