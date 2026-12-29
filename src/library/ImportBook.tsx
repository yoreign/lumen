import { fileSize } from '../storage/files'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { BookOpen, CircleAlert, Copy, FileText, FolderOpen, Upload } from 'lucide-react'
import lakeUrl from '../../output/pdf/lake-feedback.pdf?url'
import { useWorkspace } from '../context'
import { modifierKey } from '../utils'
import { cleanShelf, listShelves, shelfKey } from './shelves'
import {
  additions,
  inspectFiles,
  isBook,
  isCopy,
  maxFiles,
  maxSelection,
  type ImportItem,
  type ImportResult,
  type Progress,
} from './importBooks'
import './importBooks.css'

function Cover({ item }: { item: ImportItem }) {
  return item.book.cover ? (
    <img className="bi-cover" src={item.book.cover} loading="lazy" alt="" />
  ) : (
    <span className="bi-cover">
      <FileText size={18} />
    </span>
  )
}

function ImportReview({
  result,
  choose,
  cancel,
  add,
}: {
  result: ImportResult
  choose: () => void
  cancel: () => void
  add: (items: ImportItem[], shelf: string) => void
}) {
  const { data, store } = useWorkspace()
  const shelves = useMemo(() => listShelves(data.books).names, [data.books])
  const [shelf, setShelf] = useState('')
  const { rows, unchecked } = result
  const valid = rows.filter(isBook)
  const fresh = valid.filter((item) => !isCopy(item))
  const copies = valid.length - fresh.length
  const failed = rows.length - valid.length
  const [ids, setIds] = useState(() => new Set(fresh.map((row) => row.index)))
  const selected = valid.filter((row) => ids.has(row.index))
  const size = selected.reduce((sum, item) => sum + item.file.size, 0)
  const limit = maxSelection(store.nativeBookFiles)
  const ready = !!selected.length && size <= limit
  const shelfId = shelfKey(shelf)
  const label = shelves.find(({ key }) => key === shelfId)?.name ?? cleanShelf(shelf)
  const toggle = (index: number) => {
    const next = new Set(ids)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setIds(next)
  }

  function keys(e: KeyboardEvent<HTMLElement>) {
    if (e.nativeEvent.isComposing || e.altKey) return
    if (e.metaKey || e.ctrlKey) {
      if (e.key === 'Enter') {
        e.preventDefault()
        if (!e.repeat && ready) add(selected, label)
      }
      return
    }
    if (!(e.target instanceof HTMLInputElement) || e.target.type !== 'checkbox') return
    const key = e.key.toLowerCase()
    const down = key === 'arrowdown' || key === 'j'
    if (!down && key !== 'arrowup' && key !== 'k' && key !== 'home' && key !== 'end') return
    e.preventDefault()
    const boxes = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
    const index = boxes.indexOf(e.target)
    if (key === 'home') boxes[0]?.focus()
    else if (key === 'end') boxes.at(-1)?.focus()
    else boxes[index + (down ? 1 : -1)]?.focus()
  }

  return (
    <section className="bi-review" onKeyDown={keys}>
      <h2>Review books</h2>
      <div className="bi-count" role="status">
        <span>
          {selected.length} of {rows.length} selected · {fileSize(size)}
        </span>
        <span>
          {copies > 0 && (
            <span className="bi-duplicate-count">
              {copies} exact {copies === 1 ? 'copy' : 'copies'}
            </span>
          )}
          {failed > 0 && copies > 0 && ' · '}
          {failed > 0 && <span className="danger-text">{failed} unreadable</span>}
        </span>
      </div>
      {unchecked > 0 && (
        <p className="bi-warning" role="alert">
          {unchecked === 1 ? 'One saved book could' : unchecked + ' saved books could'} not be checked
          for duplicates. Review your selection before adding.
        </p>
      )}
      <div className="bi-tools">
        <button
          className="inline-action"
          type="button"
          onClick={choose}
          data-step={!valid.length || undefined}
        >
          <FolderOpen size={16} /> Change files
        </button>
        {valid.length > 1 && !!(ids.size || fresh.length) && (
          <button
            className="inline-action"
            onClick={() => {
              if (ids.size) setIds(new Set())
              else setIds(new Set(fresh.map((row) => row.index)))
            }}
          >
            {ids.size ? 'Clear selection' : 'Select new'}
          </button>
        )}
      </div>
      <ol className="bi-list" aria-label="Selected files" tabIndex={valid.length ? undefined : 0}>
        {rows.map((row) => {
          if (!isBook(row))
            return (
              <li key={row.index} className="bi-invalid">
                <CircleAlert size={17} />
                <div>
                  <strong dir="auto" title={row.file.name}>
                    {row.file.name}
                  </strong>
                  <p>{row.error}</p>
                </div>
              </li>
            )
          const { file, index, book, existing, copyOf } = row
          const original = copyOf == null ? '' : rows[copyOf].file.name
          const unit = book.format === 'pdf' ? 'page' : 'section'
          const detail = 'import-detail-' + index
          return (
            <li key={index}>
              <label>
                <input
                  type="checkbox"
                  checked={ids.has(index)}
                  data-step={row === valid[0] || undefined}
                  aria-label={'Include ' + file.name + ', file ' + (index + 1)}
                  aria-describedby={detail}
                  onChange={() => toggle(index)}
                />
                <Cover item={row} />
                <span id={detail} className="bi-title">
                  <strong dir="auto" title={book.title}>
                    {book.title}
                  </strong>
                  <span className="bi-info">
                    <bdi title={file.name}>{file.name}</bdi>
                    <span>
                      {book.pages} {unit}
                      {book.pages === 1 ? '' : 's'} · {fileSize(file.size)}
                    </span>
                  </span>
                  {isCopy(row) && (
                    <span className="bi-copy">
                      <Copy size={13} />
                      {existing ? (
                        'Already in library'
                      ) : (
                        <>
                          Copy of <bdi title={original}>{original}</bdi>
                        </>
                      )}
                    </span>
                  )}
                </span>
              </label>
            </li>
          )
        })}
      </ol>
      {!!valid.length && (
        <div className="bi-shelf">
          <label htmlFor="import-shelf">
            Shelf <span>Optional</span>
          </label>
          <input
            id="import-shelf"
            placeholder="New or existing shelf"
            autoComplete="off"
            list="import-shelf-options"
            value={shelf}
            onChange={(e) => setShelf(Array.from(e.target.value).slice(0, 60).join(''))}
            onBlur={() => setShelf(label)}
          />
          <datalist id="import-shelf-options">
            {shelves.map(({ key, name }) => (
              <option key={key} value={name} />
            ))}
          </datalist>
        </div>
      )}
      {size > limit ? (
        <p className="bi-warning" role="alert">
          Uncheck some files to stay within {fileSize(limit)} per batch.
        </p>
      ) : selected.some(isCopy) ? (
        <p className="bi-hint">
          Checked copies become separate books. Your existing notes and progress stay with the original.
        </p>
      ) : null}
      <div className="bi-actions">
        <button className="btn" onClick={cancel}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={!ready}
          onClick={() => add(selected, label)}
          aria-keyshortcuts="Control+Enter Meta+Enter"
        >
          {selected.length
            ? 'Add ' + selected.length + (selected.length === 1 ? ' book' : ' books')
            : 'Add books'}
          <kbd aria-hidden>{modifierKey} ↵</kbd>
        </button>
      </div>
    </section>
  )
}

export default function ImportBook() {
  const { importBooks, data, store, go, show } = useWorkspace()
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<Progress>()
  const [preview, setPreview] = useState<ImportResult>()
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const task = useRef<AbortController | null>(null)
  const submitted = useRef(false)
  const only = preview?.rows.length === 1 ? preview.rows[0] : undefined
  const duplicate = only && isBook(only) && only.existing ? only : undefined
  const busy = !!progress

  useLayoutEffect(() => () => task.current?.abort(), [])
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-step]')?.focus()
  }, [busy, preview])

  function cancel() {
    task.current?.abort()
    show(null)
  }

  function add(items: ImportItem[], shelf = '', open = false) {
    if (!items.length || submitted.current) return
    const status = store.snapshot().status
    if (status === 'failed' || status === 'restoring' || status === 'conflict') {
      setError('Resolve the library save issue before adding more books.')
      return
    }
    const { books, files } = additions(items, shelf)
    submitted.current = true
    importBooks(books, files, open)
  }

  async function load(selection: File[] | 'sample') {
    if (task.current || submitted.current || !selection.length) return
    const controller = new AbortController()
    task.current = controller
    const { signal } = controller
    setPreview(undefined)
    setError('')
    try {
      let files: File[]
      if (selection === 'sample') {
        setProgress({ phase: 'files', current: 1, total: 1, name: 'The field guide' })
        const response = await fetch(lakeUrl, { signal })
        if (!response.ok) throw new Error('The field guide is unavailable. Connect and try again.')
        files = [new File([await response.blob()], 'lake-feedback.pdf', { type: 'application/pdf' })]
      } else files = selection

      const result = await inspectFiles(files, data.books, store.getBlob, signal, setProgress)
      signal.throwIfAborted()
      const first = result.rows[0]
      if (files.length > 1) setPreview(result)
      else if (!isBook(first)) setError(first.error)
      else if (first.existing || result.unchecked) setPreview(result)
      else add([first], '', true)
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : 'Unable to read the files.')
    } finally {
      if (!signal.aborted) setProgress(undefined)
      task.current = null
    }
  }

  const choose = () => input.current?.click()

  return (
    <div
      ref={root}
      className="book-import"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <input
        type="file"
        ref={input}
        hidden
        multiple
        aria-label="Import book file"
        accept=".pdf,.epub"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void load(files)
        }}
      />
      {progress ? (
        <div className="stack bi-progress">
          <h2>{progress.phase === 'files' ? 'Checking files' : 'Checking for duplicates'}</h2>
          <div role="status">
            <span>
              {progress.current} of {progress.total}
            </span>{' '}
            <bdi>{progress.name}</bdi>
          </div>
          <progress
            value={progress.total === 1 ? undefined : progress.current - 1}
            max={progress.total}
            aria-label={progress.phase === 'files' ? 'Files' : 'Saved books'}
          />
          <div className="bi-actions">
            <button data-step className="btn" onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      ) : duplicate?.existing ? (
        <div className="stack bi-duplicate">
          <h2>Already in your library</h2>
          <div className="row">
            <Cover item={duplicate} />
            <div className="grow">
              <strong dir="auto">{duplicate.existing.title}</strong>
              <p className="muted">{duplicate.existing.author}</p>
            </div>
          </div>
          <p>
            <bdi>{duplicate.file.name}</bdi> is an exact match. A new copy will start without the
            original’s notes or reading progress.
          </p>
          <div className="bi-actions">
            <button className="btn" onClick={() => add([duplicate], '', true)}>
              Add another copy
            </button>
            <button
              className="btn primary"
              data-step
              onClick={() => go('reader', duplicate.existing!.id)}
            >
              Open existing
            </button>
          </div>
        </div>
      ) : preview ? (
        <ImportReview result={preview} choose={choose} cancel={cancel} add={add} />
      ) : (
        <div className="stack">
          <h2>Import book</h2>
          <p className="muted">
            One new book opens immediately. Pick up to {maxFiles} files to review together. Files stay in
            this browser.
          </p>
          <button
            className={'drop-target ' + (drag ? 'over' : '')}
            data-initial-focus
            data-step
            onClick={choose}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              const files = Array.from(e.dataTransfer.files)
              if (files.length) void load(files)
              else setError('Drop individual PDF or EPUB files here.')
            }}
          >
            <Upload size={27} />
            <strong>Choose or drop files</strong>
            <span>Unlocked PDF or DRM-free EPUB</span>
            <span>256 MiB each · {fileSize(maxSelection(store.nativeBookFiles))} per batch</span>
          </button>
          <div className="row guide-import">
            <BookOpen size={21} />
            <span className="grow">
              Why ice changes a lake<small>6-page PDF · Diagram & practice quiz</small>
            </span>
            <button type="button" className="btn" onClick={() => load('sample')}>
              Try the field guide
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="bi-warning">
          {error}
        </p>
      )}
    </div>
  )
}
