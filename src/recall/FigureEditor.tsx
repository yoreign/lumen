import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Eye, Image as ImageIcon, Pencil, RefreshCw, SquareDashed, Trash2, Undo2, X } from 'lucide-react'
import { editable } from '../utils'
import { adjustMask, drawMask, maskAt, maskStyle, maxMasks, pointOnImage, type Point } from './masks'
import FigureView from './FigureView'
import type { Figure, Mask } from './types'

interface EditorProps {
  figure: Figure
  imageData?: string
  focusOnMount: boolean
  getBlob: (id: string) => Promise<Blob>
  onChange: (figure: Figure) => void
  onReplace: () => void
  onRemove: () => void
}

interface Gesture {
  pointer: number
  start: Point
  index: number
  original?: Mask
  resize: boolean
}

const arrows: Record<string, Point> = {
  ArrowLeft: { x: -0.01, y: 0 },
  ArrowRight: { x: 0.01, y: 0 },
  ArrowUp: { x: 0, y: -0.01 },
  ArrowDown: { x: 0, y: 0.01 },
}

export default function FigureEditor({
  figure,
  imageData,
  focusOnMount,
  getBlob,
  onChange,
  onReplace,
  onRemove,
}: EditorProps) {
  const [preview, setPreview] = useState(false)
  const [selected, setSelected] = useState(0)
  const [drag, setDrag] = useState<Mask[]>()
  const [history, setHistory] = useState<Mask[][]>([])
  const layer = useRef<HTMLDivElement>(null)
  const add = useRef<HTMLButtonElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const focusAfterEdit = useRef(false)
  const { masks } = figure
  const current = masks[selected]

  useLayoutEffect(() => {
    if (!focusOnMount) return
    add.current?.focus({ preventScroll: true })
    add.current?.closest('section')?.scrollIntoView({ block: 'nearest' })
  }, [focusOnMount])

  useLayoutEffect(() => {
    if (!focusAfterEdit.current) return
    focusAfterEdit.current = false
    const mask = layer.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    const target = mask ?? add.current
    target?.focus({ preventScroll: true })
    mask?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [masks])

  function commit(next: Mask[], index: number, remember = true) {
    if (remember) setHistory((past) => [...past.slice(-19), masks])
    focusAfterEdit.current = true
    setSelected(index)
    setPreview(false)
    onChange({ ...figure, masks: next })
  }

  function undo() {
    const last = history.at(-1)
    if (!last || gesture.current) return
    setHistory(history.slice(0, -1))
    commit(last, Math.max(0, Math.min(selected, last.length - 1)), false)
  }

  function remove(index: number) {
    const next = masks.filter((_, i) => index !== i)
    commit(next, Math.max(0, Math.min(index, next.length - 1)))
  }

  function key(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.metaKey || event.ctrlKey || event.altKey || gesture.current) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      if (!event.repeat) remove(index)
    } else if (arrows[event.key]) {
      event.preventDefault()
      const next = [...masks]
      next[index] = adjustMask(next[index], arrows[event.key], event.shiftKey)
      commit(next, index)
    }
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || gesture.current) return
    const target = event.target as HTMLElement
    const mask = target.closest<HTMLElement>('[data-lc-mask]')
    const index = mask ? Number(mask.dataset.lcMask) : masks.length
    if (index >= maxMasks) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = {
      pointer: event.pointerId,
      index,
      start: pointOnImage(event, event.currentTarget.getBoundingClientRect()),
      original: masks[index],
      resize: !!target.closest('[data-lc-grip]'),
    }
    setSelected(index)
  }

  function cancel() {
    gesture.current = null
    setDrag(undefined)
    setSelected((index) => Math.max(0, Math.min(index, masks.length - 1)))
  }

  // Keep pointer previews in memory. Only a finished gesture updates the saved draft.
  function update(event: PointerEvent<HTMLDivElement>, finish: boolean) {
    if (gesture.current?.pointer !== event.pointerId) return
    const { index, start, original, resize } = gesture.current
    const bounds = event.currentTarget.getBoundingClientRect()
    const end = pointOnImage(event, bounds)
    const delta = { x: end.x - start.x, y: end.y - start.y }
    const tap = Math.hypot(delta.x * bounds.width, delta.y * bounds.height) < 4
    const next = [...masks]
    next[index] = original
      ? adjustMask(original, delta, resize)
      : tap
        ? maskAt(start)
        : drawMask(start, end)
    if (finish) {
      gesture.current = null
      setDrag(undefined)
      if (original && !delta.x && !delta.y) {
        layer.current
          ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
          ?.focus({ preventScroll: true })
      } else commit(next, index)
    } else setDrag(next)
  }

  return (
    <section
      className="lc-editor"
      aria-label="Flashcard image"
      onKeyDown={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === 'z' &&
          !event.shiftKey &&
          !editable(event.target)
        ) {
          event.preventDefault()
          if (!event.repeat) undo()
        }
      }}
    >
      <header className="between">
        <h3>
          <ImageIcon size={16} /> Image
          {!!masks.length && (
            <span>
              {masks.length} {masks.length === 1 ? 'mask' : 'masks'}
            </span>
          )}
        </h3>
        <div className="row">
          <button
            type="button"
            className="icon-btn"
            aria-label="Replace image"
            title="Replace image"
            onClick={onReplace}
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Remove image"
            title="Remove image"
            onClick={onRemove}
          >
            <X size={17} />
          </button>
        </div>
      </header>
      <FigureView figure={figure} imageData={imageData} getBlob={getBlob} revealed={!preview}>
        {preview ? undefined : (
          <div
            ref={layer}
            className="lc-mask-layer"
            onPointerDown={start}
            onPointerMove={(event) => update(event, false)}
            onPointerUp={(event) => update(event, true)}
            onPointerCancel={cancel}
            onLostPointerCapture={() => {
              if (gesture.current) cancel()
            }}
          >
            {(drag ?? masks).map((mask, index) => (
              <button
                key={index}
                type="button"
                data-lc-mask={index}
                aria-label={'Mask ' + (index + 1)}
                aria-pressed={index === selected}
                aria-describedby="lc-mask-keys"
                className="lc-mask"
                style={maskStyle(mask)}
                onFocus={() => setSelected(index)}
                onClick={() => setSelected(index)}
                onKeyDown={(event) => key(event, index)}
              >
                <span>{index + 1}</span>
                {index === selected && <i data-lc-grip />}
              </button>
            ))}
          </div>
        )}
      </FigureView>
      <div className="lc-mask-tools row">
        <button
          type="button"
          ref={add}
          className="btn small-btn"
          disabled={masks.length >= maxMasks}
          onClick={() => {
            const y = 0.5 + [0, -1, 1, -2, 2][masks.length % 5] * 0.18
            const x = [0.5, 0.2, 0.8, 0.35, 0.65, 0.12, 0.88, 0.25][Math.floor(masks.length / 5)]
            commit([...masks, maskAt({ x, y })], masks.length)
          }}
        >
          <SquareDashed size={15} /> Add mask
        </button>
        {current && !preview && (
          <button
            type="button"
            className="icon-btn"
            title="Remove selected mask"
            aria-label="Remove selected mask"
            onClick={() => remove(selected)}
          >
            <Trash2 size={16} />
          </button>
        )}
        {!!history.length && !preview && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Undo mask change"
            title="Undo mask change (Ctrl or ⌘ + Z)"
            onClick={undo}
          >
            <Undo2 size={16} />
          </button>
        )}
        <button
          type="button"
          className="inline-action"
          aria-pressed={preview}
          onClick={() => setPreview(!preview)}
        >
          {preview ? <Pencil size={15} /> : <Eye size={15} />}
          {preview ? 'Edit masks' : 'Preview'}
        </button>
      </div>
      <p id="lc-mask-keys">
        {masks.length >= maxMasks && 'All 40 masks in use. '}
        {preview ? (
          'This is what you’ll see before revealing the answer.'
        ) : !masks.length ? (
          'Masks are optional. Add one to hide a label until you reveal the answer.'
        ) : (
          <>
            <span className="lc-mask-key-hint">
              Move a mask with the arrow keys. Hold Shift to resize. Delete removes it.
            </span>
            <span className="lc-mask-touch-hint">
              Drag a mask to move it. Pull the corner dot to resize it.
            </span>
          </>
        )}
      </p>
      {current && !preview && (
        <span role="status" className="sr-only">
          Mask {selected + 1}. Left {Math.round(current.x * 100)}%, top {Math.round(current.y * 100)}%,
          width {Math.round(current.w * 100)}%, height {Math.round(current.h * 100)}%.
        </span>
      )}
      {!!masks.length && (
        <label>
          <span>
            Clues before reveal <small>Optional · read aloud with a screen reader</small>
          </span>
          <input
            aria-label="Clues before reveal"
            maxLength={800}
            value={figure.cue ?? ''}
            placeholder="Describe the visible clues without giving the answer"
            onChange={(e) => onChange({ ...figure, cue: e.target.value || undefined })}
          />
        </label>
      )}
      <label>
        <span>
          Image description <small>Optional{masks.length ? ' · read after reveal' : ''}</small>
        </span>
        <input
          aria-label="Image description"
          value={figure.description ?? ''}
          maxLength={500}
          placeholder="Describe the image for screen readers"
          onChange={(event) => onChange({ ...figure, description: event.target.value || undefined })}
        />
      </label>
    </section>
  )
}
