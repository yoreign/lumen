import { expect, it } from 'vitest'
import { exportBackup, parseBackup } from '../src/backup'
import { hasUnfinishedFlow, suggestedQuestion } from '../src/flowSession'
import { seed } from '../src/seed'

it('uses the named idea or a question as the cue and never recycles a generic section prompt', () => {
  const source = 'Living Systems · § 2'
  const prompt = 'Where could you use this idea?'
  const question = suggestedQuestion(undefined, source, prompt, [])
  expect(question).toBe(source + '\n' + prompt)
  expect(suggestedQuestion(' ', source, prompt, [{ question }])).toBe('')
  expect(suggestedQuestion('', source, prompt, [{ question: source + '\n\n' + prompt }])).toBe('')
  expect(suggestedQuestion('Water level', source, prompt, [{ question }])).toBe('Water level\n' + prompt)
  const cue = 'Why might a pond stay level?'
  expect(suggestedQuestion(cue, source, prompt, [])).toBe(cue)
  expect(suggestedQuestion('x'.repeat(219) + '🌱', source, prompt, [])).toBe(
    'x'.repeat(219) + '\n' + prompt,
  )
})

it('guards each part of an unfinished response, including a first attempt during a rewrite', () => {
  const empty = { noteId: 'a', step: 2, started: 1, draft: ' ' }
  expect(hasUnfinishedFlow()).toBe(false)
  expect(hasUnfinishedFlow(empty)).toBe(false)
  for (const field of ['draft', 'first', 'title', 'laterQuestion', 'rationale']) {
    const unfinished = { ...empty, [field]: 'My own words' }
    expect(hasUnfinishedFlow(unfinished)).toBe(true)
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
