import { zipSync, strToU8 } from 'fflate'
import type { Library, LinkDescription, Note, NoteRole } from './types'
import { literal, normalize, wiki } from './links'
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

// Use the same file stems for the visible lists and their editable metadata.
// No internal note or library identifiers travel in a Markdown file.
type Connections = { manual: string[]; descriptions: LinkDescription[] }

function lists({ manual, descriptions }: Connections) {
  const parts: string[] = []
  if (manual.length)
    parts.push('## Linked notes\n\n' + manual.map((file) => '- [[' + file + ']]').join('\n'))
  if (descriptions.length) {
    const rows = descriptions.map(
      ({ label, to, reason }) =>
        '- ' +
        literal(label) +
        ' [[' +
        to +
        ']]' +
        (reason ? ' — ' + literal(reason).replaceAll('\n', '\n  ') : ''),
    )
    parts.push('## Why these notes connect\n\n' + rows.join('\n'))
  }
  return parts.join('\n\n')
}

// Some readers also scan YAML for links. Escape brackets in JSON strings
// while leaving array delimiters intact.
function field(data: unknown) {
  let quoted = false
  return JSON.stringify(data).replace(/\\.|"|[\[\]<>\u2028\u2029]/g, (token) => {
    if (token === '"') quoted = !quoted
    else if (quoted && token.length === 1)
      return '\\u' + token.charCodeAt(0).toString(16).padStart(4, '0')
    return token
  })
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
    const connections: Connections = {
      manual: n.links.flatMap((id) => paths.get(id) ?? []),
      descriptions: (n.descriptions ?? []).flatMap(({ to, label, reason }) => {
        const file = paths.get(to)
        return file ? [{ to: file, label, reason }] : []
      }),
    }
    const footer = lists(connections)
    const lines = [
      '---',
      'title: ' + field(n.title),
      'tags: ' + field(n.tags),
      'created: ' + new Date(n.created).toISOString(),
      'updated: ' + new Date(n.updated).toISOString(),
    ]
    if (footer) lines.push('lumen-links-v1: ' + field(connections))
    if (n.question) lines.push('lumen-question: ' + field(n.question))
    if (n.role) lines.push('lumen-role: ' + n.role)
    if (n.filed && n.role && n.role !== 'main') lines.push('lumen-filed: true')
    lines.push('---')
    const parts = [lines.join('\n'), '# ' + literal(n.title)]
    if (n.source) {
      const ref =
        literal(book?.title ?? 'Original source').replaceAll('\n', ' ') +
        ' · ' +
        (book?.format === 'pdf' ? 'p. ' : '§ ') +
        n.source.page
      parts.push('> ' + literal(n.source.quote).replaceAll('\n', '\n> ') + '\n>\n> — ' + ref)
    }
    parts.push(
      n.body.replace(wiki, (match, name: string) =>
        titles.has(normalize(name)) ? '[[' + titles.get(normalize(name)) + ']]' : match,
      ),
    )
    if (footer) parts.push(footer)
    files['Notes/' + paths.get(n.id) + '.md'] = strToU8(parts.filter(Boolean).join('\n\n') + '\n')
  }
  return new Blob([new Uint8Array(zipSync(files, { level: 3 }))], { type: 'application/zip' })
}

function validConnections(value: Connections) {
  const stem = (s: string) => typeof s === 'string' && s.trim() && !/[\[\]\n\r]/.test(s)
  return (
    Array.isArray(value?.manual) &&
    value.manual.every(stem) &&
    Array.isArray(value.descriptions) &&
    value.descriptions.every(
      ({ to, label, reason }) =>
        stem(to) &&
        typeof label === 'string' &&
        label.trim() &&
        label.length <= 60 &&
        (reason === undefined || (typeof reason === 'string' && reason.length <= 4000)),
    )
  )
}

// Consume only Lumen's own front matter. Unfamiliar metadata stays in the note.
function header(body: string) {
  const meta = body.match(
    /^---\ntitle: (.+)\ntags: (.+)\ncreated: (.+)\nupdated: (.+)\n(?:lumen-links-v1: (.+)\n)?(?:lumen-question: (.+)\n)?(?:lumen-role: (main|reference|fleeting)\n(?:lumen-filed: (true)\n)?)?---\n/,
  )
  if (!meta) return
  try {
    const tags: unknown = JSON.parse(meta[2])
    if (
      typeof JSON.parse(meta[1]) !== 'string' ||
      !Array.isArray(tags) ||
      !tags.every((t) => typeof t === 'string') ||
      new Date(meta[3]).toISOString() !== meta[3] ||
      new Date(meta[4]).toISOString() !== meta[4]
    )
      return
    const role = meta[7] as NoteRole | undefined
    if (role === 'main' && meta[8]) return
    const connections: Connections | undefined = meta[5] ? JSON.parse(meta[5]) : undefined
    if (meta[5] && (!connections || !validConnections(connections))) return
    const question: unknown = meta[6] ? JSON.parse(meta[6]) : undefined
    if (question !== undefined && (typeof question !== 'string' || question.length > 4000)) return
    return {
      body: body.slice(meta[0].length).trim(),
      tags: tags.filter((t) => t.trim()),
      role,
      filed: meta[8] ? true : undefined,
      connections,
      question,
    }
  } catch {
    return
  }
}

function reconnect(note: Note, info: Connections, names: Map<string, string>) {
  const footer = lists(info)
  // Never remove or parse a hand-edited list or an author’s own section.
  if (!footer || !note.body.endsWith('\n\n' + footer)) return
  const body = note.body.slice(0, -footer.length).trimEnd()
  const inline = new Set([...body.matchAll(wiki)].map((m) => normalize(m[1])))
  const missing: Connections = { manual: [], descriptions: [] }
  const links = new Set<string>()
  for (const file of info.manual) {
    const id = names.get(normalize(file))
    if (id && id !== note.id) links.add(id)
    else missing.manual.push(file)
  }
  note.links = [...links]
  const labels = new Map<string, LinkDescription>()
  for (const d of info.descriptions) {
    const key = normalize(d.to)
    const id = names.get(key)
    if (id && id !== note.id && (links.has(id) || inline.has(key)))
      labels.set(id, { to: id, label: d.label, reason: d.reason })
    else missing.descriptions.push(d)
  }
  if (labels.size) note.descriptions = [...labels.values()]
  note.body = [body, lists(missing)].filter(Boolean).join('\n\n')
}

export async function readMarkdown(files: File[], existing: Note[], progress?: (read: number) => void) {
  if (files.length > 2000 || files.reduce((n, file) => n + file.size, 0) > 24 * 1024 * 1024)
    throw Error('Choose up to 2,000 notes at once, under 24 MiB in total.')
  const names = new Map(existing.map((n) => [normalize(n.title), n.id]))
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
    if (!title || names.has(normalize(title))) {
      skipped++
      continue
    }
    names.set(normalize(title), uid())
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
    const meta = header(body)
    const updated = file.lastModified || Date.now()
    const note: Note = {
      id: names.get(normalize(title))!,
      title,
      tags: meta?.tags ?? [],
      question: meta?.question,
      role: meta?.role,
      filed: meta?.filed,
      links: [],
      body: meta?.body ?? body,
      created: updated,
      updated,
    }
    if (meta?.connections) reconnect(note, meta.connections, names)
    const heading = '# ' + (meta ? literal(title) : title)
    if ((meta && note.body === heading) || note.body.startsWith(heading + '\n'))
      note.body = note.body.slice(heading.length).trim()
    return note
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
