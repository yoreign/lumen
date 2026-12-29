import { describe, expect, it } from 'vitest'
import { linkedNoteText, plainCardText } from '../src/recall/LinkedNoteComparison'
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
