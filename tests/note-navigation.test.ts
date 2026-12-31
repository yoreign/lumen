import { describe, expect, test } from 'vitest'
import { noteList } from '../src/navigation/notes'
import type { Note } from '../src/types'

const idea: Note = { id: 'a', title: 'A', body: '', tags: ['earth'], links: [], created: 1, updated: 1 }
const notes: Note[] = [
  idea,
  { ...idea, id: 'b', role: 'fleeting' },
  { ...idea, id: 'c', role: 'reference', flagged: true },
]

describe('list selection when opening a note', () => {
  test('keeps only a matching topic, note type or Inbox', () => {
    expect(noteList('a', notes, 'kind:main')).toBe('kind:main')
    expect(noteList('b', notes, 'kind:main')).toBe('')
    expect(noteList('b', notes, 'inbox:')).toBe('inbox:')
    expect(noteList('c', notes, 'inbox:')).toBe('inbox:')
    expect(noteList('a', notes, 'inbox:')).toBe('')
    expect(noteList('a', notes, 'tag:earth')).toBe('tag:earth')
    expect(noteList('a', notes, 'tag:air')).toBe('')
    expect(noteList('missing', notes, 'tag:earth')).toBe('')
  })
  test('a list route takes priority, and direct links start in All notes', () => {
    expect(noteList('tag:Earth', notes, 'kind:main')).toBe('tag:earth')
    expect(noteList('inbox:', notes, 'tag:earth')).toBe('inbox:')
    expect(noteList('kind:reference', notes)).toBe('kind:reference')
    expect(noteList('c', notes, 'kind:reference')).toBe('')
    expect(noteList('a', notes)).toBe('')
  })
})
