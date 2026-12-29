import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { ReaderProps, Source } from '../types'
import { loadDocument, type ReadingDocument } from './document'
import { paintRanges, textIndex, type TextIndex } from './text'

export type Location = { page: number; focus?: Source; anchor?: string }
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
  useLayoutEffect(() => {
    setError('')
    setLoaded(undefined)
    const node = surface.current
    if (!doc || !node || !width) return
    const controller = new AbortController()
    const host = document.createElement('div')
    host.className = 'reader-body'
    node.append(host)
    doc
      .render(host, page, width, controller.signal)
      .then((content) => {
        if (!controller.signal.aborted) setLoaded({ content, page, index: textIndex(content) })
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(message(reason))
      })
    return () => {
      controller.abort()
      host.remove()
    }
  }, [surface, doc, page, width])
  return { loaded, error }
}

export function scrollFraction(box: HTMLElement | null) {
  if (!box) return 0
  const remaining = box.scrollHeight - box.clientHeight
  return remaining > 0 ? Math.max(0, Math.min(1, box.scrollTop / remaining)) : 0
}

export function usePosition({
  loaded,
  location,
  marks,
  query,
  viewport,
  fraction,
  onPosition,
  hidden,
}: {
  loaded: LoadedPage | undefined
  location: Location
  marks: ReaderProps['highlights']
  hidden: Set<string>
  query: string
  viewport: RefObject<HTMLElement | null>
  fraction: number
  onPosition: ReaderProps['onPosition']
}) {
  const track = useRef({ page: location.page, fraction })
  const scrollLimit = useRef(0)
  const previous = useRef<Location | undefined>(undefined)
  const timer = useRef<number | undefined>(undefined)
  const write = useRef(onPosition)
  write.current = onPosition

  function record(page: number, fraction: number, immediate = false) {
    clearTimeout(timer.current)
    track.current = { page, fraction }
    if (immediate) {
      timer.current = undefined
      write.current(page, fraction)
      return
    }
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      write.current(page, fraction)
    }, 240)
  }

  useEffect(() => {
    function flush() {
      if (timer.current != null) {
        clearTimeout(timer.current)
        timer.current = undefined
        write.current(track.current.page, track.current.fraction)
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  function scroll() {
    const box = viewport.current
    if (!box || !loaded || loaded.page !== location.page) return
    const remaining = box.scrollHeight - box.clientHeight
    if (remaining > 0 && remaining === scrollLimit.current) {
      const fraction = scrollFraction(box)
      if (Math.abs(fraction - track.current.fraction) > 0.0001) record(loaded.page, fraction)
    }
  }

  useLayoutEffect(() => {
    const box = viewport.current
    if (!box || !loaded || loaded.page !== location.page) return
    const { focus, anchor } = location
    const initial = !previous.current
    const fresh = previous.current !== location
    previous.current = location
    const selected = focus && loaded.index.locate(focus)
    const target =
      anchor &&
      Array.from(loaded.content.querySelectorAll<HTMLElement>('[data-anchor-id]')).find(
        (el) => el.dataset.anchorId === anchor,
      )
    const rect = (selected || target || undefined)?.getBoundingClientRect()
    scrollLimit.current = box.scrollHeight - box.clientHeight
    if (fresh) box.scrollLeft = 0
    if (fresh && rect) {
      box.scrollTop += rect.top - box.getBoundingClientRect().top - box.clientHeight * 0.25
      if (rect.left > box.getBoundingClientRect().right)
        box.scrollLeft = rect.left - box.getBoundingClientRect().left - 40
    } else {
      box.scrollTop = track.current.fraction * scrollLimit.current
    }
    if (fresh && (rect || (initial && focus))) record(loaded.page, scrollFraction(box))
    // Typography, images, the notebook and focus mode can change the length of
    // a section without replacing its DOM. Do not persist a temporary clamp.
    const observer = new ResizeObserver(() => {
      const limit = box.scrollHeight - box.clientHeight
      if (limit !== scrollLimit.current) {
        scrollLimit.current = limit
        box.scrollTop = track.current.fraction * limit
      }
    })
    observer.observe(box)
    observer.observe(loaded.content)
    return () => observer.disconnect()
  }, [viewport, loaded, location])

  useLayoutEffect(() => {
    if (loaded?.page === location.page)
      return paintRanges(loaded.index, marks, query, hidden, location.focus)
  }, [loaded, marks, query, location, hidden])

  return { scroll, record }
}
