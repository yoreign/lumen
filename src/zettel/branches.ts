import type { Note, NoteVersion } from '../types'

export const isMain = (n: Pick<Note, 'role'>) => !n.role || n.role === 'main'

// Root IDs are 1.1, 2.1, … . At each branch the suffix alternates between
// letters and numbers. A wide branch carries on from z to aa, ab, etc.
export function isAddress(address: string) {
  return /^[1-9]\d*\.1(?:[a-z]+[1-9]\d*)*[a-z]*$/.test(address)
}
function letters(i: number) {
  let result = ''
  while (i) {
    i--
    result = String.fromCharCode(97 + (i % 26)) + result
    i = Math.floor(i / 26)
  }
  return result
}

export function validPredecessor(
  notes: Note[] | ReadonlyMap<string, Note>,
  id: string | undefined,
  predecessor?: string,
) {
  if (predecessor === undefined) return true
  const ideas = Array.isArray(notes) ? new Map(notes.map((n) => [n.id, n])) : notes
  const seen = new Set([id])
  let current: string | undefined = predecessor
  while (current !== undefined) {
    if (seen.has(current)) return false
    const parent = ideas.get(current)
    if (!parent || !isMain(parent)) return false
    seen.add(current)
    current = parent.predecessor
  }
  return true
}

function allocator(reserved: Set<string>) {
  const counters = new Map<string, number>()
  return function allocate(parent = '') {
    let count = counters.get(parent) ?? 0
    let address: string
    do {
      count++
      address = parent ? parent + (/[a-z]$/.test(parent) ? count : letters(count)) : count + '.1'
    } while (reserved.has(address))
    counters.set(parent, count)
    reserved.add(address)
    return address
  }
}

// The note ID carries identity. Keep the first address when a note becomes
// an independent root after its predecessor is removed. Never renumber a
// sibling, even when an outline is rearranged or a cross-link is added.
export function assignAddresses(notes: Note[], history: NoteVersion[] = []): Note[] {
  const ideas = new Map<string, Note>()
  const used = new Set<string>()
  for (const note of notes) {
    if (!isMain(note)) continue
    ideas.set(note.id, note)
    if (note.address === undefined) continue
    if (!isAddress(note.address) || used.has(note.address))
      throw new Error('Invalid or duplicate main note address.')
    used.add(note.address)
  }
  // Keep addresses available to deleted notes still in Note history.
  for (const { note } of history) if (note.address) used.add(note.address)
  const allocate = allocator(used)
  const visited = new Set<string>()
  const pending = new Set<string>()
  let changed = false
  for (const start of ideas.values()) {
    if (visited.has(start.id)) continue
    // Walk upward once, then assign from the root down. Imports can contain
    // children before their parents or chains deeper than the JS call stack.
    const chain: Note[] = []
    let n: Note | undefined = start
    while (n && !visited.has(n.id)) {
      if (pending.has(n.id)) throw new Error('Main note branches cannot form a cycle.')
      pending.add(n.id)
      chain.push(n)
      if (n.predecessor === undefined) break
      n = ideas.get(n.predecessor)
      if (!n) throw new Error('The earlier main note is no longer available.')
    }
    while (chain.length) {
      const note = chain.pop()!
      if (note.address === undefined) {
        const parent = note.predecessor === undefined ? undefined : ideas.get(note.predecessor)?.address
        ideas.set(note.id, { ...note, address: allocate(parent) })
        changed = true
      }
      visited.add(note.id)
      pending.delete(note.id)
    }
  }
  return changed ? notes.map((n) => ideas.get(n.id) ?? n) : notes
}

// A preview only. The writer recomputes the address against the current
// library at save time. Opening or cancelling an editor reserves nothing.
export function nextAddress(notes: Note[], predecessor?: string, history: NoteVersion[] = []) {
  const ideas = assignAddresses(notes, history)
  const parent =
    predecessor === undefined ? undefined : ideas.find((n) => n.id === predecessor && isMain(n))
  if (predecessor !== undefined && !parent) throw new Error('Choose an existing main note.')
  const used = new Set<string>()
  for (const n of ideas) if (n.address) used.add(n.address)
  for (const { note } of history) if (note.address) used.add(note.address)
  return allocator(used)(parent?.address)
}
