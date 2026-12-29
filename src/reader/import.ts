import type { Book } from '../types'
import { loadDocument } from './document'
import { uid } from '../utils'

const fallbackTitle = (name: string) =>
  name
    .replace(/\.(pdf|epub)$/i, '')
    .replace(/_/g, ' ')
    .trim()

/** Validate the contents before the library persists either metadata or the file. */
export async function inspectBook(file: File): Promise<Book> {
  if (!file.size) throw new Error('This file is empty.')
  const extension = file.name.split('.').pop()?.toLowerCase()
  const format =
    extension === 'pdf' || extension === 'epub'
      ? extension
      : file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'application/epub+zip'
          ? 'epub'
          : null
  if (!format) throw new Error('Choose a PDF or EPUB file.')
  if (file.size > 256 * 1024 * 1024) throw new Error('This file exceeds the 256 MB limit.')
  const header = await file.slice(0, 1024).text()
  if (format === 'pdf' && !header.includes('%PDF-'))
    throw new Error('Could not read this PDF. Try a different copy.')
  if (format === 'epub' && !header.startsWith('PK'))
    throw new Error('Could not open this EPUB. Try an unencrypted copy.')
  const doc = await loadDocument(file, format)
  try {
    return {
      id: uid(),
      title: (doc.title.trim() || fallbackTitle(file.name) || 'Untitled book').slice(0, 500),
      author: doc.author.trim().slice(0, 500) || 'Unknown author',
      format,
      pages: doc.pages,
      page: 1,
      fraction: 0,
      updated: Date.now(),
      cover: await doc.thumbnail().catch(() => undefined),
    }
  } finally {
    doc.destroy()
  }
}
