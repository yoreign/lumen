import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  List,
  Maximize2,
  Minimize2,
  NotebookPen,
  Quote,
  Redo2,
  ScanText,
  Search,
  TextSelect,
  Undo2,
} from 'lucide-react'
import { getPalette, watchAppearance } from '../appearance'
import { useWorkspace } from '../context'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { markColor, type MarkColor, type MarkStyle } from '../marks'
import { fromHighlight, onPage, passagePlace, samePassage } from '../passages'
import type { Highlight, ReaderProps, Source } from '../types'
import { editable, uid } from '../utils'
import { entryForSource, entrySource, sourcesOf } from '../zettel/references'
import { develop } from '../zettel/roles'
import { DisplayMenu, PagePicker, PassageActions, readDisplay, type Clip } from './Controls'
import ReaderPanel, { type Panel } from './Panel'
import { useBookSearch } from './Find'
import { selectedText } from './text'
import { JoinBar, JoinedLines, canAdd, combine, extensionIssue } from './JoinedPassages'
import { scrollFraction, useBook, usePage, usePosition, useWidth, type Location } from './useDocument'
import { bookmarkAt, byPosition, describePlace, type Bookmark } from './Bookmarks'
import { movePassage, showPassage, type PassageCursor, type PassageMove } from './passages'
import { notesAt, useNoteAnchors, type NoteChoices } from './noteAnchors'
import Capture, { type CaptureTarget } from './Capture'
import { available, graphics } from './crop'
import { emptyTrail, remember, retrace, type Place } from './jumps'
import { pdfLinkAt } from './pdfLinks'
import { finishPdfDrag } from './pdfDrag'
import './reader.css'

const previewHelp =
  'Esc returns without changing your reading place. Turning a page or jumping to another location updates it.'

const jumpButtons = [
  { direction: 'back', name: 'Back', key: ',', Icon: Undo2 },
  { direction: 'forward', name: 'Forward', key: '.', Icon: Redo2 },
] as const

export default function Reader(props: ReaderProps) {
  return <OpenBook key={props.book.id} {...props} />
}

function OpenBook(props: ReaderProps) {
  const { book, active, target, highlights, notes, onNote, onCard, onHighlight, onPosition, onClose } =
    props
  const pdf = book.format === 'pdf'
  const label = pdf ? 'Page' : 'Section'
  const initial = target?.bookId === book.id ? target : undefined
  const checkingSource = !!(initial && props.checkingSource)
  const [location, locate] = useState<Location>({ page: initial?.page || book.page, focus: initial })
  const [trail, setTrail] = useState(emptyTrail)
  const departure = useRef<Place | undefined>(undefined)
  const { page } = location
  const [focused, setFocused] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [panel, setPanel] = useState<Panel>()
  const [marginRequest, setMarginRequest] = useState<{ source?: Source }>()
  const [preferences, setPreferences] = useState(false)
  const [display, setDisplay] = useState(readDisplay)
  const palette = useSyncExternalStore(watchAppearance, getPalette)
  const autoTheme = palette === 'day' ? 'paper' : 'night'
  const [clip, setClip] = useState<Clip>()
  const [held, hold] = useState<Source[]>([])
  const joining = held.length > 0
  const [extending, setExtending] = useState(false)
  const [choices, setChoices] = useState<NoteChoices>()
  const [capture, setCapture] = useState<CaptureTarget>()
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [previewMark, setPreviewMark] = useState<Highlight>()
  const [notice, setNotice] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const draggingText = useRef(false)
  const cursor = useRef<PassageCursor | undefined>(undefined)
  const pendingSelection = useRef<Location | undefined>(undefined)
  const lastFocus = useRef<Source | undefined>(undefined)
  const width = useWidth(root)
  const windowWidth = useWidth(viewport)
  const narrow = width < 880
  const compactTools = width < 690 || (narrow && navigator.maxTouchPoints > 0)
  const { doc, problem } = useBook(props, attempt)
  const pages = doc?.pages || book.pages
  const search = useBookSearch(doc, book.id, panel === 'search')
  const sectionWidth = pdf
    ? Math.round(
        (Math.min(900, Math.max(1, windowWidth - (windowWidth < 520 ? 16 : 64))) * display.scale) / 100,
      )
    : 1
  const { loaded, error, mounted } = usePage(doc, surface, page, sectionWidth)
  const media = useMemo(() => (loaded ? graphics(loaded.content, pdf) : []), [loaded, pdf])
  const marks = useMemo(
    () => highlights.filter((mark) => mark.bookId === book.id),
    [book.id, highlights],
  )
  const { data, show, edit } = useWorkspace()
  const selectedSource = clip?.source
  const candidate = useMemo(
    () => (joining && selectedSource ? combine(data, held, selectedSource) : undefined),
    [held, selectedSource, data],
  )
  const selectedEntry = !joining && clip ? entryForSource(data, clip.source) : undefined
  const markId = joining
    ? held[0].highlightId
    : (clip?.source.highlightId ?? selectedEntry?.source?.highlightId)
  const selectedMark = markId ? marks.find((m) => m.id === markId) : undefined
  // Hidden color has no paint, tap target or gap in recall mode. Its
  // original span is still available to the margin and recoloring.
  const pageMarks = useMemo(
    () => marks.filter((mark) => onPage(mark, page) && !mark.hidden),
    [marks, page],
  )
  // Editing can preview the color on the actual page. Hit testing, recall,
  // export and all entry actions still use the committed marks.
  const paintedMarks = useMemo(() => {
    if (!previewMark || panel !== 'notebook' || hidden.size || !onPage(previewMark, page))
      return pageMarks
    const others = pageMarks.filter((mark) => mark.id !== previewMark.id)
    return previewMark.hidden ? others : [...others, previewMark]
  }, [previewMark, pageMarks, panel, hidden, page])
  const related = useMemo(
    () => notes.filter((note) => sourcesOf(note).some((source) => source.bookId === book.id)),
    [book.id, notes],
  )
  const pageNotes = useMemo(
    () =>
      related
        .flatMap((note) =>
          sourcesOf(note)
            .filter((source) => source.bookId === book.id && onPage(source, page))
            .map((source) => (source === note.source ? note : { ...note, source })),
        )
        .sort(
          (a, b) =>
            (a.source?.start ?? Infinity) - (b.source?.start ?? Infinity) || b.updated - a.updated,
        ),
    [related, book.id, page],
  )
  // A bare mark already has its own tap target. Only comments need
  // an additional note underline over the same words.
  const annotated = useMemo(
    () =>
      pageNotes.filter(
        (note) =>
          note.role !== 'reference' || note.body.trim() || note.question || !note.source?.highlightId,
      ),
    [pageNotes],
  )
  const anchors = useNoteAnchors(
    loaded?.page === page ? loaded.index : undefined,
    annotated,
    book.format,
    display.noteMarks && !hidden.size,
  )
  const { scroll, record, preview, snapshot } = usePosition({
    active,
    loaded,
    location,
    marks: paintedMarks,
    held,
    selected: clip?.source.parts ? clip.source : undefined,
    query: panel === 'search' ? search.query : '',
    panelOpen: !!panel,
    viewport,
    fraction: initial ? (initial.fraction ?? 0) : book.fraction,
    onPosition,
    onMissingAnchor: () => setNotice('Reference not found. Showing the start of this section.'),
    checkingSource,
    hidden,
  })
  const checking = preview !== undefined
  const currentFraction = preview ?? (page === book.page ? book.fraction : 0)

  // Opening the review dialog or hiding a color leaves the current passage
  // intact. Drop the temporary focus only after its saved record disappears.
  useLayoutEffect(() => {
    const source = location.focus
    if (
      (source?.entryId && !entryForSource(data, source)) ||
      (source?.highlightId && !marks.some((mark) => mark.id === source.highlightId))
    )
      locate({ ...location, focus: undefined })
    if (hidden.size && [...hidden].some((id) => !pageMarks.some((mark) => mark.id === id)))
      setHidden(new Set(pageMarks.filter((mark) => hidden.has(mark.id)).map((mark) => mark.id)))
  }, [location, marks, notes, pageMarks, hidden])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 2200)
    return () => clearTimeout(timer)
  }, [notice])

  const canSelect = active && !capture && !problem && !error && !hidden.size && !(narrow && panel)
  function liveSelection(): Clip | undefined {
    // The user can select real words while PDF.js is still painting figures.
    // Only inspect the attached page, with the same text root as its eventual index.
    const current = mounted.current
    if (!canSelect || !viewport.current || current?.page !== page || !current.host.isConnected) return
    const content = pdf ? current.host.querySelector<HTMLElement>('.textLayer') : current.host
    const selected = content && selectedText(content, viewport.current)
    if (!selected) return
    const { rect, ...passage } = selected
    return { rect, source: { ...passage, bookId: book.id, page } }
  }

  function clearClip(keepPicker = false) {
    pendingSelection.current = undefined
    if (!keepPicker) cursor.current = undefined
    setClip(undefined)
    setChoices(undefined)
    const selection = window.getSelection()
    if (selection?.anchorNode && surface.current?.contains(selection.anchorNode))
      selection.removeAllRanges()
  }

  function closeActions() {
    setNotice('')
    clearClip()
    if (choices) viewport.current?.focus({ preventScroll: true })
  }

  function linkedNotes() {
    if (choices && !choices.point) return closeActions()
    if (hidden.size) return setNotice('Reveal highlights to view linked notes')
    if (!pageNotes.length) return setNotice('No linked notes for this ' + label.toLowerCase())
    clearClip()
    setPreferences(false)
    if (narrow) setPanel(undefined)
    setChoices({ notes: [...new Map(pageNotes.map((note) => [note.id, note])).values()] })
  }

  function pageSource(): Source {
    const fraction = loaded?.page === page ? scrollFraction(viewport.current) : 0
    return { bookId: book.id, page, quote: '', ...(fraction ? { fraction } : {}) }
  }

  function visit(next: Location, fraction = next.focus?.fraction ?? 0, mode: 'read' | 'check' = 'read') {
    if (next.page < 1 || next.page > pages) return
    clearClip()
    if (narrow) setPanel(undefined)
    if (hidden.size) setHidden(new Set())
    setPreferences(false)
    locate(next)
    record(next.page, fraction, mode)
  }

  function follow(next: Location, fraction?: number) {
    if (!Number.isInteger(next.page) || next.page < 1 || next.page > pages) return
    departure.current = snapshot()
    visit(next, fraction)
  }

  // For a jump within one section, compare positions after usePosition has
  // applied the anchor. Repeated clicks on the same spot are not new places.
  useLayoutEffect(() => {
    const from = departure.current
    if (!from) return
    departure.current = undefined
    const to = snapshot()
    setTrail((current) => remember(current, from, to))
  }, [location])

  function returnTo(direction: keyof typeof trail) {
    if (!trail[direction].length) return
    const step = retrace(trail, direction, snapshot())
    if (!step) {
      setTrail({ ...trail, [direction]: [] })
      setNotice('Already at this place')
      return
    }
    const { page, focus, anchor, fraction, across } = step.dest
    const deleted =
      (focus?.highlightId && !marks.some((mark) => mark.id === focus.highlightId)) ||
      (focus?.entryId && !notes.some((note) => note.id === focus.entryId))
    setTrail(step.next)
    visit({ page, focus: deleted ? undefined : focus, anchor, restoreAcross: across }, fraction)
    viewport.current?.focus({ preventScroll: true })
  }

  function readHere() {
    if (!checking || !loaded || loaded.page !== page || (panel && narrow)) return
    const box = viewport.current
    const fraction = box && box.scrollHeight > box.clientHeight ? scrollFraction(box) : preview
    record(page, fraction, 'read')
    viewport.current?.focus({ preventScroll: true })
    setNotice('Reading place updated')
  }

  // Each history entry supplies a stable target. Revisiting identical text or
  // the same bookmark after scrolling still needs a fresh jump.
  const lastSource = useRef(initial)
  useEffect(() => {
    if (initial === lastSource.current) return
    lastSource.current = initial
    setTrail(emptyTrail)
    if (initial)
      visit({ page: initial.page, focus: initial }, initial.fraction, checkingSource ? 'check' : 'read')
    else if (checking) visit({ page: book.page }, book.fraction)
  }, [initial])

  useEffect(() => {
    if (!loaded || loaded.page !== page || !active || panel === 'search') return
    if (location.focus && lastFocus.current !== location.focus) {
      viewport.current?.focus({ preventScroll: true })
      lastFocus.current = location.focus
    }
  }, [loaded, page, location.focus, panel, active])

  useEffect(() => {
    if (props.helpOpen) return
    if (!active || !loaded) {
      cursor.current = undefined
      setClip(undefined)
      setChoices(undefined)
      return
    }
    function select() {
      if (draggingText.current) return
      const selection = liveSelection()
      if (selection) setChoices(undefined)
      setClip(
        (previous) => selection || (canSelect && previous?.source.highlightId ? previous : undefined),
      )
    }
    function outside(e: PointerEvent) {
      if (!(e.target instanceof Element)) return
      if (compactTools && cursor.current && surface.current?.contains(e.target)) return
      if (!e.target.closest('.reader-actions')) {
        cursor.current = undefined
        setClip(undefined)
        setChoices(undefined)
      }
      if (!controls.current?.contains(e.target)) setPreferences(false)
    }
    function focusOutside(e: FocusEvent) {
      if (!(e.target instanceof Element) || e.target.closest('.reader-actions')) return
      setChoices(undefined)
      // Moving to the notebook by keyboard hands C and P to the focused
      // row. A previous highlight must not win over that deliberate move.
      if (e.target.closest('.reader-notebook')) {
        if (window.getSelection()?.isCollapsed) cursor.current = undefined
        setClip((current) => (current?.source.highlightId ? undefined : current))
      }
    }
    document.addEventListener('selectionchange', select)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', focusOutside)
    // PDF.js can expose selectable spans before the canvas finishes painting.
    // Catch selections made while this page was still rendering.
    // Help focuses its own search field, which can collapse the native
    // selection. Recreate it before handing passage shortcuts back.
    if (clip && !clip.source.highlightId && canSelect && !liveSelection()) {
      const range = loaded.index.locate(clip.source)
      if (range) {
        window.getSelection()?.removeAllRanges()
        window.getSelection()?.addRange(range)
      }
    }
    select()
    return () => {
      document.removeEventListener('selectionchange', select)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', focusOutside)
    }
  }, [active, props.helpOpen, loaded, page, book.id, compactTools, canSelect])

  // During a PDF drag the native selection can briefly span the entire
  // page. Wait for the final endpoint before placing actions so they can't
  // cover the mouseup target. A drag can finish outside the reading area.
  useLayoutEffect(() => {
    if (!pdf || !canSelect) return
    const listeners = new AbortController()
    const { signal } = listeners
    function cancel() {
      draggingText.current = false
    }
    function release(event: PointerEvent) {
      if (!draggingText.current || event.pointerType !== 'mouse' || event.button !== 0) return
      cancel()
      finishPdfDrag(event)
      setClip(liveSelection())
    }
    document.addEventListener('pointerup', release, { signal })
    document.addEventListener('pointercancel', cancel, { signal })
    window.addEventListener('blur', cancel, { signal })
    return () => {
      cancel()
      listeners.abort()
    }
  }, [pdf, canSelect, page])

  function chooseText(direction: PassageMove = 1, extend = false) {
    if (!loaded || !viewport.current || hidden.size || (panel && narrow)) return
    if (doc?.scan && !loaded.index.text.trim()) {
      captureDiagram(true)
      return
    }
    const fresh = !cursor.current
    if (fresh) setExtending(false)
    cursor.current = movePassage(
      loaded.content,
      loaded.index,
      viewport.current,
      direction,
      extend,
      cursor.current,
    )
    if (!cursor.current) {
      setNotice('No selectable text. Press m to add a page comment.')
      return
    }
    const selected = liveSelection()
    if (!selected) cursor.current = undefined
    setClip(selected)
    if (fresh && !joining) setNotice(compactTools ? '' : '↑ ↓ to move · Shift + ↑ ↓ to extend')
  }

  // PDF.js may paint the first line before the page index is ready. Honor
  // that first S once, unless the user moved on or made a selection by hand.
  useLayoutEffect(() => {
    if (!pendingSelection.current) return
    if (!canSelect || pendingSelection.current !== location) {
      pendingSelection.current = undefined
      return
    }
    if (loaded?.page !== page) return
    pendingSelection.current = undefined
    if (!liveSelection()) chooseText()
  }, [canSelect, loaded, location])

  function captureDiagram(forText = false) {
    if (!loaded || !viewport.current || loaded.page !== page || capture) return
    const figures = available(media, viewport.current)
    if (!figures.items.length) {
      setNotice('This ' + label.toLowerCase() + ' has no images ready to capture.')
      return
    }
    clearClip()
    setPreferences(false)
    setCapture({ ...figures, source: pageSource(), forText })
  }

  function cancelJoin() {
    hold([])
    closeActions()
    viewport.current?.focus({ preventScroll: true })
  }

  function addPart() {
    const current = (clip || liveSelection())?.source
    if (!current) return setNotice('Select text first. Press s to start.')
    // Reselecting the same words is equivalent to tapping their saved mark.
    const source = !joining && selectedMark ? fromHighlight(selectedMark) : current
    if (!canAdd(held, source)) return setNotice('Finish this entry before starting another.')
    if (source.start == null || source.end == null)
      return setNotice('Select the exact words to start a new joined highlight.')
    const error = joining ? combine(data, held, source).error : extensionIssue(data, source)
    if (error) return setNotice(error)
    hold([...held, source])
    clearClip(true)
    setExtending(false)
    setNotice('')
    viewport.current?.focus({ preventScroll: true })
  }

  function highlight(color?: MarkColor, style?: MarkStyle) {
    const selected = clip || liveSelection()
    // + holds a selection for another one. If the reader finishes there,
    // the last held passage is still a valid endpoint.
    const pending = !selected && held.length > 1 ? held.at(-1) : undefined
    let source = selected?.source ?? pending
    if (!source)
      return setNotice(
        joining ? 'Choose another passage first.' : 'Select text first. Press s to start.',
      )
    const rect = selected?.rect ?? loaded?.index.locate(source)?.getBoundingClientRect()
    if (joining) {
      const result = combine(data, pending ? held.slice(0, -1) : held, source)
      if (!result.source) return setNotice(result.error)
      const issue = extensionIssue(data, held[0])
      if (issue) return setNotice(issue)
      source = result.source
    }
    // An earlier excerpt becomes the first page of the citation. Resolve
    // its existing owner at the original location until the save commits.
    const entry = entryForSource(data, joining && held[0].highlightId ? held[0] : source)
    const duplicate = entry
      ? marks.find((mark) => mark.id === entry.source?.highlightId)
      : marks.find((mark) => samePassage(fromHighlight(mark), source))
    // Keep the passage available immediately, including while IndexedDB
    // is busy. Only a completed write should announce that it was saved.
    const paint = {
      color: color ?? markColor(duplicate?.color ?? 'yellow'),
      style: style === 'highlight' ? undefined : (style ?? duplicate?.style),
    }
    const { highlightId: _highlightId, ...locator } = source
    const mark = duplicate
      ? {
          ...duplicate,
          ...(joining ? { ...locator, fraction: undefined } : {}),
          ...paint,
          hidden: undefined,
        }
      : { ...locator, entryId: entry?.id ?? source.entryId, id: uid(), ...paint }
    if (joining) hold([])
    // Keep the touch picker docked. Replacing it with the footer would
    // reflow a long chapter and dismiss the mark as if the user scrolled.
    clearClip(compactTools)
    setExtending(false)
    if (rect) setClip({ source: fromHighlight(mark), rect })
    setNotice('')
    const place = source.parts
      ? passagePlace(source, book.format)
      : (book.format === 'pdf' ? 'p. ' : 'Section ') + source.page
    onHighlight(mark, () => setNotice('Saved to this book’s reference note · ' + place))
  }

  function create(kind: 'note' | 'main' | 'card' | 'margin' | 'study' | 'pin' | 'cite') {
    if (joining) return setNotice('Highlight or underline the joined passages first, or cancel.')
    const selection = (clip || liveSelection())?.source
    const entry = selection && entryForSource(data, selection)
    const passage = (entry && entrySource(entry)) ?? selection
    setNotice('')
    clearClip()
    if (kind === 'margin') {
      setPreferences(false)
      if (hidden.size) setHidden(new Set())
      setPanel('notebook')
      setMarginRequest({ source: passage })
      return
    }
    if (kind === 'cite') {
      if (passage) props.onCite(passage)
      return
    }
    if (kind === 'pin') {
      if (passage) props.onPin(passage)
      return
    }
    if (kind === 'study') {
      if (passage) props.onStudy(passage)
      return
    }
    const source = passage || pageSource()
    if (kind === 'main') entry ? show(develop(entry)) : edit({ source })
    else if (kind === 'note') onNote(source)
    else onCard(source)
  }

  function scrollBy(direction: number, amount = 0.82) {
    const box = viewport.current
    if (!box) return
    if (direction < 0 && box.scrollTop <= 1) visit({ page: page - 1 }, 1)
    else if (direction > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 1)
      visit({ page: page + 1 })
    else box.scrollBy({ top: direction * Math.max(75, box.clientHeight * amount) })
  }

  const bookmarks = book.bookmarks || []
  function scrollRange() {
    const box = viewport.current
    return box ? Math.max(0, box.scrollHeight - box.clientHeight) : undefined
  }
  const current = bookmarkAt(bookmarks, page, currentFraction, scrollRange())
  function toggleBookmark() {
    if (loaded?.page !== page) return
    const box = viewport.current
    const travel = scrollRange()
    // Scroll events are debounced. Read the physical position at the keypress,
    // keeping the logical position for a page that fits without scrolling.
    const fraction = travel ? scrollFraction(box) : currentFraction
    const place = bookmarkAt(bookmarks, page, fraction, travel)
    if (place) {
      props.onBookmarks(bookmarks.filter((item) => item !== place))
      setNotice('Bookmark removed')
    } else {
      const name = describePlace(viewport.current, label + ' ' + page)
      props.onBookmarks([...bookmarks, { page, fraction, label: name }].sort(byPosition))
      setNotice('Bookmark added · Shift+B to view')
    }
  }

  function jump(place: Bookmark) {
    setPanel(undefined)
    follow({ page: place.page }, place.fraction)
  }

  function focus() {
    clearClip()
    setPreferences(false)
    setPanel(undefined)
    setFocused((value) => !value)
  }

  const canMask =
    !joining && !!pageMarks.length && 'highlights' in CSS && typeof Highlight === 'function'
  const recallLabel = hidden.size ? 'Reveal highlights' : 'Hide highlights'
  function recall() {
    if (!canMask) return
    clearClip()
    setPanel(undefined)
    setPreferences(false)
    if (hidden.size) {
      setHidden(new Set())
      setNotice('')
    } else {
      setHidden(new Set(pageMarks.map((mark) => mark.id)))
      setNotice('Tap a gap or press Space to reveal')
    }
  }

  function toggle(name: Panel) {
    setNotice('')
    if (clip?.source.highlightId) clearClip()
    setChoices(undefined)
    setPreferences(false)
    if (hidden.size) setHidden(new Set())
    setPanel((current) => (current === name ? undefined : name))
  }

  useStudyKeys(active && !capture, (e) => {
    if (['Shift', 'Control', 'Meta', 'Alt'].includes(e.key)) return
    // Preserve letter case. Some keyboard layouts report the unshifted
    // letter alongside Shift, while Caps Lock can produce uppercase alone.
    const key = e.key.length > 1 ? e.key.toLowerCase() : e.shiftKey ? e.key.toUpperCase() : e.key
    const waiting = pendingSelection.current === location
    if (key !== 's') pendingSelection.current = undefined
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Escape' && e.target instanceof Element && e.target.closest('.reader-margin')) {
      e.preventDefault()
      if (narrow) setPanel(undefined)
      requestAnimationFrame(() => viewport.current?.focus({ preventScroll: true }))
      return
    }
    if (editable(e.target) && !(e.key === 'Escape' && panel === 'search')) return
    if (!hidden.size && e.key === ' ' && e.target instanceof Element && e.target.closest('button,a'))
      return
    const press = (fn: () => void) => {
      e.stopPropagation()
      e.preventDefault()
      if (!e.repeat || key === 'j' || key === 'k') fn()
    }
    // Keep the requested selection, but never run a follow-up action against
    // a passage that hasn't appeared yet or silently create a page-only note.
    if (
      waiting &&
      ['arrowup', 'arrowdown', 'H', 'm', 'L', 'p', 'c', 'x', 'n', 'F', 'u', '+'].includes(key) &&
      !liveSelection()
    ) {
      pendingSelection.current = location
      return press(() => setNotice('Preparing text. Try again when the selection appears.'))
    }
    if (key === 'escape')
      press(() => {
        if (joining) cancelJoin()
        else if (clip || choices) closeActions()
        else if (preferences) setPreferences(false)
        else if (panel) setPanel(undefined)
        else if (hidden.size) recall()
        else if (focused) focus()
        else onClose()
      })
    else if (key === ',' || key === '.') press(() => returnTo(key === ',' ? 'back' : 'forward'))
    else if (bookmarks.length && /^[1-9]$/.test(key))
      press(() => {
        const place = [...bookmarks].sort(byPosition)[Number(key) - 1]
        if (place) jump(place)
      })
    else if (key === 'b') press(toggleBookmark)
    else if (key === 'B') press(() => toggle('bookmarks'))
    else if (key === 's')
      press(() => {
        if (loaded?.page === page) chooseText()
        else if (canSelect) pendingSelection.current = location
      })
    else if (key === 'i') press(captureDiagram)
    else if (cursor.current && (key === 'arrowup' || key === 'arrowdown'))
      press(() => chooseText(key === 'arrowup' ? -1 : 1, e.shiftKey || (compactTools && extending)))
    else if (key === 'z') press(focus)
    else if (key === 'm') press(() => create('margin'))
    else if (key === 'x' && (clip || liveSelection())) press(() => create('main'))
    else if (key === 'N') press(linkedNotes)
    else if (key === 'L' && (clip || liveSelection())) press(() => create('cite'))
    else if (key === 'p' && (clip || liveSelection())) press(() => create('pin'))
    else if (key === 'F')
      press(() => {
        if (clip || liveSelection()) create('study')
        else setNotice('Select text to study in Flow.')
      })
    else if (key === 'R' && checking) press(readHere)
    else if ((key === 'r' && canMask) || (key === ' ' && hidden.size)) press(recall)
    else if (key === 'f' || key === '/') press(() => toggle('search'))
    else if (key === 'a')
      press(() => {
        if (clip?.source.highlightId) clearClip()
        setChoices(undefined)
        setPreferences((prev) => !prev)
      })
    else if (key === 'h' || key === 'arrowleft' || key === '[') press(() => visit({ page: page - 1 }))
    else if (key === 'l' || key === 'arrowright' || key === ']') press(() => visit({ page: page + 1 }))
    else if (key === 'k' || key === 'j') press(() => scrollBy(key === 'k' ? -1 : 1, 0.26))
    else if (key === ' ') press(() => scrollBy(e.shiftKey ? -1 : 1))
    else if (key === 'H') press(() => highlight(undefined, 'highlight'))
    else if (key === 'u') press(() => highlight(undefined, 'underline'))
    else if (key === '+') press(addPart)
    else if (key === 'n' || key === 'c') press(() => create(key === 'n' ? 'note' : 'card'))
  })

  const issue = problem || error
  const picker = compactTools && clip && active ? cursor.current : undefined
  const picking = !!picker
  // Holding and saving a passage adds or removes the Join bar. Remeasure
  // after that reflow so the toolbar cannot land on the joined words.
  const actionSource = candidate?.source ?? clip?.source
  useLayoutEffect(() => {
    const area = viewport.current
    if (!area || !loaded || compactTools || !actionSource?.parts || !clip) return
    const update = () => {
      const rect = loaded.index.visibleRect(actionSource, area, clip.rect)
      if (!rect) return
      setClip((last) => {
        if (last?.source !== clip.source) return last
        const { x, y, width, height } = last.rect
        return rect.x === x && rect.y === y && rect.width === width && rect.height === height
          ? last
          : { ...last, rect }
      })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(area)
    observer.observe(loaded.content)
    return () => observer.disconnect()
  }, [actionSource, loaded, compactTools, clip?.source])
  useLayoutEffect(() => {
    const box = viewport.current
    if (!picking || !box || !loaded) return
    // Reflow may move the selected line when the phone turns or the controls
    // first open. Keep that line visible without locking ordinary scrolling.
    const keepVisible = () => {
      const current = cursor.current
      if (current?.root === loaded.content) showPassage(box, loaded.index, current)
    }
    keepVisible()
    const observer = new ResizeObserver(keepVisible)
    observer.observe(box)
    return () => observer.disconnect()
  }, [picking, loaded, joining])
  const completed = page === pages && book.fraction === 1 && book.page === page
  return (
    <div
      className="reader"
      ref={root}
      data-focus={focused}
      data-picking={picking}
      onPointerDownCapture={() => {
        pendingSelection.current = undefined
      }}
      data-theme={display.theme === 'auto' ? autoTheme : display.theme}
      data-moonlight={display.theme === 'auto' && palette === 'moonlight' ? '' : undefined}
      data-format={book.format}
    >
      <div className="reader-toolbar">
        <button
          aria-label="Close reader"
          title={checking ? 'Return to previous view (Esc)' : 'Close reader (Esc)'}
          className="icon-btn"
          onClick={onClose}
        >
          <ArrowLeft size={18} />
        </button>
        <div className="reader-name">
          <strong>{book.title}</strong>
          <small>{book.author}</small>
        </div>
        {(trail.back.length > 0 || trail.forward.length > 0) && (
          <div className="reader-jumps" role="group" aria-label="Book jumps">
            {jumpButtons.map(({ direction, name, key, Icon }) => {
              const dest = trail[direction].at(-1)
              const hint = dest ? ' to ' + label.toLowerCase() + ' ' + dest.page : ' in book'
              return (
                <button
                  key={direction}
                  className="icon-btn"
                  type="button"
                  aria-label={name + ' in book'}
                  aria-keyshortcuts={key}
                  title={name + hint + ' (' + key + ')'}
                  disabled={!dest}
                  onClick={() => returnTo(direction)}
                >
                  <Icon size={17} />
                </button>
              )
            })}
          </div>
        )}
        <button
          aria-label={current ? 'Remove bookmark' : 'Add bookmark'}
          className="icon-btn reader-bookmark"
          title={current ? 'Remove bookmark (b)' : 'Save bookmark (b)'}
          disabled={!loaded}
          aria-pressed={!!current}
          onClick={toggleBookmark}
        >
          <BookmarkIcon size={17} fill={current ? 'currentColor' : 'none'} />
        </button>
        <button
          aria-label="Contents"
          className="icon-btn"
          title="Contents"
          aria-pressed={panel === 'contents' || panel === 'bookmarks'}
          onClick={() => toggle('contents')}
        >
          <List size={19} />
        </button>
        <button
          aria-label="Find in book"
          className="icon-btn"
          title="Find in book (f)"
          aria-pressed={panel === 'search'}
          onClick={() => toggle('search')}
        >
          <Search size={18} />
        </button>
        <div className="reader-prefs" ref={controls}>
          <button
            aria-label="Reading preferences"
            className="icon-btn"
            title="Reading preferences (a)"
            aria-expanded={preferences}
            onClick={() => setPreferences(!preferences)}
          >
            Aa
          </button>
          {preferences && (
            <DisplayMenu
              pdf={pdf}
              settings={display}
              close={() => setPreferences(false)}
              update={(next) => {
                setDisplay(next)
                try {
                  localStorage.setItem('lumen.reader', JSON.stringify(next))
                } catch {
                  /* Private mode. */
                }
              }}
            />
          )}
        </div>
        <button
          aria-label="Margin"
          aria-pressed={panel === 'notebook'}
          className="btn reader-toggle"
          title="Margin · Add comment (m)"
          onClick={() => toggle('notebook')}
        >
          <NotebookPen size={16} />
          <span>Margin</span>
        </button>
        <button
          className={focused ? 'btn reader-exit' : 'icon-btn reader-focus'}
          aria-label={focused ? 'Exit focus' : 'Focus reader'}
          title={focused ? 'Exit focus (z)' : 'Focus reader (z)'}
          onClick={focus}
        >
          {focused ? (
            <>
              <Minimize2 size={16} />
              <span>Exit focus</span>
            </>
          ) : (
            <Maximize2 size={17} />
          )}
        </button>
      </div>
      {joining && (
        <JoinBar
          held={held}
          candidate={candidate}
          finish={() => highlight()}
          undo={() => hold(held.slice(0, -1))}
          cancel={cancelJoin}
        />
      )}
      <div className="reader-main">
        <div className="reader-canvas" inert={!!panel && narrow}>
          {checking && (
            <div
              className="reader-check"
              role="region"
              aria-label="Citation preview"
              title={previewHelp}
            >
              <Quote size={16} />
              <div className="reader-check-place" id="reader-check-place">
                <strong>Citation preview</strong>
                <span>
                  Saved at {label.toLowerCase()} {book.page} ·{' '}
                  {Math.round((100 * (book.page - 1 + book.fraction)) / book.pages)}%
                </span>
                <span className="reader-announce">{previewHelp}</span>
              </div>
              <span className="reader-check-hint">
                Esc to return · Page turns and jumps update your place
              </span>
              <button
                aria-keyshortcuts="Shift+R"
                title={'Set this as your reading place (Shift+R). ' + previewHelp}
                disabled={loaded?.page !== page}
                onClick={readHere}
              >
                Read from here <kbd aria-hidden>Shift + R</kbd>
              </button>
            </div>
          )}
          <div
            className="reader-scroll"
            ref={viewport}
            tabIndex={0}
            aria-label="Reading area"
            aria-keyshortcuts={
              'H J K L S Shift+H Shift+L U Plus M N X C P Shift+N Shift+F I , . ?' +
              (checking ? ' Shift+R' : '')
            }
            aria-describedby={checking ? 'reader-check-place' : undefined}
            aria-description="Use h and l for previous and next, j and k to scroll, and ? for shortcuts. Comma goes back after a jump, period goes forward. Press s to select a passage or open the crop on a scanned page. Use up and down to move. Hold Shift to extend. Shift+H highlights, u underlines and + holds a passage to join with the next selection. Shift+L cites it in an existing main note, n opens the reference entry editor, Shift+N lists linked notes here, m adds a comment, x creates a main note, c creates a flashcard, p sends the passage to Studio and Shift+F studies a selection in Flow. Press i to capture a diagram. In PDF capture, t reads printed English."
            role="region"
            onScroll={() => {
              scroll()
              if (choices) setChoices(undefined)
              // Holding a passage removes the dock and changes the scroll
              // range. Keep its keyboard cursor ready for the next arrow.
              if (!clip) return
              // Saving clears the native selection, but reflowing the toolbar
              // or picker must not dismiss the saved mark while it is visible.
              if (clip.source.highlightId && loaded?.page === page && viewport.current) {
                const rect = loaded.index.visibleRect(clip.source, viewport.current, clip.rect)
                if (rect) {
                  if (!compactTools) setClip({ ...clip, rect })
                  return
                }
              }
              const selection = liveSelection()
              if (!selection) cursor.current = undefined
              setClip(selection)
            }}
          >
            <div
              className="reader-surface"
              ref={surface}
              data-recall={!!hidden.size}
              data-serif={display.serif}
              style={{ '--reader-size': display.fontSize + 'px' } as CSSProperties}
              onPointerDown={(event) => {
                draggingText.current =
                  pdf &&
                  canSelect &&
                  !picker &&
                  event.pointerType === 'mouse' &&
                  event.button === 0 &&
                  event.target instanceof HTMLSpanElement
                // Retain the selection until the new tap has a passage. Touch
                // scrolling remains native and can still dismiss an old clip.
                if (picker && event.button === 0) event.preventDefault()
              }}
              onClick={(event) => {
                if (
                  (picker ||
                    (joining &&
                      compactTools &&
                      !hidden.size &&
                      canSelect &&
                      window.getSelection()?.isCollapsed)) &&
                  event.detail > 0
                )
                  return chooseText({ x: event.clientX, y: event.clientY }, extending)
                const button =
                  event.target instanceof Element && event.target.closest<HTMLElement>('.reader-ref')
                if (button)
                  return follow({ page: Number(button.dataset.page), anchor: button.dataset.anchor })
                if (!loaded || loaded.page !== page) return
                const link =
                  pdf &&
                  !hidden.size &&
                  pdfLinkAt(loaded.content, event.target, event.clientX, event.clientY)
                if (link && event.target instanceof HTMLButtonElement) return follow(link)
                if (!window.getSelection()?.isCollapsed) return
                const hit = loaded.index.hitTest(pageMarks, event.clientX, event.clientY)
                const mark = hit?.mark
                if (mark && hidden.has(mark.id)) {
                  setHidden(new Set([...hidden].filter((id) => id !== mark.id)))
                  setNotice('')
                  return
                }
                const linked = notesAt(anchors, event.clientX, event.clientY)
                if (link && !mark && !linked.length) return follow(link)
                if (linked.length || link)
                  setChoices({
                    notes: linked,
                    link: link || undefined,
                    point: { x: event.clientX, y: event.clientY },
                  })
                if (hit) setClip({ source: fromHighlight(hit.mark), rect: hit.rect })
              }}
            />
            {loaded?.page === page && !hidden.size && paintedMarks.some((m) => m.parts) && (
              <JoinedLines index={loaded.index} marks={paintedMarks} selected={markId} />
            )}
            {issue ? (
              <div className="reader-message" role="alert">
                <BookOpen size={28} />
                <p>{issue}</p>
                <button className="btn" onClick={() => setAttempt(attempt + 1)}>
                  Try again
                </button>
              </div>
            ) : !loaded ? (
              <div className="reader-message" role="status">
                Opening {label.toLowerCase()}…
              </div>
            ) : (
              pdf &&
              !loaded.index.text.trim() && (
                <p className="reader-scanned">
                  This page has no selectable text. Press s to choose an area for recognition, i for a
                  diagram or n for a page note.
                </p>
              )
            )}
          </div>
          <div className="reader-bottom">
            <div className="reader-progress" aria-hidden="true">
              <i
                style={{
                  width: Math.min(100, Math.max(0, ((page - 1 + currentFraction) / pages) * 100)) + '%',
                }}
              />
            </div>
            <div className="reader-text-tools">
              {doc?.scan && loaded && !loaded.index.text.trim() && (
                <button
                  className="reader-mask"
                  aria-label="Read text from scan"
                  aria-keyshortcuts="S"
                  title="Select an area for English text recognition (s)"
                  onClick={() => captureDiagram(true)}
                >
                  <ScanText size={16} />
                  <span>Read text</span>
                </button>
              )}
              {!!loaded?.index.text.trim() && !hidden.size && (
                <button
                  className="reader-mask reader-select"
                  aria-label="Select text"
                  aria-keyshortcuts="S"
                  title={
                    compactTools
                      ? 'Select a passage by tapping text (s)'
                      : 'Select text with the keyboard (s)'
                  }
                  onClick={() => chooseText()}
                >
                  <TextSelect size={16} />
                  <span>Select text</span>
                </button>
              )}
              {canMask && (
                <button
                  className="reader-mask"
                  title={recallLabel + ' (r)'}
                  aria-label={recallLabel}
                  aria-pressed={!!hidden.size}
                  onClick={recall}
                >
                  {hidden.size ? <Eye size={16} /> : <EyeOff size={16} />} <span>{recallLabel}</span>
                </button>
              )}
            </div>
            <button
              className="icon-btn"
              aria-label={'Previous ' + label.toLowerCase()}
              aria-keyshortcuts="H ArrowLeft"
              title={'Previous (h or ←)' + (checking ? ' · Updates your reading place' : '')}
              disabled={page <= 1}
              onClick={() => visit({ page: page - 1 })}
            >
              <ChevronLeft size={18} />
            </button>
            <PagePicker page={page} pages={pages} label={label} visit={(page) => follow({ page })} />
            <button
              className="icon-btn"
              aria-label={'Next ' + label.toLowerCase()}
              aria-keyshortcuts="L ArrowRight"
              title={'Next (l or →)' + (checking ? ' · Updates your reading place' : '')}
              disabled={page >= pages}
              onClick={() => visit({ page: page + 1 })}
            >
              <ChevronRight size={18} />
            </button>
            <div className="reader-end-tools">
              {(pdf || media.length > 0) && (
                <button
                  className="reader-mask"
                  aria-label="Capture diagram"
                  aria-keyshortcuts="I"
                  title={
                    pdf
                      ? 'Capture a diagram (i) or read text (i then t)'
                      : 'Capture diagram for a flashcard (i)'
                  }
                  disabled={!loaded || !media.length}
                  onClick={() => captureDiagram()}
                >
                  <ImagePlus size={17} />
                  <span>Capture diagram</span>
                </button>
              )}
              {page === pages && !issue && loaded && (
                <button
                  className="reader-finish"
                  title="Mark book as read"
                  aria-label={completed ? 'Mark book as read' : 'Finish book'}
                  disabled={completed}
                  onClick={() => {
                    const box = viewport.current
                    if (box) box.scrollTop = box.scrollHeight
                    record(pages, 1, 'read')
                    setNotice('Book marked as read')
                  }}
                >
                  <Check size={15} /> {completed ? 'Read' : 'Finish'}
                </button>
              )}
            </div>
          </div>
        </div>
        {panel && doc && (
          <>
            {narrow && (
              <button
                aria-label="Dismiss panel"
                className="reader-scrim"
                onClick={() => setPanel(undefined)}
              />
            )}
            <ReaderPanel
              {...props}
              panel={panel}
              readingArea={viewport}
              marginRequest={marginRequest}
              previewMark={setPreviewMark}
              onMarginHandled={() => setMarginRequest(undefined)}
              doc={doc}
              marks={marks}
              related={related}
              page={page}
              anchor={location.anchor}
              pageSource={pageSource}
              current={current}
              jump={jump}
              toggleBookmark={toggleBookmark}
              switchPanel={setPanel}
              search={search}
              onVisit={(page, focus, anchor, point) => follow({ page, focus, anchor, point })}
              onClose={() => setPanel(undefined)}
            />
          </>
        )}
      </div>
      {capture && active && (
        <Capture
          book={book}
          target={capture}
          onFigure={props.onFigure}
          onNote={onNote}
          onCard={onCard}
          scan={doc?.scan}
          close={() => setCapture(undefined)}
        />
      )}
      {(clip || choices) && root.current && active && (
        <PassageActions
          clip={clip}
          entry={selectedEntry}
          choices={choices}
          compact={compactTools}
          picker={
            picker && {
              first: picker.current === 0,
              last: picker.current === picker.ranges.length - 1,
              extending,
              toggle: () => setExtending(!extending),
              move: (step) => chooseText(step, extending),
            }
          }
          follow={follow}
          openNote={props.openNote}
          bounds={root.current.getBoundingClientRect()}
          highlight={highlight}
          mark={selectedMark}
          join={clip && canAdd(held, clip.source) ? addPart : undefined}
          joining={joining}
          joined={candidate?.source}
          visitPart={(part) => follow({ page: part.page, focus: { ...part, bookId: book.id } })}
          note={() => create('note')}
          main={() => create('main')}
          card={() => create('card')}
          margin={() => create('margin')}
          study={() => create('study')}
          pin={() => create('pin')}
          close={joining ? cancelJoin : closeActions}
        />
      )}
      <span className="reader-announce" aria-live="polite">
        {cursor.current && clip
          ? 'Selected. ' + clip.source.quote
          : location.focus?.quote
            ? 'Source. ' + location.focus.quote
            : label + ' ' + page + ' of ' + pages}
      </span>
      {notice && (
        <span className="reader-notice" role="status">
          <Check size={15} />
          {notice}
        </span>
      )}
    </div>
  )
}
