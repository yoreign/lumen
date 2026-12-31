import { describe, expect, test } from 'vitest'
import { interpret } from '../src/settings/updateClient'

const base = { version: '2.9.0', build: 'c'.repeat(18), state: 'ready' }
const offer = { ...base, state: 'available', release: '2.10.0', hash: '0'.repeat(64), size: 12345 }
const here = '2.9.0'
describe('interpreting the local launcher response', () => {
  test('the open tab only accepts complete offers with a newer version', () => {
    expect(interpret(offer, here)).toEqual({
      state: 'available',
      release: offer.release,
      hash: offer.hash,
      size: offer.size,
      recovered: false,
    })
    for (const invalid of [
      { release: here },
      { release: '2.8.9' },
      { release: 'v2.10.0' },
      { release: '3.0.0-beta' },
      { hash: 'short' },
      { size: 0 },
      { size: 32 * 1024 * 1024 + 1 },
      { size: 1.2 },
      { build: 'bad' },
    ]) {
      expect(interpret({ ...offer, ...invalid }, here).state).toBe('unverified')
    }
  })
  test('an earlier launcher never offers to reload an offline tab into a downgrade', () => {
    expect(interpret(base, '2.10.0').state).toBe('older')
    expect(interpret({ ...base, recovered: true }, '2.8.0')).toEqual({
      ...base,
      state: 'installed',
      recovered: true,
    })
    expect(interpret({ ...base, state: 'installed' }, here).state).toBe('unverified')
    expect(interpret({ ...base, state: 'busy' }, '2.8.0').state).toBe('busy')
  })
  test('after a damaged update only a verified replacement at least as new as the tab is offered', () => {
    const disk = { ...offer, recovered: true }
    expect(interpret(offer, '2.10.0').state).toBe('older')
    expect(interpret(disk, '2.10.1').state).toBe('older')
    expect(interpret(disk, '2.9.1').state).toBe('available')
    expect(interpret({ ...disk, hash: 'broken' }, '2.10.0').state).toBe('unverified')
    expect(interpret({ ...disk, state: 'current' }, '2.10.0').state).toBe('older')
    expect(interpret({ ...disk, state: 'storage' }, '2.10.0').state).toBe('storage')
    const repair = interpret(disk, '2.10.0')
    if (repair.state !== 'available') throw Error('Expected an offer to repair')
    const saved = { ...base, state: 'installed', version: repair.release }
    expect(interpret(saved, '2.10.0', repair).state).toBe('current')
    expect(interpret(saved, '2.10.0').state).toBe('unverified')
  })
  test('no response can inject arbitrary text as an update message', () => {
    for (const value of [
      null,
      { ...base, state: '__proto__' },
      { ...base, state: 'fake notice' },
      { ...base, state: 'toString' },
    ])
      expect(interpret(value, here).state).toBe('unverified')
  })
})
