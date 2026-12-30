import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cardInput,
  draftCard,
  editorOffset,
  readReply,
  splitParts,
  splitReply,
  wording,
} from '../src/assistant/guidance'
import { visibility } from '../src/assistant/visibility'
import type { Library, Note, Source } from '../src/types'
import { emptyForecast } from '../src/forecast/model'

afterEach(() => vi.unstubAllGlobals())

describe('one request per choice', () => {
  const text = 'Three independent observations.'
  const front = 'How many?'
  const back = 'Three'
  const signal = () => new AbortController().signal
  const flashcard = (side: 'front' | 'back' | 'both') => cardInput(text, front, back, side, 'why')
  it('only keeps an explicitly retained side and the selected material', () => {
    expect(flashcard('front')).toStrictEqual({
      text,
      answer: back,
      question: undefined,
      side: 'front',
      goal: 'why',
    })
    expect(flashcard('back')).toStrictEqual({
      text,
      question: front,
      answer: undefined,
      side: 'back',
      goal: 'why',
    })
    expect(flashcard('both')).toStrictEqual({
      text,
      question: undefined,
      answer: undefined,
      side: 'both',
      goal: 'why',
    })
    expect(cardInput(text, '', text, 'front', '').answer).toBeUndefined()
    expect(cardInput(text, text, '', 'back', '').question).toBeUndefined()
    const fields = cardInput('🍃'.repeat(2000), front, back, 'front', '')
    expect(fields.text).toBe('🍃'.repeat(1500))
  })

  function fake(value: unknown) {
    const api = vi.fn(async (_url: string, _init: RequestInit) => Response.json(value))
    vi.stubGlobal('location', { protocol: 'http:', hostname: '127.0.0.1' })
    vi.stubGlobal('fetch', api)
    return api
  }

  it('returns just one side and exposes neither side when asked for both', async () => {
    const api = fake({ question: 'How many observations?' })
    const response = await draftCard(flashcard('front'), signal(), 'Keep it short.')
    expect(response).toEqual({ question: 'How many observations?' })
    const [url, init] = api.mock.calls[0]
    expect(url).toBe('/api/codex/card')
    expect(JSON.parse(init.body as string)).toEqual({
      text,
      answer: back,
      side: 'front',
      goal: 'why',
      instruction: 'Keep it short.',
    })
    const both = fake({ question: 'How many observations?', answer: 'Three observations.' })
    await draftCard(flashcard('both'), signal())
    expect(JSON.parse(both.mock.calls[0][1].body as string)).toEqual({ text, side: 'both', goal: 'why' })
  })
  it.each([
    { question: 'Oops', answer: 'Two' },
    { answer: 'Two', id: 'x' },
    { answer: '<html>' },
    { answer: 2 },
    { answer: 'before\nafter' },
    { answer: 'a'.repeat(481) },
  ])('rejects a malformed reply for one requested side %#', async (response) => {
    fake(response)
    await expect(draftCard(flashcard('back'), signal())).rejects.toThrow('usable suggestion')
  })
  it('distinguishes unsupported evidence from an error', async () => {
    fake({ answer: '' })
    await expect(draftCard(flashcard('back'), signal())).rejects.toThrow('doesn’t support')
  })
  it('rejects unrelated fields and formatting even for a question-only result', () => {
    for (const value of [
      { question: 'A', reason: 'B' },
      { question: '[[A]]' },
      { answer: 'A' },
      { question: 'A\u200B' },
      { question: 'javascript:void(0)' },
    ]) {
      expect(() => readReply(value, { question: 240 })).toThrow()
    }
  })
})

describe('proposal-only main note review', () => {
  it('maps textarea selections back to the right phrase in an imported CRLF note', () => {
    const source = 'First line.\r\nSecond line.\r\nKeep this claim.'
    const textarea = source.replaceAll('\r\n', '\n')
    const start = editorOffset(source, textarea.indexOf('Keep'))
    const end = editorOffset(source, textarea.indexOf(' claim'))
    expect(source.slice(start, end)).toBe('Keep this')
    expect(editorOffset(source, textarea.indexOf('\n'))).toBe(source.indexOf('\r'))
  })
  it('uses a unique phrase in the current text and can decline to suggest an edit', () => {
    const reply = { before: 'a term', after: 'a definition', reason: 'More precise' }
    expect(wording(reply, 'Remember a term today')).toEqual({ ...reply, at: 9 })
    expect(wording({ before: '', after: '', reason: 'Clear already.' }, 'A')).toEqual({
      reason: 'Clear already.',
    })
    for (const text of ['No match', 'a term a term', 'See [[a term]]', 'See [a term](x)']) {
      expect(() => wording(reply, text)).toThrow('one clear phrase')
    }
    expect(() => wording({ ...reply, after: '[^1]' }, 'a term')).toThrow()
    expect(() => wording(reply, 'a term', 'See [[')).toThrow()
    expect(() => wording(reply, 'a term', 'See [source](')).toThrow()
  })

  const suggestion = {
    slot: 's2',
    left: 'Familiarity grows',
    right: 'Practice can wait',
    reason: 'Separate claims.',
  }
  it('keeps the author’s words, markers and whitespace inside each part', () => {
    const left = 'It feels familiar. [^1]'
    const right = 'Wait until tomorrow.[^2]  Try again!'
    const parts = splitParts(left + '\n\n' + right)
    expect(parts.join('')).toEqual(left + '\n\n' + right)
    expect(splitReply(suggestion, parts).split).toEqual({
      first: { title: suggestion.left, body: left },
      second: { title: suggestion.right, body: right },
    })
  })
  it('rejects fabricated slots, extra fields, titles that introduce links and duplicate titles', () => {
    for (const change of [
      { slot: 's1' },
      { slot: 's4' },
      { slot: 'none' },
      { slot: 'main-id' },
      { left: '[[M]]' },
      { newText: 'Oops' },
      { right: suggestion.left },
    ]) {
      expect(() => splitReply({ ...suggestion, ...change }, ['A', 'B'])).toThrow()
    }
    expect(
      splitReply({ ...suggestion, slot: 'none', left: '', right: '' }, ['A', 'B']).split,
    ).toBeUndefined()
  })
  it('avoids boundaries inside links, fenced math and long or partial text', () => {
    expect(splitParts('Two lines\nTwo thoughts')).toEqual(['Two lines\n', 'Two thoughts'])
    expect(splitParts('See \\(A. B\\). Pause.')).toEqual(['See \\(A. B\\). ', 'Pause.'])
    expect(splitParts('See [[A. B]]. Then pause.')).toEqual(['See [[A. B]]. ', 'Then pause.'])
    expect(splitParts('A single claim.')).toEqual([])
    expect(splitParts('$$x. y$$ Test. Another.')).toEqual([])
    expect(splitParts('Paragraph one\n\nNext paragraph')).toEqual([
      'Paragraph one\n\n',
      'Next paragraph',
    ])
    expect(splitParts('A. '.repeat(26))).toEqual([])
    expect(splitParts('A. ' + 'x'.repeat(3001))).toEqual([])
  })
})

describe('concealed answers stay out of AI previews', () => {
  const make = (id: string, body: string): Note => ({
    id,
    title: id,
    body,
    created: 0,
    updated: 0,
    links: [],
    tags: [],
  })
  const hidden = make('main', 'The answer is unusual.')
  const source: Source = { bookId: 'a', page: 3, quote: 'The source in a book', entryId: 'entry' }
  const entry: Note = { ...make('entry', ''), role: 'reference', source }
  const data: Library = {
    books: [],
    notes: [hidden, entry],
    highlights: [],
    cards: [],
    logs: [],
    positions: {},
  }
  it('honors pending one-day answers and checks exact duplicates locally', () => {
    const pending = visibility({
      ...data,
      forecast: {
        ...emptyForecast(),
        active: {
          id: 'x',
          noteId: hidden.id,
          cue: 'What happened?',
          reference: 'Another answer.',
          phase: 'answering',
          opened: 1,
          created: 0,
          prediction: 'likely',
        },
      },
    })
    expect(pending.note(hidden)).toBe(false)
    expect(pending.text(hidden.title)).toBe(false)
    expect(pending.text(' another  answer. ')).toBe(false)
    expect(pending.text('Summary. The answer is unusual.')).toBe(false)
    expect(pending.text('Unrelated')).toBe(true)
  })
  it('hides concealed Flow and Studio material and rejects removed entry IDs', () => {
    expect(visibility(data).source({ ...source, entryId: hidden.id })).toBe(false)
    expect(visibility(data).source({ ...source, page: 4 })).toBe(false)
    const flow = visibility({ ...data, flow: { step: 1, started: 0, draft: '', passage: source } })
    expect(flow.source(source)).toBe(false)
    expect(flow.note(entry)).toBe(false)
    expect(flow.text(source.quote)).toBe(false)
    expect(visibility(data).source(source)).toBe(true)
    expect(visibility({ ...data, notes: [] }).source(source)).toBe(false)
    const studio = visibility({
      ...data,
      boards: [
        {
          id: 'x',
          title: 'X',
          created: 0,
          updated: 1,
          draft: '',
          hidden: true,
          items: [{ id: 'a', lane: 'support', title: 'A', source }],
          structure: { kind: 'train', steps: [{ noteId: hidden.id }] },
        },
      ],
    })
    expect(studio.source(source)).toBe(false)
    expect(studio.note(hidden)).toBe(false)
  })
})
