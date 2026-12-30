import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ImageOff, ZoomIn, ZoomOut } from 'lucide-react'
import { maskStyle } from './masks'
import type { Figure } from './types'
import './figure.css'

interface FigureViewProps {
  figure: Figure
  getBlob: (id: string) => Promise<Blob>
  imageData?: string
  revealed: boolean
  children?: ReactNode
}

/** Replacing the attachment discards the old URL, pan position and zoom together. */
export default function FigureView(props: FigureViewProps) {
  return <Picture key={props.figure.id} {...props} />
}

function Picture({ figure, imageData, getBlob, revealed, children }: FigureViewProps) {
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [zoom, setZoom] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef({ x: 0, y: 0 })
  const count = figure.masks.length
  const hidden = !revealed && count > 0
  const label = count + (count === 1 ? ' area' : ' areas')
  const src = imageData ?? url
  const alternative = hidden ? figure.cue?.trim() : figure.description?.trim()

  useEffect(() => {
    if (imageData) return
    let open = true
    let objectUrl: string | undefined
    getBlob(figure.id)
      .then((blob) => {
        if (!open) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => {
        if (open) setFailed(true)
      })
    return () => {
      open = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [imageData, figure.id, getBlob])

  useLayoutEffect(() => {
    const box = viewport.current
    if (!box) return
    box.scrollLeft = zoom ? (box.scrollWidth - box.clientWidth) / 2 : 0
    box.scrollTop = zoom ? (box.scrollHeight - box.clientHeight) / 2 : 0
  }, [zoom])

  if (failed)
    return (
      <div className="lc-image-error" role="alert">
        <ImageOff size={17} /> Image unavailable. Replace it in the flashcard editor.
      </div>
    )

  return (
    <figure
      className="lc-figure"
      style={{ '--lc-ratio': figure.width / figure.height } as CSSProperties}
    >
      <div
        className={'lc-image-viewport' + (zoom ? ' is-zoomed' : '')}
        ref={viewport}
        role={zoom ? 'region' : undefined}
        aria-label={zoom ? 'Enlarged image' : undefined}
        tabIndex={zoom ? 0 : undefined}
        onPointerDown={(event) => {
          if (!zoom || children || event.pointerType !== 'mouse' || event.button !== 0) return
          const box = event.currentTarget
          drag.current = { x: event.clientX + box.scrollLeft, y: event.clientY + box.scrollTop }
          box.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const box = event.currentTarget
          if (event.pointerType !== 'mouse' || !box.hasPointerCapture(event.pointerId)) return
          box.scrollLeft = drag.current.x - event.clientX
          box.scrollTop = drag.current.y - event.clientY
        }}
      >
        <div className="lc-image-plane">
          {src ? (
            <img
              src={src}
              draggable={false}
              alt={alternative || (hidden ? 'Study image with ' + label + ' hidden' : 'Study image')}
              onError={() => setFailed(true)}
            />
          ) : (
            <span role="status">Loading image…</span>
          )}
          {children ??
            figure.masks.map((mask, index) => (
              <span
                key={index}
                className={'lc-mask ' + (hidden ? 'is-hidden' : 'is-shown')}
                style={maskStyle(mask)}
                aria-hidden="true"
              >
                {hidden && index + 1}
              </span>
            ))}
        </div>
      </div>
      <figcaption>
        <span>
          {children
            ? zoom
              ? 'Use Preview to pan'
              : 'Drag or tap to hide a label'
            : count
              ? label + (hidden ? ' hidden' : ' revealed')
              : 'Study image'}
        </span>
        <button
          type="button"
          data-lc-zoom
          onClick={(event) => {
            setZoom(!zoom)
            if (event.detail) event.currentTarget.blur()
          }}
        >
          {zoom ? <ZoomOut size={15} /> : <ZoomIn size={15} />}
          {zoom ? 'Fit image' : 'Enlarge image'}
        </button>
      </figcaption>
      {!children && alternative && (
        <details className="lc-image-text">
          <summary>{hidden ? 'Read visible clues' : 'Read image description'}</summary>
          <p>{alternative}</p>
        </details>
      )}
    </figure>
  )
}
