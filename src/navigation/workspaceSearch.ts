import { markTerms } from '../marks'
import { sourcesOf } from '../zettel/references'
import type { Flashcard } from '../recall/types'
import type { Bookmark } from '../reader/Bookmarks'
import type { Board, Book, Highlight, Library, Note } from '../types'
import { mapMatch, type MapField, type MapMatch } from '../maps/search'

export type Scope =
  'all' | 'action' | 'note' | 'card' | 'book' | 'bookmark' | 'highlight' | 'board' | 'map'
export type SearchAction = { label: string; detail?: string; aliases?: string[] }
export type BoardHit = { kind: 'board'; item: Board; match?: MapMatch; studio?: boolean }
export type Hit =
  | { kind: 'note'; item: Note }
  | { kind: 'card'; item: Flashcard }
  | { kind: 'book'; item: Book }
  | { kind: 'bookmark'; item: Bookmark; book: Book }
  | { kind: 'highlight'; item: Highlight; book: Book }
  | BoardHit
  | { kind: 'action'; index: number }

type Snapshot = Pick<Library, 'notes' | 'cards' | 'boards' | 'books' | 'highlights'>
type Field = [keyof typeof phraseRank, string | undefined, MapField?, string?]
type NoteHit = Extract<Hit, { kind: 'note' }>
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
const phraseRank = { title: 3, context: 5, book: 5, note: 5, text: 7 }

// Index only as far as a citation needs. A cancelled lookup leaves a valid
// prefix for its successor, including when a referenced item is missing.
function lookup<T extends { id: string }>(read: () => T[]) {
  const index = new Map<string, T>()
  let next = 0
  return function* find(id: string) {
    const found = index.get(id)
    if (found) return found
    const items = read()
    while (next < items.length) {
      const item = items[next++]
      const key = item.id
      index.set(key, item)
      if (key === id) return item
      if (next % 128 === 0) yield
    }
    return index.get(id)
  }
}

// Most queries have few matching notes. For a broad match, keep even the
// ordering work interruptible. Stable runs and a left-first merge preserve
// the original order of notes with identical timestamps.
function* newestFirst(hits: NoteHit[]) {
  const compare = (a: NoteHit, b: NoteHit) => b.item.updated - a.item.updated
  const run = 512
  if (hits.length <= run) return hits.sort(compare)
  let inOrder = true
  for (let start = 0; start < hits.length; start += run) {
    const part = hits.slice(start, start + run).sort(compare)
    if (start && compare(hits[start - 1], part[0]) > 0) inOrder = false
    for (let i = 0; i < part.length; i++) hits[start + i] = part[i]
    yield
  }
  if (inOrder) return hits
  let merged = new Array<NoteHit>(hits.length)
  for (let width = run; width < hits.length; width *= 2) {
    for (let start = 0; start < hits.length; start += width * 2) {
      const middle = Math.min(start + width, hits.length)
      const end = Math.min(middle + width, hits.length)
      let left = start
      let right = middle
      for (let i = start; i < end; i++) {
        const takeLeft = left < middle && (right === end || compare(hits[left], hits[right]) <= 0)
        merged[i] = takeLeft ? hits[left++] : hits[right++]
        if ((i + 1) % 1024 === 0) yield
      }
    }
    ;[hits, merged] = [merged, hits]
  }
  return hits
}

export function prepareSearch(data: Snapshot) {
  const note = lookup(() => data.notes)
  const book = lookup(() => data.books)
  let ordered: NoteHit[] | undefined

  function* records(scope: Scope): Generator<Hit | void> {
    if (scope === 'all' || scope === 'note') {
      if (ordered) yield* ordered
      else for (const item of data.notes) yield { kind: 'note', item }
    }
    if (scope === 'all' || scope === 'card') for (const item of data.cards) yield { kind: 'card', item }
    if (scope === 'all' || scope === 'book' || scope === 'bookmark') {
      let empty = 0
      for (const book of data.books) {
        if (scope !== 'bookmark') yield { kind: 'book', item: book }
        if (scope === 'book') continue
        const places = book.bookmarks
        if (places?.length) {
          for (const item of places) yield { kind: 'bookmark', item, book }
        } else if (scope === 'bookmark' && ++empty % 128 === 0) yield
      }
    }
    if (scope === 'all' || scope === 'highlight') {
      let missing = 0
      for (const item of data.highlights) {
        if (
          item.hidden ||
          (scope === 'all' && item.entryId && (yield* note(item.entryId))?.role === 'reference')
        ) {
          if (++missing % 128 === 0) yield
          continue
        }
        const source = yield* book(item.bookId)
        if (source) yield { kind: 'highlight', item, book: source }
        else if (++missing % 128 === 0) yield
      }
    }
    if (scope === 'all' || scope === 'board' || scope === 'map') {
      let skipped = 0
      for (const board of data.boards ?? []) {
        if (scope === 'map' && !board.structure) {
          if (++skipped % 128 === 0) yield
          continue
        }
        // In blind recall even the existence of a matching memo is a clue.
        const { id, title, created, updated, hidden } = board
        const item = hidden ? { id, title, created, updated, hidden, draft: '', items: [] } : board
        yield { kind: 'board', item }
      }
    }
  }

  // Extending the normalized phrase can only narrow its word matches. Keep
  // one complete, small result set in original scan order. Actions can change
  // between calls and are always read from the current list.
  let previous: { scope: Scope; phrase: string; hits: Hit[] } | undefined
  function* candidates(
    scope: Scope,
    subset: Hit[] | undefined,
    actions: SearchAction[],
  ): Generator<Hit | void> {
    if (subset) yield* subset
    else yield* records(scope)
    if (scope === 'all' || scope === 'action')
      for (let index = 0; index < actions.length; index++) yield { kind: 'action', index }
  }

  // Visit cheap, meaningful fields first, keeping passages and answers lazy.
  function* fields(hit: Hit, actions: SearchAction[], scope: Scope): Generator<Field | void> {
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
      if (item.address) yield ['title', item.address]
      for (const tag of item.tags) yield ['context', '#' + tag]
      if (item.question) yield ['context', item.question]
      for (const source of sourcesOf(item)) yield ['book', source.bookId]
      for (const link of item.descriptions ?? []) yield ['context', link.label]
      yield ['text', item.body]
      for (const source of sourcesOf(item)) yield ['text', source.quote]
      for (const link of item.descriptions ?? []) yield ['text', link.reason]
    } else if (kind === 'card') {
      yield ['title', item.front]
      yield ['context', item.deck]
      if (item.noteId) yield ['note', item.noteId]
      if (item.source) yield ['book', item.source.bookId]
      if (item.figure) {
        yield ['context', item.figure.cue]
        yield ['context', item.figure.description]
      }
      yield ['text', item.back]
      if (item.source) yield ['text', item.source.quote]
    } else if (kind === 'board') {
      yield ['title', item.title]
      if (item.hidden) return
      if (item.structure) {
        yield ['context', item.structure.premise, 'premise']
        for (const { noteId, reason } of item.structure.steps) {
          yield ['note', noteId, 'member', noteId]
          if (reason) yield ['context', reason, 'reason', noteId]
        }
        // Keep the Maps index's topic lookup. The broader scopes already
        // return tagged notes, and also search the Studio draft and evidence.
        if (scope === 'map') {
          for (const { noteId } of item.structure.steps) {
            const member = yield* note(noteId)
            for (const tag of member?.tags ?? []) yield ['context', '#' + tag, 'topic', noteId]
          }
          return
        }
      }
      for (const pin of item.items) {
        yield ['context', pin.title]
        if (pin.noteId) yield ['note', pin.noteId]
        if (pin.source) yield ['book', pin.source.bookId]
      }
      yield ['text', item.draft]
      for (const pin of item.items) {
        yield ['text', pin.memo]
        yield ['text', pin.source?.quote]
      }
    } else {
      const book = hit.kind === 'book' ? hit.item : hit.book
      if (kind === 'bookmark') {
        yield ['title', item.label || 'Saved position']
        // A title or shelf search in All shouldn't list every place in a book.
        if (scope !== 'bookmark') return
      } else if (kind === 'highlight') {
        yield ['title', item.quote]
        yield ['context', markTerms(item).join(' ')]
      }
      yield [kind === 'book' ? 'title' : 'context', book.title]
      yield ['context', book.author]
      yield ['context', book.format]
      for (const shelf of book.shelves ?? []) yield ['context', shelf]
    }
  }

  return function* search(scope: Scope, term: string, actions: SearchAction[]): Generator<void, Hit[]> {
    const phrase = fold(term).trim()
    const results: Hit[] = []
    // Browsing bookmarks needs only stored order. Avoid building a second
    // result list or scoring fields for thousands of positions.
    if (scope === 'bookmark' && !phrase) {
      for (const hit of records(scope)) {
        if (hit) results.push(hit)
        if (!hit || results.length % 512 === 0) yield
      }
      return results
    }
    const words = [...new Set(phrase.split(' '))]
    const multiword = phrase.includes(' ')
    const seen = new Uint32Array(words.length)
    const ranks = Array.from({ length: 9 }, () => new Map<Hit['kind'], Hit[]>())
    let matches: Hit[] | undefined = phrase && scope !== 'action' ? [] : undefined
    const subset =
      previous?.scope === scope && phrase.startsWith(previous.phrase) ? previous.hits : undefined
    // A subset or a suspended scan can predate a cached full-library ordering.
    const needsOrder = !ordered || !!subset
    let serial = 0
    let budget = 0
    let fieldsRead = 0
    for (const hit of candidates(scope, subset, actions)) {
      if (!hit) {
        yield
        continue
      }
      if (serial && serial % 40 === 0) {
        yield
        budget = 0
      }
      serial++
      let missing = words.length
      let best = phrase ? Infinity : 0
      let match: MapMatch | undefined
      let studio = false
      if (phrase)
        for (const entry of fields(hit, actions, scope)) {
          // A single map can have hundreds of short or missing members,
          // never reaching the byte budget while resolving all those IDs.
          if (!entry || ++fieldsRead % 128 === 0) yield
          if (!entry) continue
          const [group, raw, mapField, memberId] = entry
          const rank = phraseRank[group]
          if (group !== 'title' && best <= rank) break
          if (!raw) continue
          const field =
            group === 'book'
              ? (yield* book(raw))?.title
              : group === 'note'
                ? (yield* note(raw))?.title
                : raw
          if (!field) continue
          const value = field.trim()
          const before = best
          let found = 0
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
              if (mapField) found = start - tail.length + at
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
                const wordAt = text.indexOf(words[i])
                if (wordAt < 0) continue
                seen[i] = serial
                if (!--missing) {
                  best = Math.min(best, rank + 1)
                  if (mapField) found = start - tail.length + wordAt
                }
              }
            }
            if (end === value.length) break
            // A phrase may cross chunks inside one field, never between fields.
            const keep = Math.min(text.length, phrase.length - 1)
            offset += text.length - keep
            tail = text.slice(text.length - keep)
            start = end
          }
          if (hit.kind === 'board' && best < before) {
            if (group !== 'title' && hit.item.structure) {
              match = mapField ? mapMatch(mapField, memberId, value, found) : undefined
              studio = !mapField
            }
            // No more aliases for a board title. Don't resolve unrelated
            // members or tags after a definitive match.
            if (best <= phraseRank.context) break
          }
        }
      if (!Number.isFinite(best)) continue
      if (matches && hit.kind !== 'action') {
        if (matches.length < 2048) matches.push(hit)
        else matches = undefined
      }
      // Cache unannotated candidates above. A longer query can select a
      // different step, and an interrupted scan must not change prior hits.
      const result =
        hit.kind === 'board' && (match || studio)
          ? { ...hit, ...(match ? { match } : { studio: true }) }
          : hit
      const tier = ranks[best]
      const bucket = tier.get(hit.kind)
      if (bucket) bucket.push(result)
      else tier.set(hit.kind, [result])
    }

    // Preserve source order within each type and alternate equally ranked
    // types. A crowded notebook cannot consume the first page of every tier.
    for (const tier of ranks) {
      const group = tier.get('note') as NoteHit[] | undefined
      if (needsOrder && group) {
        const sorted = yield* newestFirst(group)
        tier.set('note', sorted)
        if (sorted.length === data.notes.length) ordered = sorted
      }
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
