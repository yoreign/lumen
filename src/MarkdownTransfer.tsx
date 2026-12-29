import { useState, useRef } from 'react'
import { Download, Upload } from 'lucide-react'
import { useWorkspace } from './context'
import { notesArchive, readMarkdown } from './markdown'
import { Paged } from './Paged'
import { download } from './utils'

export function MarkdownTransfer() {
  const { data, write, go, toast, show } = useWorkspace()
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
    write((d) => ({ ...d, notes: [...d.notes, ...result.notes] }))
    go('notes', result.notes[0].id)
    toast(result.notes.length === 1 ? '1 note imported' : result.notes.length + ' notes imported')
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
          disabled={!data.notes.length || busy}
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
          <div style={{ maxHeight: '30vh', overflow: 'auto' }}>
            <Paged label="import preview" items={result.notes}>
              {(n) => (
                <p key={n.id} className="truncate">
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
        The ZIP includes note text, links, topics and quotations. Use a full backup to keep your books,
        annotations and card schedules.
      </small>
    </div>
  )
}
