import { zipSync, strToU8 } from 'fflate'
import type { Library, Note } from './types'
import { normalize, wiki } from './links'
import { uid } from './utils'

function safeName(title: string) {
  const clean = title.normalize('NFC').replace(/[\\/:*?"<>|#[\]^\u0000-\u001f]/g, '-')
  const short =
    [...clean]
      .slice(0, 56)
      .join('')
      .replace(/^\.+|[. ]+$/g, '')
      .trim() || 'Note'
  return /^(con|nul|prn|aux|lpt[1-9]|com[1-9])($|\.)/i.test(short) ? '_' + short : short
}
/** A plain Markdown vault. File names are safe on Windows and macOS, even
 * when two different titles reduce to the same base name. */
export function notesArchive(data: Library) {
  const taken = new Set<string>()
  const paths = new Map<string, string>()
  const titles = new Map<string, string>()
  for (const n of data.notes) {
    const base = safeName(n.title)
    let filename = base,
      i = 1
    while (taken.has(normalize(filename))) filename = base + '-' + ++i
    paths.set(n.id, filename)
    titles.set(normalize(n.title), filename)
    taken.add(normalize(filename))
  }
  const files: Record<string, Uint8Array> = {}
  for (const n of data.notes) {
    const book = data.books.find((b) => b.id === n.source?.bookId)
    const parts = [
      '---\ntitle: ' +
        JSON.stringify(n.title) +
        '\ntags: ' +
        JSON.stringify(n.tags) +
        '\ncreated: ' +
        new Date(n.created).toISOString() +
        '\nupdated: ' +
        new Date(n.updated).toISOString() +
        '\n---',
    ]
    parts.push('# ' + n.title)
    if (n.source) {
      const ref =
        (book?.title ?? 'Original source') +
        ' · ' +
        (book?.format === 'pdf' ? 'p. ' : '§ ') +
        n.source.page
      parts.push('> ' + n.source.quote.replaceAll('\n', '\n> ') + '\n>\n> — ' + ref)
    }
    parts.push(
      n.body.replace(wiki, (match, name: string) =>
        titles.has(normalize(name)) ? '[[' + titles.get(normalize(name)) + ']]' : match,
      ),
    )
    const links = n.links
      .map((id) => paths.get(id))
      .filter(Boolean)
      .map((file) => '- [[' + file + ']]')
    if (links.length) parts.push('## Linked notes\n\n' + links.join('\n'))
    files['Notes/' + paths.get(n.id) + '.md'] = strToU8(parts.join('\n\n') + '\n')
  }
  return new Blob([new Uint8Array(zipSync(files, { level: 3 }))], { type: 'application/zip' })
}
export async function readMarkdown(files: File[], existing: Note[], progress?: (read: number) => void) {
  if (files.length > 2000 || files.reduce((n, file) => n + file.size, 0) > 24 * 1024 * 1024)
    throw Error('Choose up to 2,000 notes at once, under 24 MiB in total.')
  const taken = new Set(existing.map((n) => normalize(n.title)))
  const notes: Note[] = []
  const queued: { file: File; title: string }[] = []
  let skipped = 0
  for (const file of files) {
    if (!/\.(md|markdown)$/i.test(file.name))
      throw Error('Choose Markdown (.md) files. Unzip any archive first.')
    if (file.size > 1024 * 1024) throw Error('“' + file.name + '” is larger than 1 MiB.')
    const title = file.name
      .replace(/\.(md|markdown)$/i, '')
      .replace(/[\[\]\n]/g, ' ')
      .trim()
    if (!title || taken.has(normalize(title))) {
      skipped++
      continue
    }
    taken.add(normalize(title))
    queued.push({ file, title })
  }
  async function read({ file, title }: { file: File; title: string }): Promise<Note> {
    let body: string
    try {
      body = new TextDecoder('utf8', { fatal: true })
        .decode(await file.arrayBuffer())
        .replaceAll('\r\n', '\n')
        .trim()
    } catch {
      throw Error('Save “' + file.name + '” as UTF-8 first.')
    }
    let tags: string[] = []
    // Understand Lumen's own front matter. Keep foreign metadata as text.
    const meta = body.match(/^---\ntitle: (.+)\ntags: (.+)\ncreated: [^\n]*\nupdated: [^\n]*\n---\n/)
    if (meta) {
      try {
        const values: unknown = JSON.parse(meta[2])
        if (Array.isArray(values) && values.every((t) => typeof t === 'string')) {
          tags = values.filter((t) => t.trim())
          body = body.slice(meta[0].length).trim()
        }
      } catch {
        /* keep arbitrary front matter intact */
      }
    }
    if (body.startsWith('# ' + title + '\n')) body = body.slice(title.length + 3).trim()
    const updated = file.lastModified || Date.now()
    return { id: uid(), title, tags, links: [], body, created: updated, updated }
  }
  // Validate and reserve titles in selection order before parallel reads.
  // A failed batch leaves the real library untouched.
  const batch = 12
  for (let i = 0; i < queued.length; i += batch) {
    notes.push(...(await Promise.all(queued.slice(i, i + batch).map(read))))
    progress?.(notes.length + skipped)
  }
  return { notes, skipped }
}
