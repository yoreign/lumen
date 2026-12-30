import { describe, it, expect } from 'vitest'
import { passages, prepareIdea, replacement, saveIdea, selectedPassage } from '../src/zettel/passages'
import { sourcesOf, withSources } from '../src/zettel/references'
import { indexNotes } from '../src/links'
import { restoreVersion } from '../src/versions'
import { seed } from '../src/seed'
import type { Note } from '../src/types'

const { data } = seed()
const parent: Note = {
  ...data.notes[0],
  body: 'A local observation.\n\nUse [[The spacing effect]] in practice.\n\nWhere does it fail?',
  links: [],
  descriptions: [{ to: 'idea-1', label: 'uses', reason: 'Spread the attempts.' }],
}
const library = { ...data, notes: [parent, ...data.notes.slice(1)] }
const passage = passages(parent.body)[1]
const origin = { parent, passage }
const child: Note = {
  ...parent,
  id: 'practice',
  title: 'My own idea',
  body: passage.text,
  descriptions: undefined,
}

describe('extracting a linked idea', () => {
  it('distinguishes repeated rendered text from choosing a specific block', () => {
    const raw = 'One and the same.\n\nThen another.\n\nOne and the same.'
    const blocks = passages(raw)
    expect(blocks).toHaveLength(3)
    expect(selectedPassage(raw, blocks[0].text)?.span).toBeUndefined()
    expect(selectedPassage(raw, 'another')?.span).toBeUndefined()
    expect(selectedPassage(raw, 'Then another.')).toEqual(blocks[1])
    expect(selectedPassage(raw, ' ')).toBeUndefined()
    expect(
      selectedPassage('This *one*.\n\nThis one.', 'This one.', 'This one.This one.')?.span,
    ).toBeUndefined()
    expect(replacement({ parent: { ...parent, body: raw }, passage: blocks[2] }, 'New')).toBe(
      'One and the same.\n\nThen another.\n\n[[New]]',
    )
  })
  it('keeps a loose list, fenced code and a table as whole Markdown blocks', () => {
    const raw =
      '# Header\n\n- Up\n\n- Down\n\n~~~ts\nfunction add(){\n\nreturn 2\n}\n~~~\n\n| Name | Label |\n|---|---|\n|X | Y |'
    const blocks = passages(raw)
    expect(blocks.map((x) => x.kind)).toEqual(['Heading', 'List', 'Code', 'Table'])
    expect(blocks[1].text).toBe('- Up\n\n- Down')
    expect(blocks[2].text).toContain('add(){\n\nreturn 2')
    expect(blocks[2].span).toBeUndefined()
    expect(blocks[3].span?.end).toBe(raw.length)
    expect(passages('A [reference][1].\n\n[1]: https://example.org')[0].span).toBeUndefined()
  })
  it('handles CRLF and multibyte text with exact offsets', () => {
    const raw = '𓆉 This is water.\r\n\r\n水と塩。\r\n\r\nПривет.'
    const chosen = passages(raw)[1]
    expect(chosen.text).toBe('水と塩。')
    expect(replacement({ parent: { ...parent, body: raw }, passage: chosen }, 'Ocean')).toBe(
      raw.replace('水と塩。', '[[Ocean]]'),
    )
  })
  it('keeps the cited subset in source order and renumbers repeated and out-of-order markers', () => {
    const sources = ['A', 'B', 'C', 'D'].map((quote, i) => ({ quote, page: i + 1, bookId: 'guide' }))
    const multi = withSources(
      { ...parent, body: 'One.[^1]\n\nFour.[^4] Two.[^2] Four again.[^4]\n\nThree.[^3]' },
      sources,
    )
    const blocks = passages(multi.body)
    const { draft, extraction } = prepareIdea(multi, blocks[1])
    expect(draft.body).toBe('Four.[^2] Two.[^1] Four again.[^2]')
    expect(sourcesOf(draft)).toEqual([sources[1], sources[3]])
    expect(draft.source).toBe(sources[1])
    expect(extraction?.passage.text).toBe('Four.[^4] Two.[^2] Four again.[^4]')
    expect(replacement(extraction!, 'Review')).toBe('One.[^1]\n\n[[Review]]\n\nThree.[^3]')
    const last = prepareIdea(multi, blocks[2]).draft
    expect(last.body).toBe('Three.[^1]')
    expect(sourcesOf(last)).toEqual([sources[2]])
    expect(sourcesOf(multi)).toHaveLength(4)
  })
  it('keeps sources available when no valid inline citation identifies a passage', () => {
    const sources = ['A', 'B'].map((quote, i) => ({ quote, page: i + 1, bookId: 'guide' }))
    const multi = withSources(parent, sources)
    for (const text of ['My own words.', 'Unresolved.[^7]', 'Both.[^1][^2]']) {
      const { draft } = prepareIdea(multi, { kind: 'Selection', text })
      expect(draft.body).toBe(text)
      expect(sourcesOf(draft)).toEqual(sources)
      expect(draft.source).toBe(sources[0])
    }
  })
  it('links a copy without rewriting the parent or recording a spurious version', () => {
    const draft = prepareIdea(parent, passage).draft
    expect(draft).toEqual({
      body: passage.text,
      links: [parent.id],
      tags: parent.tags,
      source: parent.source,
    })
    const next = saveIdea(library, origin, { ...child, body: 'An example in my own words.' }, false)
    expect(next.notes[0]).toBe(parent)
    expect(next.noteHistory).toBe(library.noteHistory)
    expect(indexNotes(next.notes).incoming.get(parent.id)).toContainEqual({
      ...child,
      links: [parent.id],
      body: 'An example in my own words.',
    })
    expect(next.cards).toBe(library.cards)
  })
  it('moves a link and its rationale, preserves version history, and restores without deleting the child', () => {
    const next = saveIdea(library, origin, child, true)
    const index = indexNotes(next.notes)
    expect(index.byId.get(parent.id)?.body).toBe(
      'A local observation.\n\n[[My own idea]]\n\nWhere does it fail?',
    )
    expect(index.byId.get(parent.id)?.descriptions).toEqual([])
    expect(index.byId.get(child.id)?.descriptions).toEqual(parent.descriptions)
    expect(index.outgoing.get(parent.id)?.map((n) => n.id)).toEqual([child.id])
    expect(index.outgoing.get(child.id)?.map((n) => n.id)).toEqual([parent.id, 'idea-1'])
    expect(next.noteHistory?.[0].note).toBe(parent)
    const restored = restoreVersion(next, next.noteHistory![0])
    expect(restored.note.body).toBe(parent.body)
    expect(restored.note.descriptions).toEqual(parent.descriptions)
    expect(restored.data.notes.some((n) => n.id === child.id)).toBe(true)
  })
  it('rejects stale or unverified moves and a blank replacement', () => {
    expect(saveIdea(data, origin, child, true)).toBe(data)
    expect(
      saveIdea(library, { parent, passage: { text: 'part', kind: 'Selection' } }, child, true),
    ).toBe(library)
    expect(saveIdea(library, { parent, passage: { ...passage, text: 'Changed' } }, child, true)).toBe(
      library,
    )
    expect(saveIdea(library, origin, { ...child, body: '\n ' }, true)).toBe(library)
  })
})
