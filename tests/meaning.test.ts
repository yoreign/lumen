import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { readModel, cosine } from '../src/assistant/vectors'
import { compareTo, modelText, resultLimit } from '../src/assistant/meaning'
import { pairs, orphans } from './meaning-pairs'
import { suggestions } from '../src/links'
import type { Note } from '../src/types'

const file = new Uint8Array(readFileSync('public/potion-en-v1.bin')).buffer
const model = readModel(file)

it('loads only a complete vocabulary and finite nonzero token scales', () => {
  expect(createHash('sha256').update(new Uint8Array(file)).digest('hex')).toBe(
    'bf4b57b9d7f5843934ea263b41e26773820e63933d9865fae57ec0ba52a6a7bd',
  )
  expect(() => readModel(file.slice(0, 4096))).toThrow()
  const bad = file.slice(0)
  new DataView(bad).setUint32(0, 0)
  expect(() => readModel(bad)).toThrow()
  const weights = file.slice(0)
  new DataView(weights).setFloat32(16, Infinity, true)
  expect(() => readModel(weights)).toThrow()
})
it('normalizes English notes consistently, omits unknown words and bounds the input', () => {
  const sample = model.embed('Résumé   ·  café!')
  expect(cosine(sample, model.embed('resume · cafe!'))).toBeCloseTo(1)
  expect(cosine(sample, model.embed(''))).toEqual(0)
  expect(cosine(sample, model.embed('X'.repeat(999)))).toEqual(0)
  const source = { quote: 'A citation fallback', bookId: 'test', page: 1 }
  expect(modelText({ title: 'Only', body: ' ', source })).toBe('Only A citation fallback')
  expect(modelText({ title: 'Only', body: 'My own words', source })).toBe('Only My own words')
  expect(modelText({ title: 'a'.repeat(500), body: 'b'.repeat(4000) })).toHaveLength(1841)
})
it('preserves stable order in ties, and never fills the list with low scoring notes', () => {
  const text = 'A bicycle rider needs to slow down.'
  const lookup = compareTo(model, text)
  for (let i = 0; i < 20; i++) lookup.add(text)
  expect(lookup.positions()).toEqual(Array.from({ length: resultLimit }, (_, i) => i))
  const empty = compareTo(model, '')
  empty.add('Something unrelated.')
  expect(empty.positions()).toEqual([])
})
it('retrieves related notes with different wording in both directions on a small English fixture', () => {
  const all = [...pairs.flatMap((p) => [p.left, p.right]), ...orphans]
  const corpus: Note[] = all.map((n, i) => ({
    ...n,
    created: 1,
    updated: 1,
    tags: [],
    links: [],
    id: String(i),
  }))
  // Break ties by title instead of hand-authored pair order.
  const order = [...corpus].sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
  let top1 = 0,
    top6 = 0,
    top12 = 0,
    lexical = 0,
    extra = 0,
    orphansShown = 0
  for (const [i, source] of corpus.entries()) {
    const literal = suggestions(source, order, 'all')
    const modelPass = compareTo(model, modelText(source))
    for (const { n } of literal) modelPass.add(modelText(n))
    const positions = modelPass.positions()
    if (i >= pairs.length * 2) {
      if (positions.length) orphansShown++
      continue
    }
    const partner = String(i ^ 1)
    const index = positions.findIndex((pos) => literal[pos].n.id === partner)
    const inList = literal
      .filter((h) => h.score > 0)
      .slice(0, 6)
      .some((h) => h.n.id === partner)
    if (inList) lexical++
    if (index === 0) top1++
    if (index >= 0 && index < 6) {
      top6++
      if (!inList) extra++
    }
    if (index >= 0 && index < 12) top12++
  }
  console.info('Local retrieval exercise', {
    directions: pairs.length * 2,
    top1,
    top6,
    top12,
    lexical,
    extra,
    orphansShown,
  })
  expect(top6).toBeGreaterThan(20)
  expect(top6).toBeGreaterThan(lexical)
  expect(extra).toBeGreaterThan(10)
})
