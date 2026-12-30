import { useState, useRef } from 'react'
import { Download, Upload } from 'lucide-react'
import { useWorkspace } from './context'
import { notesArchive, readMarkdown } from './markdown'
import { roleNames, roleOf } from './zettel/roles'
import { Paged } from './Paged'
import { download } from './utils'

export function MarkdownTransfer() {
  const { data, importNotes, show } = useWorkspace()
  const input = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<Awaited<ReturnType<typeof readMarkdown>>>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  async function prepare(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    const count = files.length
    function update(read: number) {
      setProgress('Reading ' + read + ' of ' + count + ' files…')
    }
    update(0)
    setError('')
    setResult(undefined)
    try {
      setResult(await readMarkdown(Array.from(files), data.notes, update))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read these notes.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  function save() {
    if (!result?.notes.length) return
    importNotes(
      result.notes.map((n) => (n.role === 'reference' ? { ...n, role: 'fleeting', filed: true } : n)),
    )
  }
  return (
    <div className="stack">
      <h2>Markdown notes</h2>
      <p className="muted">
        Import .md files from your computer. File names become titles, and [[wiki links]] connect
        matching notes. Existing titles are skipped.
      </p>
      <input
        type="file"
        hidden
        multiple
        ref={input}
        accept=".md,.markdown"
        aria-label="Markdown files"
        onChange={(e) => prepare(e.target.files)}
      />
      <div className="row wrap">
        <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
          <Upload size={16} />
          Choose notes
        </button>
        <button
          className="btn"
          disabled={(!data.notes.length && !data.highlights.length) || busy}
          onClick={() => download(notesArchive(data), 'Lumen-notes.zip')}
        >
          <Download size={16} />
          Export Markdown
        </button>
      </div>
      {busy && <p role="status">{progress}</p>}
      {error && (
        <p role="alert" className="danger-text">
          {error}
        </p>
      )}
      {result && (
        <>
          <p>
            {result.notes.length} ready · {result.skipped} skipped
          </p>
          {result.notes.some((n) => n.role === 'reference') && (
            <p className="muted">
              Markdown has no link to the original book. Reference notes will import as filed fleeting
              notes, outside your Inbox. To recover live passages, restore a full backup.
            </p>
          )}
          <div style={{ maxHeight: '30vh', overflow: 'auto' }}>
            <Paged label="import preview" items={result.notes}>
              {(n) => (
                <p key={n.id} className="truncate">
                  <small className="muted">
                    {n.role === 'reference' || (n.role === 'fleeting' && n.filed)
                      ? 'Filed fleeting note'
                      : roleNames[roleOf(n)]}{' '}
                    ·{' '}
                  </small>
                  {n.title}
                </p>
              )}
            </Paged>
          </div>
          <div className="modal-actions">
            <button className="btn" onClick={() => show(null)}>
              Cancel
            </button>
            <button className="btn primary" onClick={save} disabled={!result.notes.length}>
              Import notes
            </button>
          </div>
        </>
      )}
      <small className="muted">
        The ZIP contains one reference note per book with entries, plus your main and fleeting notes. Use
        a full backup for books, live citations, history and flashcard schedules.
      </small>
    </div>
  )
}
