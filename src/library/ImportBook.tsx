import { useEffect, useRef, useState } from 'react'
import { BookOpen, Upload } from 'lucide-react'
import lakeUrl from '../../output/pdf/lake-feedback.pdf?url'
import { useWorkspace } from '../context'
import { inspectBook } from '../reader/import'

export default function ImportBook() {
  const { write, go, toast } = useWorkspace()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const live = useRef(true)
  useEffect(
    () => () => {
      live.current = false
    },
    [],
  )
  async function load(inputFile?: File | 'sample') {
    if (busy || !inputFile) return
    setBusy(true)
    setStatus('Opening ' + (inputFile === 'sample' ? 'the field guide' : inputFile.name) + '…')
    try {
      let file: File
      if (inputFile === 'sample') {
        const response = await fetch(lakeUrl)
        if (!response.ok) throw Error('The field guide is unavailable. Connect and try again.')
        file = new File([await response.blob()], 'lake-feedback.pdf', { type: 'application/pdf' })
      } else file = inputFile
      if (!live.current) return
      const b = await inspectBook(file)
      if (!live.current) return
      write((d) => ({ ...d, books: [b, ...d.books] }), { [b.id]: file })
      go('reader', b.id)
      toast('Added to library')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to read this file.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div className="stack">
      <h2>Import book</h2>
      <p className="muted">Read a local PDF or DRM-free EPUB. Your files stay in this browser.</p>
      <input
        type="file"
        ref={input}
        hidden
        aria-label="Import book file"
        accept=".pdf,.epub"
        onChange={(e) => load(e.target.files?.[0])}
      />
      <button
        className={'drop-target ' + (drag ? 'over' : '')}
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          load(e.dataTransfer.files[0])
        }}
      >
        <Upload size={29} />
        <strong>Choose a file or drop it here</strong>
        <span>PDF or EPUB · up to 256 MB</span>
      </button>
      <div className="row guide-import">
        <BookOpen size={21} />
        <span className="grow">
          Why ice changes a lake<small>6-page PDF · Diagram & practice quiz</small>
        </span>
        <button type="button" className="btn" disabled={busy} onClick={() => load('sample')}>
          Try the field guide
        </button>
      </div>
      {status && (
        <p role="status" className={busy ? 'muted' : 'danger-text'}>
          {status}
        </p>
      )}
    </div>
  )
}
