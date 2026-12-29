import { describe, expect, it } from 'vitest'
import { earlierAnswer, linkedNoteText, plainCardText } from '../src/recall/linkedText'
import type { Note } from '../src/types'

const note: Note = {
  id: 'idea',
  title: 'Fractions',
  tags: ['Maths'],
  question: ' What is a quarter of twenty?  ',
  body: '  5  ',
  source: { bookId: 'guide', page: 3, quote: 'The original quote.' },
  created: 1,
  updated: 2,
  links: [],
}

describe('compare a card with a linked note', () => {
  it('gets the two canonical sides without carrying the note deck, id or source onto a card', () => {
    expect(linkedNoteText(note)).toEqual({
      front: { label: 'Question', text: 'What is a quarter of twenty?', plain: true },
      back: { label: 'Answer', text: '5', plain: true },
    })
  })

  it('labels quoted answers, keeps missing fields distinct and never substitutes a title', () => {
    const empty = { ...note, question: '  ', body: '  ' }
    expect(linkedNoteText(empty)).toEqual({
      front: undefined,
      back: { label: 'Answer from source quote', text: note.source!.quote, plain: true },
    })
    expect(linkedNoteText({ ...empty, source: undefined })).toEqual({
      front: undefined,
      back: undefined,
    })
  })

  it('keeps literal Unicode, internal spacing and line breaks', () => {
    const body = '字  café\n\nA paragraph with [[a reference]] and $4.'
    expect(linkedNoteText({ ...note, body }).back).toEqual({ label: 'Answer', text: body, plain: true })
  })

  it.each([
    'Fill […]',
    'Anki {{c1::gap}}',
    'Fill [...]',
    String.raw`\(x\)`,
    String.raw`\[y\]`,
    '$$z$$',
    '$$' + 'x'.repeat(300) + '$$',
  ])('holds specialized text for manual editing: %s', (body) => {
    expect(plainCardText(body)).toBe(false)
    const fields = linkedNoteText({ ...note, body })
    expect(fields.front?.plain).toBe(true)
    expect(fields.back).toEqual({ label: 'Answer', text: body, plain: false })
  })
})

describe('a prior answer on a linked card', () => {
  const card = {
    id: 'test',
    noteId: note.id,
    front: note.question!.trim(),
    back: '4',
    deck: 'Arithmetic',
    created: 1,
    updated: 900,
    due: 500,
  }
  const entry = { id: 'item', kind: 'edit' as const, at: 2, note: { ...note, body: ' 4 ' } }
  it('needs the question and answer of one version with a different usable answer today', () => {
    expect(earlierAnswer(card, [note], [entry])).toBe(true)
    expect(earlierAnswer(card, [{ ...note, question: 'How much?' }], [entry])).toBe(true)
    expect(earlierAnswer(card, [{ ...note, body: '', source: undefined }], [entry])).toBe(false)
    expect(earlierAnswer(card, [{ ...note, body: '4', title: 'Changed title' }], [entry])).toBe(false)
    expect(
      earlierAnswer(
        card,
        [note],
        [
          { ...entry, note: { ...entry.note, question: 'When?' } },
          { ...entry, note },
        ],
      ),
    ).toBe(false)
    expect(earlierAnswer({ ...card, front: 'A paraphrase' }, [note], [entry])).toBe(false)
    expect(earlierAnswer({ ...card, back: 'four' }, [note], [entry])).toBe(false)
  })
  it('does not guess without matching evidence for the live note or for unsupported cards', () => {
    expect(earlierAnswer(card, [note])).toBe(false)
    expect(earlierAnswer(card, [], [entry])).toBe(false)
    expect(earlierAnswer({ ...card, noteId: undefined }, [note], [entry])).toBe(false)
    expect(earlierAnswer(card, [note], [{ ...entry, kind: 'delete' as const }])).toBe(false)
    expect(earlierAnswer(card, [{ ...note, body: '[…]' }], [entry])).toBe(false)
    expect(earlierAnswer(card, [{ ...note, body: '\\(x\\)' }], [entry])).toBe(false)
    expect(
      earlierAnswer(
        { ...card, figure: { id: 'fig', masks: [], width: 10, height: 10 } },
        [note],
        [entry],
      ),
    ).toBe(false)
  })
})
