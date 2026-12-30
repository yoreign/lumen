import { expect, it } from 'vitest'
import { blank } from '../src/seed'
import { titleFromText, captureTitle } from '../src/zettel/roles'
import { newMap } from '../src/maps/model'
import { hasSynthesisCard, matchesPublication, publish, synthesisQuestion } from '../src/studio/model'

const claim = 'A small dark patch captures more energy.'
const observation = 'Could the edge grow faster through the afternoon if the water warms?'
const long = claim + ' ' + observation
const title = 'Ice loss and lake warming'
const premise = 'How might a narrow gap in a frozen lake widen itself?'

it('keeps short headings and ends long automatic titles at a word or sentence', () => {
  expect(titleFromText('## [[Lake ice]]\n' + long)).toBe('Lake ice')
  expect(titleFromText(claim + ' Why?')).toBe(claim + ' Why?')
  expect(titleFromText(long)).toBe(claim)
  expect(captureTitle(long, new Set([claim.toLowerCase()]), 'Note')).toBe(claim + ' (2)')
  expect(captureTitle('[]', new Set(), 'Note')).toBe('Note')
  const words = 'Keep ' + 'this introductory phrase '.repeat(3)
  expect(titleFromText(words + 'extraordinary growth')).toBe(words.trim() + '…')
  expect(titleFromText('🌱'.repeat(89))).toBe('🌱'.repeat(84) + '…')
})

it('starts with a map question when one was supplied and avoids inventing a question', () => {
  expect(synthesisQuestion(newMap(title, 'train', [], premise))).toBe(premise)
  expect(synthesisQuestion(newMap(title, 'hub', [], claim))).toBe(title)
  expect(
    synthesisQuestion(
      newMap(title, 'train', [], 'How might a narrow gap\n in a frozen lake widen itself?'),
    ),
  ).toBe(premise)
  expect(synthesisQuestion(newMap(title, 'hub', [], '为什么？'))).toBe('为什么？')
})

it('a short review answer leaves the complete writing and source outline intact', () => {
  const board = { ...newMap(title, 'train', [], premise), draft: long }
  const options = { title, question: premise, answer: claim, includeOutline: true }
  const { note, data } = publish(blank(), board, options)
  expect(note.body).toContain(long)
  expect(note.body).toContain(premise)
  expect(data.cards[0]).toMatchObject({
    front: premise,
    back: claim,
    noteId: note.id,
    deck: 'Synthesis',
  })
  expect(hasSynthesisCard(data, premise, claim)).toBe(true)
  expect(hasSynthesisCard(data, premise, long)).toBe(false)
  expect(data.boards![0].draft).toBe(long)
  expect(matchesPublication(data, data.boards![0])).toBe(true)
  const other = { ...newMap('Ice cover', 'train'), draft: observation }
  const second = publish(data, other, options)
  expect(second.data.cards).toHaveLength(1)
  expect(publish(blank(), board, { ...options, answer: ' ' }).data.cards).toHaveLength(0)
  expect(publish(blank(), board, { ...options, answer: undefined }).data.cards[0].back).toBe(long)
})
