import { rank, type SuggestionMode, type Suggestion } from './rank'
import type { Note } from '../types'

export type ScanMessage = { rows: Note[] } | { start: string; mode: SuggestionMode }
export type Scored = Omit<Suggestion, 'n' | 'via'> & { n: string; via?: string }

const notes: Note[] = []
const byId = new Map<string, Note>()
const adjacent = new Map<string, Set<string>>()
self.onmessage = ({ data }: MessageEvent<ScanMessage>) => {
  if ('rows' in data) {
    for (const n of data.rows) {
      notes.push(n)
      byId.set(n.id, n)
      if (n.links.length) adjacent.set(n.id, new Set(n.links))
    }
    return
  }
  const pass = rank(byId.get(data.start)!, notes, { byId, adjacent }, data.mode)
  let step = pass.next()
  while (!step.done) step = pass.next()
  const results: Scored[] = step.value.map(({ n, via, ...values }) => ({
    n: n.id,
    via: via?.id,
    ...values,
  }))
  self.postMessage(results)
}
