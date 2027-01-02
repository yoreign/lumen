import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { ReaderProps, Source } from '../types'
import { loadDocument, type ReadingDocument } from './document'
import type { Place } from './jumps'
import { pdfPosition, type PdfPoint } from './pdfLinks'
import { paintRanges, textIndex, type TextIndex } from './text'

export type Location = {
  page: number
  focus?: Source
  anchor?: string
  point?: PdfPoint
  restoreAcross?: number
}
type LoadedPage = { index: TextIndex; content: HTMLElement; page: number }

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Unable to open this book.'

export function useBook({ book, getBlob }: ReaderProps, retry: number) {
  const [doc, setDoc] = useState<ReadingDocument>()
  const [problem, setProblem] = useState('')
  const getFile = useRef(getBlob)
  getFile.current = getBlob

  useEffect(() => {
    let disposed = false
    let active: ReadingDocument | undefined
    setProblem('')
    setDoc(undefined)
    async function open() {
      const blob = await getFile.current(book.id)
      if (disposed) return
      if (!blob) throw new Error('The book file is missing. Restore a backup that includes this book.')
      active = await loadDocument(blob, book.format)
      if (disposed) active.destroy()
      else setDoc(active)
    }
    open().catch((error) => {
      if (!disposed) setProblem(message(error))
    })
    return () => {
      disposed = true
      active?.destroy()
    }
  }, [book.id, book.format, retry])

  return { doc, problem }
}

export function useWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const observe = () => setWidth(node.clientWidth)
    observe()
    const observer = new ResizeObserver(observe)
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref])
  return width
}

export function usePage(
  doc: ReadingDocument | undefined,
  surface: RefObject<HTMLElement | null>,
  page: number,
  width: number,
) {
  const [loaded, setLoaded] = useState<LoadedPage>()
  const [error, setError] = useState('')
  const mounted = useRef<{ host: HTMLElement; page: number } | undefined>(undefined)
  useLayoutEffect(() => {
    setError('')
    setLoaded(undefined)
    const node = surface.current
    if (!doc || !node || !width) return
    const controller = new AbortController()
    const host = document.createElement('div')
    host.className = 'reader-body'
    node.append(host)
    mounted.current = { host, page }
    doc
      .render(host, page, width, controller.signal)
      .then((content) => {
        if (!controller.signal.aborted) setLoaded({ content, page, index: textIndex(content, page) })
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(message(reason))
      })
    return () => {
      mounted.current = undefined
      controller.abort()
      host.remove()
    }
  }, [surface, doc, page, width])
  return { loaded, error, mounted }
}

export function scrollFraction(box: HTMLElement | null) {
  if (!box) return 0
  const remaining = box.scrollHeight - box.clientHeight
  return remaining > 0 ? Math.max(0, Math.min(1, box.scrollTop / remaining)) : 0
}

function scrollAcross(box: HTMLElement) {
  const distance = box.scrollWidth - box.clientWidth
  return distance > 0 ? Math.max(0, Math.min(1, box.scrollLeft / distance)) : 0
}

export function usePosition({
  active,
  loaded,
  location,
  marks,
  held,
  selected,
  query,
  panelOpen,
  viewport,
  fraction,
  onPosition,
  onMissingAnchor,
  checkingSource,
  hidden,
}: {
  active: boolean
  loaded: LoadedPage | undefined
  location: Location
  marks: ReaderProps['highlights']
  held: Source[]
  selected?: Source
  hidden: Set<string>
  query: string
  panelOpen: boolean
  viewport: RefObject<HTMLElement | null>
  fraction: number
  onPosition: ReaderProps['onPosition']
  onMissingAnchor: () => void
  checkingSource: boolean
}) {
  const visibleFraction = useRef(fraction)
  const scrollLimit = useRef(0)
  const visibleAcross = useRef(0)
  const horizontalLimit = useRef(0)
  const followTarget = useRef(false)
  const updateLayout = useRef<(() => void) | undefined>(undefined)
  const previous = useRef<Location | undefined>(undefined)
  const pending = useRef<{ timer: number; save: () => void } | undefined>(undefined)
  // A citation check has its own scroll position for the progress indicator,
  // bookmarks and reflow. It must never queue a write, even on pagehide.
  const [preview, setPreview] = useState(checkingSource ? fraction : undefined)

  function flush() {
    const entry = pending.current
    if (!entry) return
    clearTimeout(entry.timer)
    pending.current = undefined
    entry.save()
  }

  function record(page: number, fraction: number, mode: 'scroll' | 'read' | 'check' = 'scroll') {
    visibleFraction.current = fraction
    if (mode === 'check' || (mode === 'scroll' && preview !== undefined)) {
      // Complete any real reading from the preceding history entry first.
      flush()
      setPreview(fraction)
      return
    }
    clearTimeout(pending.current?.timer)
    if (mode === 'read') {
      pending.current = undefined
      setPreview(undefined)
      onPosition(page, fraction)
      return
    }
    // Capture this history entry's writer and coordinates. Replacing the
    // location before a queued save fires must not consume a new citation.
    pending.current = { timer: window.setTimeout(flush, 240), save: () => onPosition(page, fraction) }
  }

  // A delayed scroll write must settle before Settings enables export.
  // Temporary citation previews never enqueue a position in the first place.
  useLayoutEffect(() => {
    if (!active) flush()
  }, [active])

  function scroll() {
    const box = viewport.current
    if (!box || !loaded || loaded.page !== location.page) return
    const remaining = box.scrollHeight - box.clientHeight
    if (remaining > 0 && remaining === scrollLimit.current) {
      const fraction = scrollFraction(box)
      if (Math.abs(fraction - visibleFraction.current) > 0.0001) {
        followTarget.current = false
        record(loaded.page, fraction)
      }
    }
    const horizontal = box.scrollWidth - box.clientWidth
    if (horizontal > 0 && horizontal === horizontalLimit.current)
      visibleAcross.current = scrollAcross(box)
  }

  // A key or click can open the margin, reflow the chapter or leave the book
  // before the next animation frame delivers its scroll event. Read the old
  // geometry in capture, while the original page and scroll range still exist.
  // Keep the same debounce and preview protections as a normal scroll.
  const beforeAction = useEffectEvent(() => {
    if (active) scroll()
  })
  useLayoutEffect(() => {
    const sync = () => beforeAction()
    const hide = () => {
      sync()
      flush()
    }
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    window.addEventListener('keydown', sync, options)
    window.addEventListener('click', sync, options)
    window.addEventListener('popstate', sync, options)
    window.addEventListener('pagehide', hide, options)
    return () => controller.abort()
  }, [])

  // The reader may be removed during a React commit. Wait for passive
  // cleanup before writing its last position to the shared library.
  useEffect(() => flush, [])

  function snapshot(): Place {
    const { page, focus, anchor } = location
    const box = loaded?.page === page && viewport.current
    // Read the actual offsets synchronously, even before a scroll event or
    // the debounced save. A page that fits can still be marked as finished.
    return {
      page,
      focus,
      anchor,
      fraction:
        box && box.scrollHeight > box.clientHeight ? scrollFraction(box) : visibleFraction.current,
      across: box && box.scrollWidth > box.clientWidth ? scrollAcross(box) : visibleAcross.current,
    }
  }

  // Reflow can occur after the reader has left citation preview. Record it
  // against the current route and mode, never the one from the first paint.
  const reflowed = useEffectEvent((page: number, fraction: number) => record(page, fraction))
  useLayoutEffect(() => {
    const box = viewport.current
    if (!box || !loaded || loaded.page !== location.page) return
    const { focus, anchor, point, restoreAcross } = location
    const initial = !previous.current
    const fresh = previous.current !== location
    previous.current = location
    // A return should retain a source's marking without snapping to that
    // source if the reader has since scrolled away from it.
    const seek = fresh && restoreAcross === undefined
    const selected = seek && focus && loaded.index.locate(focus)
    const findAnchor = () =>
      Array.from(loaded.content.querySelectorAll('[data-anchor-id]')).find(
        (el) => el.getAttribute('data-anchor-id') === anchor,
      )
    const target = seek && anchor ? findAnchor() : undefined
    if (seek && anchor && !target) onMissingAnchor()
    const exact = selected || target || undefined
    followTarget.current = !!exact && !loaded.content.classList.contains('textLayer')
    const rect = seek && point ? pdfPosition(loaded.content, point) : exact?.getBoundingClientRect()
    scrollLimit.current = box.scrollHeight - box.clientHeight
    horizontalLimit.current = box.scrollWidth - box.clientWidth
    if (fresh) visibleAcross.current = restoreAcross ?? 0
    if (fresh && rect) {
      const bounds = box.getBoundingClientRect()
      box.scrollTop += rect.top - bounds.top - box.clientHeight * 0.25
      const left = box.scrollLeft + rect.left - bounds.left
      box.scrollLeft = left > box.clientWidth - 16 ? left - 40 : 0
      visibleAcross.current = scrollAcross(box)
    } else {
      box.scrollTop = visibleFraction.current * scrollLimit.current
      box.scrollLeft = visibleAcross.current * horizontalLimit.current
    }
    if (fresh && (rect || (initial && focus))) {
      // A jump resolves its actual location only after the section mounts.
      // Commit that position immediately, so a reload after following a
      // chapter link cannot restore the temporary top-of-page position.
      const jump = (anchor || point) && preview === undefined && !checkingSource
      record(
        loaded.page,
        scrollLimit.current > 0 ? scrollFraction(box) : visibleFraction.current,
        jump ? 'read' : 'scroll',
      )
    }
    // Typography, images, the notebook and focus mode can change the length of
    // a section without replacing its DOM. Do not persist a temporary clamp.
    const resize = () => {
      const limit = box.scrollHeight - box.clientHeight
      if (limit !== scrollLimit.current) {
        scrollLimit.current = limit
        // Keep a verified EPUB passage or fragment in view while illustrations
        // decode. Once the learner scrolls, their new position takes precedence.
        const live = followTarget.current && (target && !target.isConnected ? findAnchor() : exact)
        if (live && limit > 0) {
          const top = live.getBoundingClientRect().top - box.getBoundingClientRect().top
          box.scrollTop += top - box.clientHeight * 0.25
          const fraction = scrollFraction(box)
          if (Math.abs(fraction - visibleFraction.current) > 0.0001) reflowed(loaded.page, fraction)
        } else box.scrollTop = visibleFraction.current * limit
      }
      const horizontal = box.scrollWidth - box.clientWidth
      if (horizontal !== horizontalLimit.current) {
        horizontalLimit.current = horizontal
        box.scrollLeft = visibleAcross.current * horizontal
      }
    }
    updateLayout.current = resize
    const observer = new ResizeObserver(resize)
    observer.observe(box)
    observer.observe(loaded.content)
    return () => {
      updateLayout.current = undefined
      observer.disconnect()
    }
  }, [viewport, loaded, location])

  // Opening or closing a drawer reflows an EPUB immediately. Resolve the new
  // scroll range before the user can scroll again, otherwise the next resize
  // notification can snap the reader back to an earlier search match.
  useLayoutEffect(() => {
    updateLayout.current?.()
  }, [panelOpen])

  useLayoutEffect(() => {
    if (loaded?.page === location.page)
      return paintRanges(loaded.index, marks, query, hidden, location.focus, held, selected)
  }, [loaded, marks, query, location, hidden, held, selected])

  return { scroll, record, preview, snapshot }
}
