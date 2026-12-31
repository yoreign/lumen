import { describe, expect, it } from 'vitest'
import { resolveProvider } from '../src/assistant/provider'

describe('AI connector selection', () => {
  it('waits for local setup and respects a configured Codex server, even when sign-in needs attention', () => {
    for (const browser of [false, true]) {
      expect(resolveProvider(undefined, 'checking', browser)).toBe('checking')
      for (const state of ['ready', 'login', 'missing'] as const)
        expect(resolveProvider(undefined, state, browser)).toBe('codex')
    }
  })

  it('only defaults to an on-device model in browsers exposing the API', () => {
    for (const state of ['disabled', 'offline'] as const) {
      expect(resolveProvider(undefined, state, true)).toBe('browser')
      expect(resolveProvider(undefined, state, false)).toBe('off')
    }
  })

  it('never changes an explicit choice if a connector appears or disappears', () => {
    for (const provider of ['off', 'browser', 'codex'] as const)
      for (const state of ['checking', 'ready', 'login', 'missing', 'disabled', 'offline'] as const)
        for (const browser of [false, true])
          expect(resolveProvider(provider, state, browser)).toBe(provider)
  })
})
