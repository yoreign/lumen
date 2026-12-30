import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import {
  changedSource,
  flowProgress,
  hasUnfinishedFlow,
  startTime,
  suggestedQuestion,
} from '../src/flowSession'
import { seed } from '../src/seed'
import { saveNote } from '../src/versions'
import { captureTitle } from '../src/zettel/roles'

it('uses the named idea or a question as the cue and never recycles a generic section prompt', () => {
  const source = 'Living Systems · § 2'
  const prompt = 'Where could you use this idea?'
  const question = source + '\n' + prompt
  expect(suggestedQuestion(undefined, source, prompt, [])).toBe(question)
  expect(suggestedQuestion(' ', source, prompt, [{ question }])).toBe('')
  expect(suggestedQuestion('', source, prompt, [{ question: source + '\n\n' + prompt }])).toBe('')
  expect(suggestedQuestion('Water level', source, prompt, [{ question }])).toBe('Water level\n' + prompt)
  const cue = 'Why might a pond stay level?'
  expect(suggestedQuestion(cue, source, prompt, [])).toBe(cue)
  expect(suggestedQuestion('x'.repeat(219) + '🌱', source, prompt, [])).toBe(
    'x'.repeat(219) + '\n' + prompt,
  )
})

it('keeps an equation, an answer and the first line of a captured note off the suggested front', () => {
  const short = 'Darker surfaces absorb more sunlight.'
  const long =
    'In the morning a darker surface absorbs more of the sunlight that reaches it than the adjacent ice does.'
  const heading = captureTitle(long, new Set(), 'Section 1')
  const prompt = 'How would you explain this idea?'
  const suggest = (title?: string) =>
    suggestedQuestion(title, short, prompt, [], [short, long, 'A small pause.'])
  expect(suggest()).toBeNull()
  expect(suggest(short.toUpperCase() + ' (2)')).toBeNull()
  expect(suggest(heading)).toBeNull()
  expect(suggest('A small pause')).toBeNull()
  expect(suggest('a² + b² = c²')).toBeNull()
  expect(suggest('Which side is missing from a² + b² = ?')).toBe(
    'Which side is missing from a² + b² = ?',
  )
  expect(suggest('Surface color')).toBe('Surface color\n' + prompt)
  expect(suggest('Sunlight')).toBe('Sunlight\n' + prompt)
})

it('withholds the opening sentence of a short answer and keeps a partial topic usable', () => {
  const prompt = 'What happens?'
  const suggest = (source: string, answer = 'Ice reflects light. Fresh snow reflects more.') =>
    suggestedQuestion('', source, prompt, [], [answer])
  expect(suggest('Ice reflects light')).toBeNull()
  expect(suggest('Ice reflects light. (2)')).toBeNull()
  expect(suggest('Ice')).toBe('Ice\n' + prompt)
  expect(suggest('At 1', 'At 1.5 m the color changes. Look again.')).toBe('At 1\n' + prompt)
  expect(suggest('冰反射光线', '冰反射光线。新雪反射得更多。')).toBeNull()
})

it('guards each part of an unfinished response, including a first attempt during a rewrite', () => {
  const empty = { noteId: 'a', step: 2, started: 1, draft: ' ' }
  expect(hasUnfinishedFlow()).toBe(false)
  expect(hasUnfinishedFlow(empty)).toBe(false)
  expect(flowProgress(empty)).toBeUndefined()
  for (const field of ['draft', 'first', 'title', 'laterQuestion', 'rationale']) {
    const unfinished = { ...empty, [field]: 'My own words' }
    expect(hasUnfinishedFlow(unfinished)).toBe(true)
    expect(flowProgress(unfinished)).toBe('Check · 3/4')
    expect(flowProgress({ ...unfinished, step: 4 })).toBeUndefined()
    expect(hasUnfinishedFlow({ ...unfinished, step: 4 })).toBe(false)
  }
})

it('round-trips an unfinished question separately from the answer and original prompt', async () => {
  const { data, files } = seed()
  data.flow = {
    noteId: data.notes[0].id,
    step: 3,
    started: Date.now(),
    prompt: 'apply',
    first: 'A first guess.',
    draft: 'A revised explanation.',
    laterQuestion: 'Where do I already use this idea?\nGive one example.',
  }
  const copy = await exportBackup(data, async (key) => files[key])
  expect((await parseBackup(copy)).data.flow).toEqual(data.flow)
})

it('compares recall material with the version read, even across edits and restoration', () => {
  const note = {
    id: 'a',
    title: 'One',
    body: 'Four',
    question: 'Two plus two?',
    created: 3,
    updated: 9,
    tags: [],
    links: [],
  }
  const session = { noteId: note.id, started: 10, step: 1, draft: '4' }
  const first = { note, kind: 'edit' as const, id: 'h1', at: 20 }
  const next = { ...note, question: 'Quarter of twenty?', body: 'Five', updated: 20 }
  const recent = { note: next, kind: 'edit' as const, id: 'h2', at: 32 }
  const history = [recent, first, { ...first, id: 'earlier', at: 7 }]
  expect(changedSource(session, next, history)).toEqual({ earlier: note })
  expect(changedSource(session, { ...note, updated: 40 }, history)).toBeUndefined()
  expect(
    changedSource(session, { ...note, tags: ['math'], links: ['other'], updated: 34 }, history),
  ).toBeUndefined()
  expect(
    changedSource(session, { ...note, source: { bookId: 'source', page: 1, quote: '4' } }, history),
  ).toEqual({ earlier: note })
  expect(changedSource({ ...session, step: 4 }, next, history)).toBeUndefined()
  expect(changedSource({ ...session, noteId: 'other' }, next, history)).toBeUndefined()
  expect(changedSource(session, note, undefined)).toBeUndefined()
  expect(changedSource(session, next, undefined)).toEqual({})
  expect(changedSource(session, { ...next, updated: 40 }, [recent])).toEqual({})
})

it('orders source edits after a restored reading even when the clock moved back', () => {
  const { data } = seed()
  const note = data.notes[0]
  const started = Date.now() + 60_000
  data.flow = { noteId: note.id, started, step: 1, draft: 'Explain the cause.' }
  const unchanged = saveNote(data, note, { ...note, updated: Date.now() })
  expect(changedSource(unchanged.flow, unchanged.notes[0], unchanged.noteHistory)).toBeUndefined()
  const changed = saveNote(data, note, { ...note, question: 'Why?', updated: Date.now() })
  const current = changed.notes[0]
  expect(changedSource(changed.flow, current, changed.noteHistory)).toEqual({ earlier: note })
  expect(changedSource(changed.flow, current, undefined)).toEqual({})
  const newSession = { ...data.flow, started: startTime(current, changed.noteHistory) }
  expect(changedSource(newSession, current, changed.noteHistory)).toBeUndefined()
  const next = saveNote({ ...changed, flow: newSession }, current, { ...current, question: 'When?' })
  expect(changedSource(next.flow, next.notes[0], next.noteHistory)).toEqual({ earlier: current })
})
