import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, FileText, GalleryVerticalEnd, ScanText, ZoomIn, ZoomOut } from 'lucide-react'
import type { ReaderProps, Source } from '../types'
import { modifierKey } from '../utils'
import { recognize, type ScanPage } from './ocr'
import { Reveal } from '../assistant/ModelAid'
import { transcribe } from '../assistant/codex'
import type { Crop } from './crop'
import './transcription.css'

type Props = Pick<ReaderProps, 'book' | 'onNote' | 'onCard'> & {
  source: Source
  scan: ScanPage
  area: Crop
  back: () => void
  close: () => void
}
type Stage = 'preparing' | 'loading' | 'reading' | 'ready' | 'empty' | 'failed' | 'timeout'
const messages: Record<Stage, string> = {
  preparing: 'Preparing the selected area…',
  loading: 'Opening the English model…',
  reading: 'Recognizing text…',
  ready:
    'Check names, numbers and line breaks against the scan. Edit or shorten the passage before using it.',
  empty: 'No printed text found. Try a closer crop or type the passage below.',
  failed:
    'Couldn’t read this area. Check the offline files in Settings, try a different crop or type the passage below.',
  timeout: 'Recognition stopped after two minutes. Try a smaller area or type the passage below.',
}

export default function Transcription({ book, source, scan, area, back, close, onNote, onCard }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const confirm = useRef<HTMLButtonElement>(null)
  const submitted = useRef(false)
  const [stage, setStage] = useState<Stage>('preparing')
  const [progress, setProgress] = useState(0)
  const [image, setImage] = useState('')
  const [crop, setCrop] = useState<Blob>()
  const [zoom, setZoom] = useState(false)
  const [initial, setInitial] = useState('')
  const [text, setText] = useState('')
  const [discard, setDiscard] = useState(false)
  const busy = stage === 'preparing' || stage === 'loading' || stage === 'reading'
  const ready = !busy && !!text.trim() && !discard

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])

  // This component mounts only after an explicit Read text command. The
  // preview and recognition input are the same temporary document pixels.
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let preview: string | undefined
    const timeout = window.setTimeout(() => {
      controller.abort()
      setStage('timeout')
    }, 120_000)
    async function read() {
      try {
        const pixels = await scan(source.page, area, signal)
        if (signal.aborted) return
        const png = new Blob([pixels.png], { type: 'image/png' })
        setCrop(png)
        preview = URL.createObjectURL(png)
        setImage(preview)
        setStage('loading')
        const value = await recognize(pixels, area.width === 1 && area.height === 1, signal, (n) => {
          setStage('reading')
          setProgress(n)
        })
        if (signal.aborted) return
        setInitial(value)
        setText(value)
        setStage(value ? 'ready' : 'empty')
      } catch {
        if (!signal.aborted) setStage('failed')
      } finally {
        clearTimeout(timeout)
      }
    }
    void read()
    return () => {
      clearTimeout(timeout)
      controller.abort()
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [source.page, area, scan])

  useEffect(() => {
    if (discard) confirm.current?.focus()
    else if (!busy && matchMedia('(pointer: fine)').matches)
      input.current?.focus({ preventScroll: true })
  }, [busy, discard])

  function cancel() {
    if (discard) setDiscard(false)
    else if (text !== initial) setDiscard(true)
    else back()
  }

  function useText(card: boolean) {
    if (!ready || submitted.current) return
    submitted.current = true
    // A crop may be far from the part of the page visible in the reader.
    // Use its vertical midpoint as a proportional scroll anchor. A full
    // page keeps the original position. Neither has DOM character offsets.
    const citation = {
      ...source,
      quote: text.trim(),
      ...(area.height < 1 ? { fraction: area.y + area.height / 2 } : {}),
    }
    if (card) onCard(citation)
    else onNote(citation)
    close()
  }

  function keyboard(e: KeyboardEvent<HTMLDialogElement>) {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) cancel()
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (!e.repeat) useText(e.shiftKey)
    }
  }

  return (
    <dialog
      className="reader-capture scan-text"
      ref={dialog}
      aria-labelledby="scan-heading"
      onKeyDown={keyboard}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
    >
      <header>
        <button
          className="icon-btn"
          onClick={cancel}
          aria-label="Back to crop"
          title="Back to crop (Esc)"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h2 id="scan-heading">Read text</h2>
          <p className="truncate">
            Page {source.page} · {book.title}
          </p>
        </div>
        {image && (
          <button
            className="icon-btn"
            aria-pressed={zoom}
            aria-label="Enlarge scan"
            title={zoom ? 'Fit width' : 'Enlarge scan'}
            onClick={() => setZoom(!zoom)}
          >
            {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
          </button>
        )}
      </header>
      <div className="scan-proof" data-zoom={zoom} tabIndex={0} role="region" aria-label="Selected scan">
        {image && <img src={image} alt={'Selected area of page ' + source.page} />}
      </div>
      <section className="scan-editor" aria-label="Text recognition">
        <div className="scan-language">
          <ScanText size={16} />
          Printed English · On this device
        </div>
        {busy ? (
          <div className="scan-progress">
            <p role="status">{messages[stage]}</p>
            <progress aria-label="Recognition progress" max={100} value={progress || undefined} />
            <button className="btn" onClick={cancel}>
              Cancel recognition
            </button>
          </div>
        ) : (
          <>
            <label htmlFor="transcript">Check the text</label>
            <p role="status" id="scan-message">
              {messages[stage]}
            </p>
            <textarea
              ref={input}
              id="transcript"
              aria-describedby="scan-message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              autoCorrect="off"
              autoComplete="off"
              autoCapitalize="off"
              placeholder="Type what you see on the page…"
              rows={5}
            />
            {discard ? (
              <div className="scan-confirm">
                <p role="alert">Discard your changes to the text?</p>
                <div className="scan-buttons">
                  <button className="btn" onClick={back}>
                    Discard edits
                  </button>
                  <button className="btn primary" ref={confirm} onClick={() => setDiscard(false)}>
                    Keep editing
                  </button>
                </div>
              </div>
            ) : (
              <>
                {crop && (
                  <Reveal
                    codexLabel="Transcribe with Codex"
                    share="the selected image"
                    snapshot={JSON.stringify([image, text])}
                    run={(signal) => transcribe(crop, signal)}
                    review={(value) => (
                      <>
                        <p dir="auto" className="model-transcript">
                          {value}
                        </p>
                        <button
                          type="button"
                          className="btn small-btn"
                          disabled={value === text}
                          onClick={() => {
                            setText(value)
                            setStage('ready')
                            input.current?.focus()
                          }}
                        >
                          Use transcription
                        </button>
                      </>
                    )}
                  />
                )}
                <p>Use the checked text as the source for a reference entry or flashcard.</p>
                <div className="scan-buttons">
                  <button
                    className="btn"
                    onClick={() => useText(true)}
                    disabled={!ready}
                    title={'Create flashcard (' + modifierKey + '+Shift+Enter)'}
                    aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
                  >
                    <GalleryVerticalEnd size={16} />
                    Create flashcard
                  </button>
                  <button
                    className="btn primary"
                    onClick={() => useText(false)}
                    disabled={!ready}
                    title={'New reference entry (' + modifierKey + '+Enter)'}
                    aria-keyshortcuts="Control+Enter Meta+Enter"
                  >
                    <FileText size={16} />
                    New reference entry
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </section>
    </dialog>
  )
}
