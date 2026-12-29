import type { Flashcard } from '../recall/types'
import type { Board, Book, Highlight, Library, Note } from '../types'

export type Scope = 'all' | 'action' | 'note' | 'card' | 'book' | 'highlight' | 'board'
export type SearchAction = { label: string; detail?: string; aliases?: string[] }
export type Hit =
  | { kind: 'note'; item: Note }
  | { kind: 'card'; item: Flashcard }
  | { kind: 'book'; item: Book }
  | { kind: 'highlight'; item: Highlight; book: Book }
  | { kind: 'board'; item: Board }
  | { kind: 'action'; index: number }

type Snapshot = Pick<Library, 'notes' | 'cards' | 'boards' | 'books' | 'highlights'>
type Field = ['title' | 'context' | 'text', string | undefined]
const chunk = 16 * 1024
const scanBudget = 64 * 1024
// Ordinary ASCII labels only need case folding. In particular, avoid
// replacing every single space in an already normalized passage.
function fold(value: string) {
  return /[^ -~]|  /.test(value)
    ? value
        .normalize('NFKC')
        .toLowerCase()
        .replace(/\s{2,}|[^\S ]/g, ' ')
    : value.toLowerCase()
}

// An exact command or alias leads. Titles then rank by exact, prefix and
// phrase. Within each field group a phrase beats words in separate places.
const phraseRank = { title: 3, context: 5, text: 7 }

export function prepareSearch(data: Snapshot) {
  const notes = data.notes.slice().sort((a, b) => b.updated - a.updated)
  const byId = new Map<string, Note>()
  const books = new Map<string, Book>()
  for (const note of notes) byId.set(note.id, note)
  for (const book of data.books) books.set(book.id, book)

  function* records(scope: Scope): Generator<Hit> {
    if (scope === 'all' || scope === 'note') for (const item of notes) yield { kind: 'note', item }
    if (scope === 'all' || scope === 'card') for (const item of data.cards) yield { kind: 'card', item }
    if (scope === 'all' || scope === 'book') for (const item of data.books) yield { kind: 'book', item }
    if (scope === 'all' || scope === 'highlight')
      for (const item of data.highlights) {
        const book = books.get(item.bookId)
        if (book) yield { kind: 'highlight', item, book }
      }
    if (scope === 'all' || scope === 'board')
      for (const board of data.boards ?? []) {
        // In blind recall even the existence of a matching memo is a clue.
        const { id, title, created, updated, hidden } = board
        const item = hidden ? { id, title, created, updated, hidden, draft: '', items: [] } : board
        yield { kind: 'board', item }
      }
  }

  // Extending the normalized phrase can only narrow its word matches. Keep
  // one complete, small result set in original scan order. Actions can change
  // between calls and are always read from the current list.
  let previous: { scope: Scope; phrase: string; hits: Hit[] } | undefined
  function* candidates(scope: Scope, phrase: string, actions: SearchAction[]): Generator<Hit> {
    if (previous?.scope === scope && phrase.startsWith(previous.phrase)) yield* previous.hits
    else yield* records(scope)
    if (scope === 'all' || scope === 'action')
      for (let index = 0; index < actions.length; index++) yield { kind: 'action', index }
  }

  // Visit cheap, meaningful fields first, keeping passages and answers lazy.
  function* fields(hit: Hit, actions: SearchAction[]): Generator<Field> {
    if (hit.kind === 'action') {
      const action = actions[hit.index]
      yield ['title', action.label]
      for (const alias of action.aliases ?? []) yield ['title', alias]
      yield ['context', action.detail]
      return
    }
    const { kind, item } = hit
    if (kind === 'note') {
      yield ['title', item.title]
      for (const tag of item.tags) yield ['context', tag]
      if (item.question) yield ['context', item.question]
      if (item.source) yield ['context', books.get(item.source.bookId)?.title]
      for (const link of item.descriptions ?? []) yield ['context', link.label]
      yield ['text', item.body]
      if (item.source) yield ['text', item.source.quote]
      for (const link of item.descriptions ?? []) yield ['text', link.reason]
    } else if (kind === 'card') {
      yield ['title', item.front]
      yield ['context', item.deck]
      if (item.noteId) yield ['context', byId.get(item.noteId)?.title]
      if (item.source) yield ['context', books.get(item.source.bookId)?.title]
      if (item.figure) {
        yield ['context', item.figure.cue]
        yield ['context', item.figure.description]
      }
      yield ['text', item.back]
      if (item.source) yield ['text', item.source.quote]
    } else if (kind === 'board') {
      yield ['title', item.title]
      if (item.hidden) return
      for (const pin of item.items) {
        yield ['context', pin.title]
        if (pin.noteId) yield ['context', byId.get(pin.noteId)?.title]
        if (pin.source) yield ['context', books.get(pin.source.bookId)?.title]
      }
      yield ['text', item.draft]
      for (const pin of item.items) {
        yield ['text', pin.memo]
        yield ['text', pin.source?.quote]
      }
    } else {
      const book = hit.kind === 'book' ? hit.item : hit.book
      if (kind === 'highlight') {
        yield ['title', item.quote]
        yield ['context', item.color]
        yield ['context', book.title]
      } else yield ['title', book.title]
      yield ['context', book.author]
      yield ['context', book.format]
      for (const shelf of book.shelves ?? []) yield ['context', shelf]
    }
  }

  return function* search(scope: Scope, term: string, actions: SearchAction[]): Generator<void, Hit[]> {
    const phrase = fold(term).trim()
    const words = [...new Set(phrase.split(' '))]
    const multiword = phrase.includes(' ')
    const seen = new Uint32Array(words.length)
    const ranks = Array.from({ length: 9 }, () => new Map<Hit['kind'], Hit[]>())
    let matches: Hit[] | undefined = phrase && scope !== 'action' ? [] : undefined
    let serial = 0
    let budget = 0
    for (const hit of candidates(scope, phrase, actions)) {
      if (serial && serial % 40 === 0) {
        yield
        budget = 0
      }
      serial++
      let missing = words.length
      let best = phrase ? Infinity : 0
      if (phrase)
        for (const [group, raw] of fields(hit, actions)) {
          const rank = phraseRank[group]
          if (group !== 'title' && best <= rank) break
          if (!raw) continue
          const value = raw.trim()
          let tail = ''
          let offset = 0
          for (let start = 0; start < value.length;) {
            if (budget >= scanBudget) {
              yield
              budget = 0
            }
            let end = Math.min(start + chunk, value.length)
            // Avoid separating an accent from its base, or splitting a surrogate pair.
            if (end < value.length) {
              const earliest = end - 32
              while (end > earliest && /\p{M}/u.test(value[end])) end--
              if (/[\ud800-\udbff]/.test(value[end - 1])) end--
            }
            budget += end - start
            let next = fold(value.slice(start, end))
            if (tail.endsWith(' ') && next.startsWith(' ')) next = next.slice(1)
            const text = tail + next
            const at = text.indexOf(phrase)
            if (at >= 0) {
              let score = rank
              if (group === 'title' && !offset && !at) {
                const exact = end === value.length && text.length === phrase.length
                score = exact ? (hit.kind === 'action' ? 0 : 1) : 2
              }
              best = Math.min(best, score)
              break
            }
            if (missing && multiword) {
              for (let i = 0; i < words.length; i++) {
                if (seen[i] === serial) continue
                // A pasted phrase can require many passes over one chunk.
                if (budget >= scanBudget) {
                  yield
                  budget = 0
                }
                budget += text.length
                if (!text.includes(words[i])) continue
                seen[i] = serial
                if (!--missing) best = Math.min(best, rank + 1)
              }
            }
            if (end === value.length) break
            // A phrase may cross chunks inside one field, never between fields.
            const keep = Math.min(text.length, phrase.length - 1)
            offset += text.length - keep
            tail = text.slice(text.length - keep)
            start = end
          }
        }
      if (!Number.isFinite(best)) continue
      if (matches && hit.kind !== 'action') {
        if (matches.length < 2048) matches.push(hit)
        else matches = undefined
      }
      const tier = ranks[best]
      const bucket = tier.get(hit.kind)
      if (bucket) bucket.push(hit)
      else tier.set(hit.kind, [hit])
    }

    // Preserve source order within each type and alternate equally ranked
    // types. A crowded notebook cannot consume the first page of every tier.
    const results: Hit[] = []
    for (const tier of ranks) {
      const groups = [...tier.values()]
      const depth = Math.max(0, ...groups.map((group) => group.length))
      for (let i = 0; i < depth; i++) {
        for (const group of groups) {
          if (i >= group.length) continue
          results.push(group[i])
          if (results.length % 512 === 0) yield
        }
      }
    }
    if (matches) previous = { scope, phrase, hits: matches }
    return results
  }
}
