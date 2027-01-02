import { markColor, type MarkEdit } from '../marks'
import { fromHighlight, samePassage } from '../passages'
import type { Highlight, Library, Note, Source } from '../types'
import { uid } from '../utils'
import { entryForSource, saveHighlight } from './references'

export type EntryMark = { source: Source; saved?: Highlight; value: MarkEdit }

// A page comment or a transcript without text offsets has nowhere to paint.
// For older highlights use the saved ID, never a search for similar words.
export function entryMark(data: Library, source?: Source, edit?: MarkEdit): EntryMark | undefined {
  if (!source?.quote.trim() || !data.books.some((b) => b.id === source.bookId)) return
  const id = source.highlightId ?? entryForSource(data, source)?.source?.highlightId
  const saved = id ? data.highlights.find((h) => h.id === id) : undefined
  if (id && (!saved || !samePassage(fromHighlight(saved), source))) return
  if (!saved && (source.start == null || source.end == null || source.end <= source.start)) return
  return {
    source,
    saved,
    value: {
      color: markColor(edit?.color ?? saved?.color ?? 'yellow'),
      style: (edit?.style ?? saved?.style) === 'underline' ? 'underline' : 'highlight',
      hidden: edit ? !!edit.hidden : !saved || !!saved.hidden,
    },
  }
}

// The preview ID is only used by the reader's paint layer. Saving a new
// mark allocates a real ID and binds it to the entry just written.
export function renderEntryMark({ source, saved, value }: EntryMark): Highlight {
  const { highlightId: _id, ...location } = source
  return {
    ...(saved ?? { ...location, id: 'margin-preview' }),
    color: saved && markColor(saved.color) === value.color ? saved.color : value.color,
    style: value.style === 'underline' ? 'underline' : undefined,
    hidden: value.hidden,
  }
}

export function saveEntryMark(data: Library, note: Note, edit?: MarkEdit) {
  if (!edit || note.role !== 'reference') return data
  const target = entryMark(data, note.source, edit)
  if (!target) return data
  const mark = renderEntryMark(target)
  if (target.saved) {
    // Styling an entry never rewrites its citations, flags or quotation.
    return { ...data, highlights: data.highlights.map((h) => (h === target.saved ? mark : h)) }
  }
  return mark.hidden ? data : saveHighlight(data, { ...mark, entryId: note.id, id: uid() })
}
