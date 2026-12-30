import { useMemo } from 'react'
import { useWorkspace } from '../context'
import { indexNotes } from '../links'
import { pendingAnswer } from '../recentNotes'
import type { Library, Note, Source } from '../types'
import { sourcesOf } from '../zettel/references'

// Do not reveal an outstanding answer indirectly via a suggestion, a second
// note about the same passage or an outline. This filter is local only.
export function visibility(data?: Library) {
  const hidden = new Set<string>()
  const answers = new Set<string>()
  const byId = data ? indexNotes(data.notes).byId : undefined
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/gu, ' ').trim()
  function hide(text?: string) {
    if (text?.trim()) answers.add(normalize(text))
  }
  function hideSource(source?: Source) {
    if (source?.entryId) {
      hidden.add(source.entryId)
      const entry = byId?.get(source.entryId)
      if (entry?.role === 'reference') {
        hide(entry.title)
        hide(entry.body)
      }
    }
    hide(source?.quote)
  }
  function hideNote(id?: string) {
    if (!id) return
    hidden.add(id)
    const n = byId?.get(id)
    hide(n?.title)
    hide(n?.body)
    if (n) sourcesOf(n).forEach(hideSource)
  }
  const pending = data && pendingAnswer(data)
  if (pending) {
    hideNote(pending)
    hide(data.forecast?.active?.reference)
  }
  if (data?.flow?.step === 1) {
    hideNote(data.flow.noteId)
    hideSource(data.flow.passage)
  }
  for (const board of data?.boards ?? []) {
    if (!board.hidden) continue
    for (const item of board.items) {
      hideNote(item.noteId)
      hideSource(item.source)
    }
    for (const step of board.structure?.steps ?? []) hideNote(step.noteId)
  }
  function text(value?: string) {
    if (!value || !answers.size) return true
    const content = normalize(value)
    if (answers.has(content)) return false
    for (const answer of answers) {
      if (answer.length > 16 && content.includes(answer)) return false
    }
    return true
  }
  const concealed = hidden.size > 0 || answers.size > 0
  function note(n: Partial<Note>) {
    // A suggestion can quote any of its sources, including a secondary
    // citation of the same passage under a completely different title.
    return (
      !concealed ||
      ((!n.id || !hidden.has(n.id)) && text(n.title) && text(n.body) && sourcesOf(n).every(source))
    )
  }
  function source(s?: Source) {
    if (s?.entryId) {
      const entry = byId?.get(s.entryId)
      if (
        hidden.has(s.entryId) ||
        entry?.role !== 'reference' ||
        entry.source?.bookId !== s.bookId ||
        entry.source.page !== s.page
      )
        return false
    }
    return text(s?.quote)
  }
  return { note, text, source, concealed }
}
export function useVisibility() {
  const data = useWorkspace()?.data
  return useMemo(() => visibility(data), [data?.boards, data?.forecast, data?.flow, data?.notes])
}
