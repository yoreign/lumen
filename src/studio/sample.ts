import type { Board } from '../types'

export function exampleBoard(t: number): Board {
  return {
    id: 'sample-board',
    title: 'What makes a memory last?',
    created: t,
    updated: t,
    draft: '',
    items: [
      {
        id: 'pin-1',
        lane: 'support',
        noteId: 'idea-0',
        title: '',
        memo: 'Can I reconstruct the idea without the page?',
      },
      { id: 'pin-2', lane: 'support', noteId: 'idea-1', title: '' },
      {
        id: 'pin-3',
        lane: 'challenge',
        noteId: 'idea-3',
        title: '',
        memo: 'Familiarity can disguise a gap.',
      },
      { id: 'pin-4', lane: 'challenge', noteId: 'idea-11', title: '' },
      {
        id: 'pin-5',
        lane: 'question',
        title: 'Does this hold for a new problem?',
        memo: 'Compare recalling a formula with choosing when to use it.',
      },
      { id: 'pin-6', lane: 'question', noteId: 'idea-5', title: '' },
    ],
  }
}
