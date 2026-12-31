import { strToU8, zipSync } from 'fflate'
import { sameContent, sameSource } from './versions'
import type { Flashcard } from './recall/types'
import { exampleBoard } from './studio/sample'
import { createCard } from './recall/create'
import type { Board, Book, Library, Note } from './types'

type Lesson = [
  heading: string,
  claim: string,
  example: string,
  question: string,
  answer: string,
  links: number[],
]
const lessons: Lesson[] = [
  [
    'Retrieval practice',
    'Trying to produce an answer after reading can improve later recall.',
    'Close a book you have just read. Describe the argument on a blank sheet, then reopen the book and look for the first point where your account diverged. The effort of reconstructing the argument gives you practice doing the very thing a later exam might demand. Checking the text helps stop a plausible mistake from becoming your new story.',
    'What should you do between reading a passage and checking it again?',
    'Reconstruct its meaning from memory. Then compare it with the source and correct any errors.',
    [1, 3, 5, 10],
  ],
  [
    'The spacing effect',
    'Spreading practice over time often improves delayed recall compared with one concentrated session.',
    'Two walks through a new neighborhood on separate days require you to find your way twice. When the second walk follows immediately, the first route might still be in mind. The best gap depends on how long you hope to remember. Too long a gap can leave you with little to retrieve.',
    'How would you distribute three practice attempts for a test next month?',
    'Space them over several days or weeks, revisiting difficult items sooner.',
    [0, 6, 12],
  ],
  [
    'Retrieval cues',
    'A useful cue narrows the search for a memory without supplying the answer.',
    'Imagine a drawer full of keys. A tag reading “key” does little work. “The small brass one for the garden gate” does more. A distinct question can serve the same function, especially if it brings back the setting in which the idea made sense. Later, vary the question to see whether you can use the idea elsewhere.',
    'Why is a distinctive cue more helpful than a very general one?',
    'It activates fewer competing possibilities and points toward the intended memory.',
    [0, 10, 13],
  ],
  [
    'Fluency and familiarity',
    'The ease of recognizing a sentence can mislead you about your ability to explain it.',
    'A musician following a score may feel secure until the score disappears. Likewise, a paragraph can feel obvious while it is on the page. Before moving on, predict how much you could explain tomorrow. Tomorrow, test that prediction without looking. A gap between prediction and performance is useful information.',
    'How can you check whether familiarity has misled you?',
    'Hide the material and try to explain it after a delay. Check against the original.',
    [0, 11],
  ],
  [
    'Interleaved practice',
    'Mixing similar problem types can help you learn how to choose between methods.',
    'A page headed “area of a triangle” has already made a decision for you. A mixture of shapes asks you to identify the relevant features and select a rule. Learn enough about each method to get started before mixing them. Benefits vary with the task and the kinds of distinctions involved.',
    'What decision does a mixed problem set ask you to make?',
    'Which method applies, based on the features of this particular problem.',
    [1, 9, 13],
  ],
  [
    'Feedback loops',
    'In a feedback loop, the result of an action influences what happens next.',
    'Stand beside a pond at the end of winter. As ice melts, darker water absorbs more sunlight. Extra warmth can melt more ice. Draw the arrows from ice loss to absorption to warming and back to ice loss. The last arrow makes the story a loop. A reinforcing loop amplifies change in either direction.',
    'What makes the melting ice example a reinforcing loop?',
    'Less ice exposes darker water. Greater absorption warms the water and promotes further melting.',
    [6, 7, 8],
  ],
  [
    'Delays in a system',
    'A delayed response can lead to overcorrection.',
    'Water a dry plant and check the surface immediately. If the water has yet to spread, the soil may still look dry. Repeatedly adding more water before the first dose has moved through the pot can flood the roots. Draw the delay on the arrow between your intervention and what you can observe.',
    'Why can a delayed response cause overshoot?',
    'You keep intervening before you see the full effect of the earlier interventions.',
    [5, 7],
  ],
  [
    'Dynamic equilibrium',
    'A stock can remain constant while material continues to flow through it.',
    'Watch a tide pool fed by a trickle from the rocks. As much water leaks out as enters, leaving the level steady. A snapshot tells you how much is there, but says little about turnover. To distinguish a sealed pool from a flowing one you would need an observation of movement.',
    'What must be true if a stock stays constant while flows continue?',
    'The total inflow equals the total outflow over the interval.',
    [5, 8],
  ],
  [
    'Resilience and diversity',
    'Different responses to disturbance can help sustain a shared ecological function.',
    'Two pollinator species visit the same orchard. One works on cold mornings and the other on hot afternoons. A heat wave may reduce the activity of one while the other continues visiting flowers. Count species, but also ask which stresses affect each of them and whether they perform the same job.',
    'How could two pollinators make an orchard more resilient to heat?',
    'If one tolerates heat better, it can continue pollinating as the other becomes less active.',
    [7, 9],
  ],
  [
    'Choosing a boundary',
    'What counts as an external influence depends on where you draw the boundary of a system.',
    'For a study of water in one pond, rainfall may simply appear as an input. For a regional model of the water cycle, evaporation and precipitation can both be internal processes. State the question before drawing a boundary. Expand the diagram when an important cause seems to come from nowhere.',
    'How might rainfall change roles between a pond model and a regional model?',
    'It may be an external input for the pond and part of an internal cycle for the region.',
    [5, 14],
  ],
  [
    'Working memory',
    'Only a limited amount of unfamiliar information can be kept actively available at once.',
    'Try to plan a route while holding a long order number in mind. Write down the number and the route becomes easier to consider. The paper holds one piece of the problem steady. Choose which details to put on the page and which relationships you want to rehearse mentally.',
    'Why might writing down intermediate results help with a complex task?',
    'It reduces the amount you must keep active at the same time.',
    [11, 12, 13],
  ],
  [
    'The cost of switching',
    'Switching tasks can slow the next response even when you know a switch is coming.',
    'Read the numbers from one to ten, then the letters from A to J. Now alternate one, A, two, B and so on. Each switch requires the relevant rule to be ready again. If a message interrupts a difficult proof, marking the next step before leaving can give you a place to resume.',
    'What is one way to make it easier to resume interrupted work?',
    'Leave a short cue describing the next step before switching away.',
    [10, 14],
  ],
  [
    'Selective attention',
    'Selecting one stream of information leaves less opportunity to process others.',
    'Listen for the bass line in a busy piece of music, then follow only the drums. The sound entering your ears may stay the same while your experience changes. Before opening a difficult chapter, write one question to guide your attention, then return for a second pass with a different question.',
    '',
    '',
    [10, 14],
  ],
  [
    'Chunking',
    'Several elements can become one meaningful unit when you know how they fit together.',
    'An experienced chess player can see a familiar formation where a beginner sees separate pieces. The advantage relies on structured knowledge. Scatter the pieces randomly and many useful patterns disappear. A good chunk gives you a way to reconstruct its parts, much like a familiar street name brings back a row of shops.',
    '',
    '',
    [2, 10],
  ],
  [
    'A question before reading',
    'A question gives a reading session a reason to end.',
    'Suppose you want to understand why a plant has wilted. You might read until you can name two explanations and one observation that would distinguish them. Close the page and try that task. If you cannot do it, the missing observation gives you a more precise question for the next pass.',
    '',
    '',
    [0, 12, 9],
  ],
]
// Example zettels model paraphrasing and application, keeping the actual
// quoted sentence in the citation rather than copying it into the note.
const examples = [
  'What does a closed book change? It makes me rebuild the argument instead of following the writer’s steps. I can rehearse that skill even with a paragraph I think I know.\n\nMy answer also starts a feedback loop. A missed step tells me exactly where to read again.',
  'A second attempt needs enough distance from the first to feel like a fresh problem. Schedule a later check and test whether the idea still comes back without the context of the chapter.\n\nA gap that works for next Friday may be too short for next term.',
  'A useful question is a partial address. “What happened?” leaves too many possibilities. “Which force kept the satellite from moving in a straight line?” narrows the search without giving away gravity.',
  'A diagram can feel obvious because the author has already arranged every part for me. Cover the diagram and try drawing it from a blank page. The first missing arrow is my next question.',
  'If I already know which formula to use, part of the problem is solved for me. Mixing methods forces me to notice the feature that distinguishes one problem from its neighbor.',
  'Feedback begins when the result of an action changes the next action. In a study session, the answer I missed changes what I choose to revisit.\n\nA loop can amplify a change or counter it. Trace the effect of one small increase all the way around.',
  'When a thermostat reacts slowly, turning it up again can make the room too hot. The system was already responding. I just could not see it yet.',
  'A pond can look perfectly still while water enters and leaves at equal rates. To estimate turnover I need a measurement of flow as well as the water level.',
  'If two pollinators respond differently to heat, they can cover for one another during a heat wave. The relevant diversity is in how they respond to the disturbance.',
  'A pond model treats rainfall as an input. Draw a boundary around a whole region and the same rain becomes one step in the water cycle. My question determines which arrows belong inside the diagram.',
  'Writing down a subtotal lets me think about the next step without rehearsing a string of digits. The paper takes over a storage job, leaving room to reason about relationships.',
  'A message interrupts twice. It takes attention away, then I have to reconstruct the task I left. A one-line reminder of my next move gives me a cue for re-entry.',
  'Follow the drums through a song, then the bass. The sound is the same, but the question I bring to it determines what I notice.',
  'A familiar pattern can be held as a unit. A chess player sees a formation and a beginner sees pieces. Scramble the board and that advantage shrinks.',
  'A question provides a stopping rule. If I can name two explanations for a wilted plant and a test that distinguishes them, this pass through the chapter has done its job.',
]
const titles = ['The Art of Memory', 'Living Systems', 'The Focused Mind']
const decks = ['Memory', 'Systems', 'Attention']
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
function epubBytes(book: Book, i: number, mtime?: Date) {
  const files: Record<string, Uint8Array> = { mimetype: strToU8('application/epub+zip') }
  files['META-INF/container.xml'] = strToU8(
    '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  )
  const list = lessons.slice(5 * i, 5 * i + 5)
  const html = (title: string, body: string) =>
    strToU8(
      `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><title>${esc(title)}</title></head><body>${body}</body></html>`,
    )
  list.forEach(([heading, claim, example, q], j) => {
    files[j + '.xhtml'] = html(
      heading,
      `<h1>${esc(heading)}</h1><p>${esc(claim)}</p><p>${esc(example)}</p><h2>Try it from memory</h2><p>${esc(q || 'What is a different example that would show the same principle?')}</p><p>Close the chapter and explain it in your own words. Reopen the text to check your account and save one connection to an earlier idea.</p>`,
    )
  })
  files['nav.xhtml'] = html(
    'Contents',
    '<nav epub:type="toc"><ol>' +
      list.map(([h], j) => `<li><a href="${j}.xhtml">${esc(h)}</a></li>`).join('') +
      '</ol></nav>',
  )
  files['book.opf'] = strToU8(
    `<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">lumen-${i}</dc:identifier><dc:title>${book.title}</dc:title><dc:creator>${book.author}</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest><item id="toc" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>${list.map((_, j) => `<item id="c${j}" href="${j}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${list.map((_, j) => `<itemref idref="c${j}"/>`).join('')}</spine></package>`,
  )
  return new Uint8Array(zipSync(files, { level: 0, mtime }))
}
export const blank = (): Library => ({
  books: [],
  notes: [],
  cards: [],
  highlights: [],
  logs: [],
  positions: {},
})

function records(t: number) {
  const books: Book[] = titles.map((title, i) => ({
    id: 'guide-' + i,
    title,
    author: 'Lumen Editions',
    format: 'epub',
    pages: 5,
    page: [4, 2, 3][i],
    fraction: 0,
    updated: t - i * 3600000,
    cover: '/cover-' + i + '.webp',
  }))
  const notes: Note[] = lessons.map(([title, quote, , , , links], i) => {
    const group = Math.floor(i / 5)
    return {
      id: 'idea-' + i,
      title,
      body: examples[i],
      tags: [decks[group].toLowerCase()],
      links: links.map((j) => 'idea-' + j),
      created: t - 86400000 * (i + 2),
      updated:
        t -
        60000 * [9, 160, 3200, 5678, 8888, 48, 800, 4000, 5000, 8500, 118, 3000, 4000, 6000, 7000][i],
      source: { bookId: books[group].id, page: (i % 5) + 1, quote },
    }
  })
  notes[0].descriptions = [
    {
      to: 'idea-1',
      label: 'pairs with',
      reason: 'Retrieval is the action. Spacing sets the time between attempts.',
    },
    {
      to: 'idea-3',
      label: 'can expose',
      reason: 'A familiar explanation may be hard to produce unaided.',
    },
  ]
  notes[5].descriptions = [
    {
      to: 'idea-6',
      label: 'can include',
      reason: 'When feedback arrives late, an adjustment may overshoot its goal.',
    },
  ]
  const cards = notes.slice(0, 12).map((n, i) =>
    createCard(
      {
        id: 'sample-' + i,
        deck: decks[Math.floor(i / 5)],
        front: lessons[i][3],
        back: lessons[i][4],
        noteId: n.id,
        source: n.source,
      },
      t - 1000,
    ),
  )
  return { ...blank(), books, notes, cards, boards: [exampleBoard(t)] }
}

export function seed() {
  const data = records(Date.now())
  return {
    data,
    files: Object.fromEntries(
      data.books.map((b, i) => [b.id, new Blob([epubBytes(b, i)], { type: 'application/epub+zip' })]),
    ),
  }
}

// Archives can use any valid ID. Compare against the actual starter material,
// ignoring reading position, timestamps and scheduling. Status badges use
// metadata. Settings separately checks guide files before offering removal.
const originals = records(0)
const notes = new Map(originals.notes.map((n) => [n.id, n]))
const books = new Map(originals.books.map((b) => [b.id, b]))
const cards = new Map(originals.cards.map((c) => [c.id, c]))
const board = originals.boards[0]

// A second copy may need a free ID or title on import. Accept only the
// disambiguators emitted by addExamples, still requiring matching content.
const originalId = (id: string) =>
  id.startsWith('lumen-example-') ? id.replace(/^lumen-example-[1-9]\d*-/, '') : id
const starterTitle = (title: string, original: string) =>
  title === original ||
  (title.startsWith(original) && /^(?: \(example\))+$/.test(title.slice(original.length)))
type Resolve = (id: string) => string

function noteReferences(n: Note, resolve: Resolve): Note {
  return {
    ...n,
    links: n.links.map(resolve),
    descriptions: n.descriptions?.map((d) => ({ ...d, to: resolve(d.to) })),
    source: n.source && { ...n.source, bookId: resolve(n.source.bookId) },
  }
}

function cardReferences(c: Flashcard, resolve: Resolve): Flashcard {
  return {
    ...c,
    noteId: c.noteId && resolve(c.noteId),
    source: c.source && { ...c.source, bookId: resolve(c.source.bookId) },
  }
}

export function starterNote(n: Note) {
  const original = notes.get(originalId(n.id))
  return (
    !!original &&
    !n.pinned &&
    n.role === undefined &&
    n.filed === undefined &&
    starterTitle(n.title, original.title) &&
    sameContent(original, { ...noteReferences(n, originalId), title: original.title })
  )
}

export function starterGuide(b: Book) {
  const original = books.get(originalId(b.id))
  return (
    !!original &&
    starterTitle(b.title, original.title) &&
    b.author === original.author &&
    b.format === original.format &&
    b.pages === original.pages &&
    b.cover === original.cover
  )
}

// ZIP local and central headers date each file at creation. Generate
// two trusted copies whose four DOS timestamp bytes all differ. Only
// positions that change between these templates may vary on disk. Never
// read offsets from the stored file, decompress it or load oversized bytes.
export async function sameGuideFile(book: Book, file: Blob) {
  const original = books.get(originalId(book.id))
  if (!original) return false
  const index = originals.books.indexOf(original)
  const expected = epubBytes(original, index, new Date(2000, 0, 1, 0, 0, 0))
  if (file.size !== expected.length) return false
  const later = epubBytes(original, index, new Date(2030, 11, 31, 23, 59, 58))
  const actual = new Uint8Array(await file.arrayBuffer())
  return (
    actual.length === expected.length &&
    later.length === expected.length &&
    expected.every((byte, i) => byte !== later[i] || byte === actual[i])
  )
}

export function starterCard(c: Flashcard) {
  const original = cards.get(originalId(c.id))
  if (!original || c.figure || c.flagged || c.suspended) return false
  const normalized = cardReferences(c, originalId)
  return (
    c.front === original.front &&
    c.back === original.back &&
    c.deck === original.deck &&
    normalized.noteId === original.noteId &&
    sameSource(normalized.source, original.source)
  )
}

export function starterBoard(b: Board) {
  if (originalId(b.id) !== board.id) return false
  const { id: _id, created: _created, updated: _updated, title, draft, items, ...work } = b
  return (
    starterTitle(title, board.title) &&
    draft === '' &&
    Object.values(work).every((value) => value === undefined) &&
    items.length === board.items.length &&
    items.every((item, i) => {
      const expected = board.items[i]
      return (
        item.id === expected.id &&
        item.lane === expected.lane &&
        item.title === expected.title &&
        item.memo === expected.memo &&
        !item.source &&
        (item.noteId && originalId(item.noteId)) === expected.noteId
      )
    })
  )
}

function uniqueTitle(title: string, names: Set<string>) {
  while (names.has(title.toLowerCase())) title += ' (example)'
  return title
}

// Keep free IDs stable so links in retained maps reconnect. For occupied
// slots, redirect only the incoming collection, including its file keys.
export function addExamples(data: Library) {
  const fresh = seed()
  const x = fresh.data
  const occupied = new Set([
    ...data.books.map((b) => b.id),
    ...data.notes.map((n) => n.id),
    ...data.cards.map((c) => c.id),
    ...(data.boards ?? []).map((b) => b.id),
    ...(data.noteHistory ?? []).map((h) => h.note.id),
    ...Object.keys(data.positions),
  ])
  for (const { cardId } of data.logs) occupied.add(cardId)
  for (const { figure } of data.cards) if (figure) occupied.add(figure.id)
  for (const { bookId } of data.highlights) occupied.add(bookId)
  const resolve = (id: string) => {
    let free = id
    let i = 0
    while (occupied.has(free)) free = 'lumen-example-' + ++i + '-' + id
    return free
  }
  const names = new Set(data.notes.map((n) => n.title.trim().toLowerCase()))
  const guides = new Set(data.books.map((b) => b.title.trim().toLowerCase()))
  const questions = new Set(data.boards?.map((b) => b.title.trim().toLowerCase()))
  return {
    data: {
      ...data,
      books: [
        ...data.books,
        ...x.books.map((b) => ({ ...b, id: resolve(b.id), title: uniqueTitle(b.title, guides) })),
      ],
      notes: [
        ...data.notes,
        ...x.notes.map((n) => ({
          ...noteReferences(n, resolve),
          id: resolve(n.id),
          title: uniqueTitle(n.title, names),
        })),
      ],
      cards: [
        ...data.cards,
        ...x.cards.map((c) => ({ ...cardReferences(c, resolve), id: resolve(c.id) })),
      ],
      boards: [
        ...(data.boards ?? []),
        ...x.boards.map((b) => ({
          ...b,
          id: resolve(b.id),
          title: uniqueTitle(b.title, questions),
          items: b.items.map((item) => (item.noteId ? { ...item, noteId: resolve(item.noteId) } : item)),
        })),
      ],
    },
    files: Object.fromEntries(Object.entries(fresh.files).map(([id, file]) => [resolve(id), file])),
  }
}
