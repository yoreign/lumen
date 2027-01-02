import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import {
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  ImagePlus,
  Maximize,
  Scan,
  ScanText,
  X,
} from 'lucide-react'
import { maxSide } from '../figures'
import type { ReaderProps, Source } from '../types'
import { relativeCrop, type ScanPage } from './ocr'
import Transcription from './Transcription'
import {
  adjust,
  draw,
  exportCrop,
  fit,
  initialCrop,
  point,
  whole,
  type Crop,
  type Graphic,
  type Handle,
  type Point,
} from './crop'
import './capture.css'

export type CaptureTarget = { items: Graphic[]; index: number; source: Source; forText?: boolean }
type Props = Pick<ReaderProps, 'book' | 'onFigure' | 'onNote' | 'onCard'> & {
  target: CaptureTarget
  close: () => void
  scan?: ScanPage
}
type Drag = { id: number; start: Point; mode: Handle; original: Crop }
const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

export default function Capture({ book, target, onFigure, close, scan, onNote, onCard }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLCanvasElement>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const drag = useRef<Drag | undefined>(undefined)
  const submitting = useRef(false)
  const [index, setIndex] = useState(target.index)
  const graphic = target.items[index]
  const { size, media } = graphic
  const [crop, setCrop] = useState(() => (target.forText ? whole(size) : initialCrop(graphic)))
  const [transcribe, setTranscribe] = useState(false)
  const area = useMemo(() => relativeCrop(crop, size), [crop, size])
  const forText = !!(scan && target.forText)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const full = crop.width === size.width && crop.height === size.height
  const fullLabel = book.format === 'pdf' ? 'Full page' : 'Full image'
  const source = (book.format === 'pdf' ? 'Page ' : 'Section ') + target.source.page
  const output = fit(crop, maxSide)

  useLayoutEffect(() => {
    if (transcribe) return
    const el = dialog.current!
    el.showModal()
    frame.current?.focus({ preventScroll: true })
    return () => el.close()
  }, [transcribe])

  useLayoutEffect(() => {
    if (transcribe) return
    try {
      draw(page.current!, media, whole(size), 1600)
      setUnavailable(false)
    } catch {
      setUnavailable(true)
    }
  }, [graphic, transcribe])

  useLayoutEffect(() => {
    if (unavailable || transcribe) return
    try {
      draw(preview.current!, media, crop, 460)
    } catch {
      setUnavailable(true)
    }
  }, [crop, media, unavailable, transcribe])

  function change(next: Crop) {
    setError('')
    setCrop(next)
  }
  function switchImage(next: number) {
    setIndex(next)
    change(initialCrop(target.items[next]))
    frame.current?.focus({ preventScroll: true })
  }
  function fullPage() {
    change(whole(size))
    frame.current?.focus({ preventScroll: true })
  }

  async function submit() {
    if (submitting.current || unavailable || drag.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const image = await exportCrop(media, crop)
      if (!dialog.current?.open) return
      await onFigure(target.source, image)
      close()
    } catch (error) {
      submitting.current = false
      setBusy(false)
      setError(
        error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : 'Unable to capture the image. Try another area.',
      )
    }
  }

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    event.stopPropagation()
    if (event.nativeEvent.isComposing || busy || event.metaKey || event.ctrlKey || drag.current) return
    if (event.key.toLowerCase() === 'f') {
      event.preventDefault()
      fullPage()
      return
    }
    if (scan && !unavailable && event.key.toLowerCase() === 't') {
      event.preventDefault()
      if (!event.repeat) setTranscribe(true)
      return
    }
    if (event.target !== frame.current || unavailable) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat) {
        if (forText) setTranscribe(true)
        else void submit()
      }
      return
    }
    const direction = arrows[event.key]
    if (!direction) return
    event.preventDefault()
    const step = event.altKey ? 1 : Math.max(1, Math.round(Math.max(size.width, size.height) / 100))
    change(
      adjust(size, crop, event.shiftKey ? 'se' : 'move', {
        x: direction.x * step,
        y: direction.y * step,
      }),
    )
  }

  const position = (event: PointerEvent<HTMLDivElement>) =>
    point(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect(), size)

  function start(event: PointerEvent<HTMLDivElement>) {
    if (busy || unavailable || drag.current || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    const mode = (event.target as HTMLElement).dataset.handle as Handle | undefined
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId,
      start: position(event),
      original: crop,
      mode: !mode || (full && mode === 'move') ? 'draw' : mode,
    }
    setDragging(true)
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const info = drag.current
    if (!info || event.pointerId !== info.id) return
    const to = position(event)
    const delta = { x: to.x - info.start.x, y: to.y - info.start.y }
    if (info.mode === 'draw' && (Math.abs(delta.x) < 2 || Math.abs(delta.y) < 2)) return
    change(adjust(size, info.original, info.mode, delta, info.start))
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    if (event.type === 'pointerup') move(event)
    else change(drag.current.original)
    drag.current = undefined
    setDragging(false)
  }

  const shape = {
    '--ratio': size.width / size.height,
    '--x': (100 * crop.x) / size.width + '%',
    '--y': (100 * crop.y) / size.height + '%',
    '--w': (100 * crop.width) / size.width + '%',
    '--h': (100 * crop.height) / size.height + '%',
  } as CSSProperties

  if (transcribe && scan)
    return (
      <Transcription
        book={book}
        source={target.source}
        area={area}
        scan={scan}
        back={() => setTranscribe(false)}
        close={close}
        onNote={onNote}
        onCard={onCard}
      />
    )

  return (
    <dialog
      className="reader-capture"
      data-scan={!!scan}
      ref={dialog}
      aria-labelledby="figure-title"
      aria-busy={busy}
      onKeyDown={keyboard}
      onCancel={(event) => {
        event.preventDefault()
        if (!submitting.current) close()
      }}
    >
      <header>
        <span className="capture-icon">
          <Scan size={21} />
        </span>
        <div>
          <h2 id="figure-title">{forText ? 'Choose a text area' : 'Capture diagram'}</h2>
          <p className="truncate">
            {source} · {book.title}
          </p>
        </div>
        {target.items.length > 1 && (
          <div className="capture-browse">
            <button
              className="icon-btn"
              aria-label="Previous illustration"
              disabled={index === 0 || busy}
              onClick={() => switchImage(index - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <span>
              {index + 1} / {target.items.length}
            </span>
            <button
              className="icon-btn"
              aria-label="Next illustration"
              disabled={index === target.items.length - 1 || busy}
              onClick={() => switchImage(index + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}
        <button
          className="icon-btn"
          disabled={busy}
          onClick={close}
          aria-label="Cancel capture"
          title="Cancel (Esc)"
        >
          <X size={18} />
        </button>
      </header>
      <div className="capture-stage">
        <div
          ref={frame}
          className="capture-frame"
          role="group"
          aria-label="Crop area"
          aria-describedby="capture-help capture-position"
          aria-keyshortcuts={
            'ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Enter F' +
            (scan ? ' T' : '')
          }
          tabIndex={0}
          style={shape}
          data-full={full}
          data-dragging={dragging}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
        >
          <canvas ref={page} aria-hidden />
          <div className="capture-shade" aria-hidden>
            <i />
          </div>
          <div className="capture-rect" data-handle="move" aria-hidden>
            {['nw', 'ne', 'sw', 'se'].map((corner) => (
              <span key={corner} data-handle={corner} />
            ))}
          </div>
        </div>
      </div>
      <div className="capture-details">
        <div className="capture-preview">
          <h3>{scan ? 'Selected area' : 'Flashcard preview'}</h3>
          <div>
            <canvas ref={preview} role="img" aria-label="Selected image" />
          </div>
        </div>
        <div className="capture-size">
          <span>
            {output.width} × {output.height} px
          </span>
          <button
            disabled={busy || unavailable}
            title={fullLabel + ' (f)'}
            aria-keyshortcuts="F"
            onClick={fullPage}
          >
            <Maximize size={14} />
            {fullLabel}
          </button>
        </div>
        <p className="capture-tip">
          {full
            ? 'Drag on the image to select an area.'
            : 'Drag the frame to move it. Pull a corner to resize, or drag outside to start again.'}
        </p>
        <div className="capture-keys" aria-hidden>
          <span>
            <kbd>← ↑ ↓ →</kbd> Move
          </span>
          <span>
            <kbd>Shift</kbd> + arrows · Resize
          </span>
        </div>
        <p id="capture-help" className="reader-announce">
          Arrows move the crop. Shift and arrows resize from the bottom right. Hold Alt for single
          pixels. F selects the full image. {scan && 'T recognizes printed English on this device.'}
          {forText ? ' Enter also starts recognition.' : ' Enter drafts an image flashcard.'} Escape
          cancels.
        </p>
        <span id="capture-position" className="reader-announce" aria-live="polite">
          {!dragging &&
            'Left ' +
              crop.x +
              ', top ' +
              crop.y +
              ', width ' +
              crop.width +
              ', height ' +
              crop.height +
              ' of ' +
              size.width +
              ' by ' +
              size.height +
              ' pixels.'}
        </span>
        {(error || unavailable) && (
          <p role="alert">
            {unavailable ? 'This illustration could not be displayed. Try another one.' : error}
          </p>
        )}
        <div className="capture-choices">
          {scan && (
            <>
              <p>Text recognition runs on this device for printed English.</p>
              <button
                className={forText ? 'btn capture-submit' : 'btn'}
                aria-keyshortcuts="T"
                aria-label="Read text"
                title="Read printed English in this area (t)"
                disabled={busy || unavailable || dragging}
                onClick={() => setTranscribe(true)}
              >
                <ScanText size={16} />
                Read text
                {forText ? <CornerDownLeft size={15} /> : <kbd>t</kbd>}
              </button>
            </>
          )}
          <button
            className={forText ? 'btn' : 'btn capture-submit'}
            disabled={busy || unavailable || dragging}
            onClick={() => void submit()}
            title={'Use image for a flashcard' + (forText ? '' : ' (Enter)')}
          >
            <ImagePlus size={16} />
            {busy ? 'Preparing image…' : 'Use image'}
            {!forText && <CornerDownLeft size={15} />}
          </button>
        </div>
      </div>
    </dialog>
  )
}
