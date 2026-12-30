import { isMain } from '../zettel/branches'
import { sourcesOf } from '../zettel/references'
import type { Note } from '../types'

// Compare literal text and the existing graph only. The score orders
// candidates. The UI shows the evidence, never an inferred probability.
type Network = {
  byId: Map<string, Note>
  adjacent: Map<string, Set<string>>
}
export type Suggestion = {
  n: Note
  shared: string[]
  score: number
  // "from" means the starting note names this option, "to" the reverse.
  mention?: 'from' | 'to' | 'both'
  via?: Note
  topic?: string
  cross: boolean
  semantic?: boolean
}
export type SuggestionMode = 'top' | 'all' | 'reflection'
export type Filter = 'suggestions' | 'mentions' | 'across' | 'path' | 'all'
const common = new Set(
  'about after also been before being between both chapter check could does each even example find first found from have here however idea ideas into just know like make many might more most much must need next note notes only other over page part read same second should some such than that their them then there these they this those through under used using very well what when where which while will with without would your'.split(
    ' ',
  ),
)
const word = /[\p{L}\p{M}\p{N}]/u
const eastAsian = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
const clean = (s: string) => s.normalize('NFKC').replace(/\s+/gu, ' ').trim()
const fold = (s: string) => clean(s).toLowerCase()
export const textLimit = 24576
const wordLimit = 8192

/** Check whole words without treating punctuation in a title as a pattern.
 * Scripts with no space separator can have their titles embedded in prose. */
function find(text: string, key: string) {
  if (!key || key.length < 2 || key.length > text.length) return -1
  for (let pos = text.indexOf(key); pos >= 0; pos = text.indexOf(key, pos + 1)) {
    const end = pos + key.length
    const left = pos && word.test(text[pos - 1]) && word.test(key[0]) && !eastAsian.test(key[0])
    const right =
      end < text.length && word.test(text[end]) && word.test(key.at(-1)!) && !eastAsian.test(key.at(-1)!)
    if (!left && !right) return pos
  }
  return -1
}
const read = (n: Note) => clean(n.body.slice(0, textLimit))
// Apply one scan budget across the citations. Avoid recognizing a title
// from two unrelated fragments on either side of a passage boundary.
export function boundedQuotes(note: Note) {
  let text = ''
  for (const source of sourcesOf(note)) {
    if (!source.quote) continue
    if (text) text += ' … '
    text += source.quote.slice(0, textLimit)
    if (text.length >= textLimit) return text.slice(0, textLimit)
  }
  return text
}
let segmenter: Intl.Segmenter | undefined
function words(text: string) {
  const picked = new Set<string>()
  function add(w: string) {
    if (w.length <= 56 && !common.has(w) && (w.length >= 4 || (eastAsian.test(w) && w.length >= 2)))
      picked.add(w)
  }
  if (eastAsian.test(text) && typeof Intl.Segmenter === 'function') {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' })
    for (const part of segmenter.segment(text)) if (part.isWordLike) add(part.segment)
  } else {
    for (const m of text.matchAll(/[\p{L}][\p{L}\p{M}\p{N}]{3,}/gu)) add(m[0])
  }
  return picked
}
function summarize(n: Note) {
  const title = fold(n.title)
  const body = read(n).toLowerCase()
  const citation = fold(boundedQuotes(n))
  const terms = words((title + ' ' + body + ' ' + citation).slice(0, wordLimit))
  return { title, body, citation, terms }
}
type Summary = ReturnType<typeof summarize>
const cache = new WeakMap<Note, Summary>()
function summary(n: Note) {
  const hit = cache.get(n)
  if (hit) return hit
  const next = summarize(n)
  // Retain small summaries across selections. Long imports are scanned
  // on demand so the index does not duplicate an entire library in memory.
  if (next.body.length + next.citation.length <= 2400 && next.terms.size < 160) cache.set(n, next)
  return next
}
function mentions(a: Summary, b: Summary) {
  return find(a.body, b.title) >= 0 || find(a.citation, b.title) >= 0
}
const noLinks = new Set<string>()
function sharedNeighbor(net: Network, a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return
  const [small, big] = a.size < b.size ? [a, b] : [b, a]
  let choice: Note | undefined
  let degree = Infinity
  for (const id of small) {
    if (!big.has(id) || !net.byId.has(id) || !isMain(net.byId.get(id)!)) continue
    const neighbors = net.adjacent.get(id)?.size ?? 0
    // A mutual neighbor that connects only these two notes is a more
    // specific clue than a large index page.
    if (neighbors < degree) {
      choice = net.byId.get(id)
      degree = neighbors
      if (degree === 2) break
    }
  }
  return choice
}
function hasClue(hit: Suggestion) {
  // Matching one common word is seldom a useful lead. Keep a single
  // term if it is distinctive in this collection.
  return (
    !!hit.mention ||
    hit.shared.length > 1 ||
    (hit.shared.length === 1 && hit.shared[0].length >= 5 && hit.score >= 4)
  )
}

export function* rank(
  note: Note,
  notes: Note[],
  net: Network,
  mode: SuggestionMode = 'top',
): Generator<void, Suggestion[]> {
  // The worker and synchronous fallback rank the same eligible population.
  // Captures must not contribute to word frequencies or shared neighbors.
  notes = notes.filter(isMain)
  const all = mode === 'all'
  const selected = summary(note)
  const direct = net.adjacent.get(note.id) ?? noLinks
  const tags = new Set(note.tags.map(fold))
  const freq = new Map<string, number>()
  const choices: Suggestion[] = []
  for (let i = 0; i < notes.length; i++) {
    if (i && i % 32 === 0) yield
    const n = notes[i]
    if (n.id === note.id) continue
    const s = summary(n)
    const [small, large] =
      s.terms.size < selected.terms.size ? [s.terms, selected.terms] : [selected.terms, s.terms]
    const shared: string[] = []
    for (const t of small) {
      if (!large.has(t)) continue
      freq.set(t, (freq.get(t) ?? 1) + 1)
      // Bound pairwise evidence when comparing many nearly identical pages.
      if (shared.length < 32) shared.push(t)
    }
    if (direct.has(n.id)) continue
    const from = mentions(selected, s)
    const to = mentions(s, selected)
    const mention = from && to ? 'both' : from ? 'from' : to ? 'to' : undefined
    const topic = n.tags.find((t) => tags.has(fold(t)))
    const cross = Boolean(!topic && tags.size && n.tags.length)
    const via = sharedNeighbor(net, direct, net.adjacent.get(n.id) ?? noLinks)
    if (all || mention || shared.length || via || topic)
      choices.push({ n, shared, mention, topic, cross, via, score: 0 })
  }
  const count = (w: string) => freq.get(w) ?? 1
  for (let i = 0; i < choices.length; i++) {
    if (i && i % 128 === 0) yield
    const hit = choices[i]
    hit.shared = hit.shared
      .filter((w) => notes.length < 12 || count(w) < notes.length * 0.65)
      .sort((a, b) => count(a) - count(b) || b.length - a.length)
      .slice(0, 3)
    const language = hit.shared.reduce(
      (sum, w) => sum + 1 + Math.min(6, Math.log2(notes.length / count(w))),
      0,
    )
    const mutual = hit.via ? 2 + 10 / Math.sqrt(net.adjacent.get(hit.via.id)?.size ?? 2) : 0
    hit.score =
      (hit.mention ? 100 : 0) +
      (hit.mention === 'both' ? 10 : 0) +
      language +
      mutual +
      (hit.topic ? 1 : 0)
  }
  const ranked = (
    all ? choices : choices.filter((x) => (mode === 'reflection' ? hasClue(x) : x.score))
  ).sort((a, b) => b.score - a.score || b.n.updated - a.n.updated)
  return all ? ranked : ranked.slice(0, 3)
}

export function visible(list: Suggestion[], filter: Filter, query: string) {
  const key = fold(query)
  return list.filter((h) => {
    if (
      (filter === 'suggestions' && !h.score) ||
      (filter === 'mentions' && !h.mention) ||
      (filter === 'across' && !h.cross) ||
      (filter === 'path' && !h.via)
    )
      return false
    if (!key) return true
    const { n } = h
    return (
      fold(n.title).includes(key) ||
      fold(n.address ?? '').includes(key) ||
      n.tags.some((t) => fold(t).includes(key)) ||
      fold(n.body).includes(key) ||
      sourcesOf(n).some((s) => fold(s.quote).includes(key))
    )
  })
}

// Retain the learner's capitalization and show a short, inspectable quote.
// A source excerpt and the learner’s own words must remain distinguishable.
export function excerpt(note: Note, keys: string[], query = '', width = 280) {
  const search = fold(query)
  // Explicit list searches cover full text, including material beyond
  // the bounded automatic scan. Show the line which matched that search.
  const fields = [
    { kind: 'Note', text: search ? clean(note.body) : read(note), source: undefined },
    ...sourcesOf(note).map((source) => ({
      kind: 'Source passage',
      text: clean(search ? source.quote : source.quote.slice(0, textLimit)),
      source,
    })),
  ]
  for (const key of [search, ...keys.map(fold)]) {
    if (!key) continue
    for (const { kind, text, source } of fields) {
      const lowered = text.toLowerCase()
      const start = key === search ? lowered.indexOf(key) : find(lowered, key)
      if (start < 0) continue
      // Case mapping can expand a code point, for example capital dotted I.
      if (text.length !== lowered.length && text.slice(start, start + key.length).toLowerCase() !== key)
        continue
      const end = start + key.length
      const cut = Math.max(0, start - Math.floor(width * 0.35))
      const boundary = text.lastIndexOf(' ', cut - 1)
      const left = cut < 40 ? 0 : cut - boundary <= 32 ? boundary + 1 : cut
      const right = finishAt(text, Math.max(end, left + width))
      return {
        kind,
        source,
        before: (left ? '…' : '') + text.slice(left, start),
        match: text.slice(start, end),
        after: text.slice(end, right) + (right < text.length ? '…' : ''),
      }
    }
  }
  const { kind, text, source } = fields.find((f) => f.text) ?? fields[0]
  const end = finishAt(text, width)
  return {
    kind,
    source,
    before: text.slice(0, end) + (text.length > end ? '…' : ''),
    match: '',
    after: '',
  }
}
function finishAt(text: string, cut: number) {
  const next = text.indexOf(' ', cut)
  if (text.length <= cut + 24) return text.length
  return next >= cut && next < cut + 30 ? next : cut
}

export function clue(hit: Suggestion) {
  if (hit.mention) return hit.mention === 'both' ? 'Mutual mentions' : 'Title mention'
  if (hit.via) return 'Via ' + hit.via.title
  if (hit.shared.length) return hit.shared.slice(0, 2).join(' · ')
  return hit.topic ? 'Tag · ' + hit.topic : hit.semantic ? 'Similar language' : 'No shared clues'
}
