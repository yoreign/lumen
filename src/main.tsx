import { entryForSource, entrySource, saveHighlight } from './zettel/references'
import { assignAddresses } from './zettel/branches'
import { fromHighlight } from './passages'
import { samePassage } from './passages'
import { trial } from './edition'
import { hasUnfinishedFlow } from './flowSession'
import { TimerProvider } from './FocusClock'
import {
  useSyncExternalStore,
  useLayoutEffect,
  useCallback,
  useMemo,
  useState,
  useEffect,
  useRef,
  lazy,
  Suspense,
} from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import './base.css'
import './moonlight.css'
import './appearance'
import { openLibrary, type Store } from './store'
import {
  Context,
  replace,
  noteCard,
  collectionActions,
  type CollectionUpdate,
  type Page,
  type Overlay,
  type DeletionTarget,
  type Workspace,
  type SavedItem,
} from './context'
import { RecoverWriting } from './storage/RecoverWriting'
import { blank } from './seed'
import {
  clearInterrupted,
  takeInterrupted,
  watchInterruptions,
  type Recovered,
} from './storage/interrupted'
import { Notice, type NoticeValue } from './Notice'
import { canPractice } from './recall/scheduler'
import { prepareFigure } from './figures'
import type { Source, Library, Write } from './types'
import type { Flashcard } from './recall/types'
import { dailyPlan } from './recall/daily'
import Shell from './Shell'
import { LoadBoundary, OpeningDialog } from './LoadBoundary'
import { getBoard } from './studio/boards'
import Jump from './navigation/Jump'
import Commands from './navigation/Commands'
import DraftEditor from './DraftEditor'
import CitePassage from './library/CitePassage'
import { noteList } from './navigation/notes'
import { useReadingBook } from './navigation/reading'
import { opening, remember, type Landing } from './navigation/start'
import { visit, visitHash, pushVisit, updateVisit, type Visit } from './navigation/visit'
import { TourProvider, useTour, practiceFor } from './tour/run'
import Desk from './Desk'
import { editable } from './utils'
import {
  afterSave,
  detachChangedEdits,
  detachDrafts,
  clearStudyDrafts,
  draftCount,
  watchDraftCount,
  protectDraftFigures,
  recoverDrafts,
} from './drafts'
const LibraryView = lazy(() => import('./library/LibraryView'))
const Dialogs = lazy(() => import('./Dialogs'))
const Reader = lazy(() => import('./reader/Reader'))
const Flashcards = lazy(() => import('./recall/Flashcards'))
const Review = lazy(() => import('./recall/Review'))
const Notes = lazy(() => import('./Notes'))
const Atlas = lazy(() => import('./Map'))
const Maps = lazy(() => import('./maps/Maps'))
const Bridge = lazy(() => import('./maps/Bridge'))
const Studio = lazy(() => import('./studio/Studio'))
const Discover = lazy(() => import('./discovery/Discover'))
const Compare = lazy(() => import('./lab/Compare'))
const StudyGuide = lazy(() => import('./tour/StudyGuide'))
const Flow = lazy(() => import('./Flow'))

const pages: Page[] = [
  'desk',
  'notes',
  'reader',
  'library',
  'atlas',
  'maps',
  'bridge',
  'flow',
  'studio',
  'cards',
  'review',
  'tour',
  'compare',
  'discover',
]
function getRoute(store: Store, start?: Landing) {
  const { target, checkingSource, options, noteList: from } = visit()
  const [name, ref] = visitHash().slice(1).split('/')
  const page = name ? (pages.find((p) => p === name) ?? 'desk') : (start?.page ?? 'desk')
  let id = ''
  try {
    id = name ? decodeURIComponent(ref ?? '') : (start?.id ?? '')
  } catch {
    /* invalid fragment, go to index */
  }
  // Resolve the most recent board only on arrival. A pin to another
  // board must not redirect study actions away from the visible editor.
  if (page === 'studio' && !id) id = getBoard(store.snapshot().data)?.id ?? ''
  return {
    page,
    id,
    list: page === 'notes' ? noteList(id, store.snapshot().data.notes, from) : '',
    target,
    checkingSource: !!checkingSource,
    options: options ?? {},
    key: history.state?.key ?? 0,
  }
}
function App({ store, recovered }: { store: Store; recovered: Recovered[] }) {
  const [recovery, setRecovery] = useState(recovered)
  useLayoutEffect(() => watchInterruptions(store), [store])
  const { data, status } = useSyncExternalStore(store.subscribe, store.snapshot)
  const [initialTrial] = useState(() => (trial ? data : undefined))
  const changedTrial = trial && initialTrial !== data
  // Every route that creates a main note shares the same save-time allocator,
  // including Flow, Studio, extraction and multi-note operations.
  const write = useCallback<Write>(
    (update, files) =>
      store.write((d) => {
        const next = update(d)
        if (next.notes === d.notes) return next
        const notes = assignAddresses(next.notes, next.noteHistory)
        return notes === next.notes ? next : { ...next, notes }
      }, files),
    [store],
  )
  const { run, update: updateTour, follow } = useTour()
  // Keep the same landing page when using Back to return to the plain URL.
  const reading = useReadingBook(data.books)
  const [start] = useState<Landing>(() =>
    trial ? { page: 'tour', id: '' } : opening(data, reading.book?.id),
  )
  const [route, setRoute] = useState(() => getRoute(store, start))
  const [reopened, reopen] = useState(0)
  const { page, id, target, options } = route
  useLayoutEffect(() => {
    if (page === 'reader' && !route.checkingSource && data.books.some((b) => b.id === id))
      reading.remember(id)
    else if (page === 'library' && !id) reading.remember('')
  }, [page, id, route.checkingSource])
  useEffect(() => {
    if (!route.checkingSource) remember(page, id)
  }, [page, id, route.checkingSource])
  const [jump, setJump] = useState(false)
  const [operation, setOperation] = useState<CollectionUpdate>()
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [returnReview, rememberReview] = useState<DeletionTarget>()
  // A same-tab rename can also rewrite the text of another note. Check
  // before presenting resume actions or matching an edit by record ID.
  const show = useCallback(
    (next: Overlay | null) => {
      if (
        next &&
        (next.kind === 'create' ||
          next.kind === 'search' ||
          ((next.kind === 'note' || next.kind === 'card') && !next.resume && next.draft.id))
      ) {
        if (detachChangedEdits(store.snapshot().data))
          toast('An item changed. Your earlier edit is a separate draft under New.')
      }
      setJump(false)
      if (next?.kind === 'removeNote' || next?.kind === 'removeMark') rememberReview(undefined)
      setOverlay(next)
    },
    [store],
  )
  const [notice, setNotice] = useState<NoticeValue>()
  const recent = useRef<SavedItem | undefined>(undefined)
  const hideNotice = useCallback(() => setNotice(undefined), [])
  const [now, setTime] = useState(Date.now)
  const available = !recovery.length && !jump && !operation && status !== 'restoring'
  const active = available && !overlay
  const plan = useMemo(
    () => dailyPlan(data.cards, data.logs, data.dailyNew, Math.max(now, Date.now())),
    [data.cards, data.logs, data.dailyNew, now],
  )
  const due = plan.cards
  function toast(text: string, item?: SavedItem) {
    if (item) recent.current = item
    setNotice({ text, item })
  }
  function openRecent() {
    const item = recent.current
    if (!item) return toast('Save a new note or flashcard in this tab first.')
    if (page === 'review') return toast('Finish the current review before opening another item.')
    hideNotice()
    if (item.kind === 'note') {
      if (data.notes.some((n) => n.id === item.id)) openNote(item.id)
      else toast('The saved note is no longer in this library.')
    } else {
      const c = data.cards.find((c) => c.id === item.id)
      if (c && canPractice(c)) review({ ids: [item.id], practice: true })
      else toast('The saved flashcard is no longer available for practice.')
    }
  }
  // A history preview must conceal a source when practice starts in another
  // tab. Keep editors, confirmations and in-progress study sessions paused.
  const followTabs =
    available &&
    (!overlay || overlay.kind === 'history') &&
    page !== 'reader' &&
    page !== 'review' &&
    !(page === 'compare' && id && id !== 'sample') &&
    !(page === 'flow' && data.flow && data.flow.step !== 4)
  useLayoutEffect(() => {
    if (!followTabs) return
    return store.followChanges((next) => {
      if (detachChangedEdits(next))
        toast('An item changed elsewhere. Your earlier edit is a separate draft under New.')
    })
  }, [store, followTabs])
  function navigate(p: Page, ref = '', extra?: Visit) {
    show(null)
    const hash = '#' + p + (ref ? '/' + encodeURIComponent(ref) : '')
    if (hash !== visitHash() || extra || (p === 'reader' && route.checkingSource)) {
      const from = p === 'notes' && page === 'notes' && ref && route.list
      pushVisit(hash, from ? { ...extra, noteList: from } : extra)
      setRoute(getRoute(store))
    } else if (p === 'studio' && !ref) {
      setRoute(getRoute(store))
    } else if (
      (p === 'notes' && (ref === route.list || overlay?.kind === 'search')) ||
      (ref && (p === 'atlas' || p === 'flow' || (p === 'studio' && overlay?.kind === 'search')))
    ) {
      // Browsing a graph, a Flow picker or a filtered list doesn't rewrite
      // the URL. Honor a repeated target without creating a duplicate Back step.
      reopen((n) => n + 1)
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    document.querySelector('main')?.scrollTo(0, 0)
  }
  function enterFlow(ref?: string, passage?: Source) {
    const session = data.flow
    const same = passage ? samePassage(session?.passage, passage) : session?.noteId === ref
    if (session && session.step !== 4 && same) {
      navigate('flow', ref)
      return
    }
    const switchSource = () => {
      // A reflection can finish saving while its switch prompt is open.
      // Never let an older confirmation discard a different session.
      if (store.snapshot().data.flow !== session) {
        toast('Your Flow session changed. Check it in Flow before switching.')
        return
      }
      if (session || passage) {
        const flow = passage ? { passage, step: 0, draft: '', started: Date.now() } : undefined
        write((d) => ({ ...d, flow }))
      }
      navigate('flow', ref)
    }
    if (hasUnfinishedFlow(session)) {
      show({
        kind: 'confirm',
        title: 'Switch the material in Flow?',
        description:
          'You have an unfinished response. Switching sources discards it. Cancel and press G then F to continue where you stopped.',
        label: 'Discard and switch',
        action: switchSource,
      })
    } else switchSource()
  }
  const go: Workspace['go'] = (p, ref) => {
    if (p === 'flow' && ref) enterFlow(ref)
    else {
      if (p === 'reader' && ref) {
        // Only a deliberate opening counts as reading. Checking a citation does
        // not reorder Desk or turn an unopened book into a current read.
        const opened = Date.now()
        write((d) => ({
          ...d,
          books: d.books.map((b) => (b.id === ref ? { ...b, opened } : b)),
        }))
      }
      navigate(p, ref)
    }
  }
  const openNote = (id: string) => go('notes', id)
  function openSource(source: Source, intent?: 'continue' | 'preview') {
    if (!data.books.some((b) => b.id === source.bookId)) return toast('The original book was removed.')
    const checkingSource =
      intent === 'preview' ||
      (intent !== 'continue' &&
        overlay?.kind !== 'search' &&
        overlay?.kind !== 'bookNotebook' &&
        ['notes', 'atlas', 'maps', 'bridge', 'cards', 'review', 'flow', 'studio', 'discover'].includes(
          page,
        ))
    navigate('reader', source.bookId, { target: source, checkingSource })
  }
  const selectedNote = useRef<Workspace['selectedNote']['current']>(undefined)
  const edit: Workspace['edit'] = (draft) => {
    // The keyboard, New menu, blank list and toolbar all open a blank note here.
    // Explicit drafts (including a resumed note) keep only their own topics.
    const topic = page === 'notes' && selectedNote.current?.topic
    show({ kind: 'note', draft: draft ?? (topic ? { tags: [topic] } : {}) })
  }
  const card: Workspace['card'] = (draft = {}) => show({ kind: 'card', draft })
  const review: Workspace['review'] = (options = {}) => navigate('review', '', { options })
  const guideNote =
    run.step === 'desk' && (page === 'desk' || (page === 'review' && options.practice))
      ? data.notes.find((n) => n.id === run.id)
      : undefined
  const practiceIds = guideNote ? practiceFor(data, guideNote.id) : []
  function startDesk() {
    if (guideNote) {
      if (practiceIds.length) review({ practice: true, ids: practiceIds })
      else card(noteCard(guideNote))
    } else if (due.length) review()
    else if (
      !data.books.length &&
      !data.notes.length &&
      !data.cards.length &&
      !data.boards?.length &&
      !data.flow
    )
      show({ kind: 'import' })
    else go('cards')
  }
  function back(fallback: Page) {
    if (history.state?.internal) history.back()
    else go(fallback)
  }
  async function updateCollection(
    kind: CollectionUpdate,
    next: { data: Library; files: Record<string, Blob> },
    open = '',
  ) {
    hideNotice()
    // The external store publishes the new data before this continuation
    // can route to it. Hold the progress screen through both steps. Otherwise
    // the previous import dialog briefly reopens over the new library.
    flushSync(() => setOperation(kind))
    if (kind === 'backup' || kind === 'examples') {
      const safe = await protectDraftFigures(store.getBlob).catch(() => false)
      if (!safe) {
        setOperation(undefined)
        show({ kind: 'protectFigures' })
        return
      }
    }
    let warning = ''
    // A sequence of individually valid imports can exceed the limit for
    // backing up the whole library. Check the resulting records before
    // writing any of them. Restored archives were already validated.
    if (kind === 'notes' || kind === 'books' || kind === 'cards') {
      const estimate = await import('./backup')
        .then(({ estimateBackup }) => estimateBackup(next.data))
        .catch(() => undefined)
      if (!estimate || estimate.error) {
        setOperation(undefined)
        const reason =
          estimate?.error ||
          'Could not check backup capacity. Confirm that Lumen is available and try again.'
        show({
          kind: 'restoreFailure',
          operation: kind,
          changed: false,
          reason: reason + ' Your library is unchanged.',
        })
        return
      }
      if (estimate.pressure >= 0.75) warning = ' · Near a backup limit. Check storage in Settings.'
    }
    if (kind === 'notes' || kind === 'examples')
      next = {
        ...next,
        data: { ...next.data, notes: assignAddresses(next.data.notes, next.data.noteHistory) },
      }
    const outcome = await store.restore(
      data,
      next.data,
      next.files,
      kind === 'backup' || kind === 'fresh' ? 'replace' : 'update',
    )
    setOperation(undefined)
    if (outcome !== 'saved') {
      show({ kind: 'restoreFailure', operation: kind, changed: outcome === 'changed' })
      return
    }
    if (kind === 'notes' || kind === 'cards') {
      const added = next.data[kind].length - data[kind].length
      if (kind === 'notes') navigate('notes', open)
      const types =
        kind === 'notes'
          ? new Set(next.data.notes.slice(data.notes.length).map((n) => n.role ?? 'main'))
          : undefined
      const name =
        kind === 'cards'
          ? 'flashcard'
          : types?.size === 1
            ? types.has('fleeting')
              ? 'fleeting note'
              : 'main note'
            : 'note'
      toast(added + ' ' + name + (added === 1 ? '' : 's') + ' imported' + warning)
      return
    }
    if (kind === 'books') {
      const added = next.data.books.length - data.books.length
      if (open) navigate('reader', open)
      else navigate('library')
      toast((added === 1 ? 'Added to library' : added + ' books added to library') + warning)
      return
    }
    if (kind === 'fresh' || kind === 'backup') reading.remember('')
    if (kind === 'fresh') {
      clearStudyDrafts()
      clearInterrupted()
      recent.current = undefined
      setRecovery([])
      rememberReview(undefined)
      follow(undefined)
    } else if (kind === 'backup') {
      detachDrafts()
      recent.current = undefined
    } else detachChangedEdits(next.data)
    updateTour({ id: '', visited: [] })
    go('desk')
    if (kind === 'backup') toast('Backup loaded')
    if (kind === 'fresh') toast('Fresh library ready')
  }
  const resumeBook =
    page === 'library' || (page === 'reader' && !visit().checkingSource) ? undefined : reading.book
  const ctx: Workspace = {
    rememberReview,
    selectedNote,
    store,
    guidePractice: guideNote ? { title: guideNote.title, count: practiceIds.length } : undefined,
    startFresh: () =>
      updateCollection('fresh', { data: { ...blank(), dailyNew: data.dailyNew }, files: {} }),
    restoreBackup: (next) => updateCollection('backup', next),
    updateExamples: (next) => updateCollection('examples', next),
    importNotes: (notes) => {
      if (notes.length)
        void updateCollection(
          'notes',
          { data: { ...data, notes: [...data.notes, ...notes] }, files: {} },
          notes[0].id,
        )
    },
    importBooks: (books, files, open) => {
      if (!books.length) return
      const additions = open ? [{ ...books[0], opened: Date.now() }, ...books.slice(1)] : books
      void updateCollection(
        'books',
        { data: { ...data, books: [...additions, ...data.books] }, files },
        open ? books[0].id : '',
      )
    },
    data,
    write,
    page,
    id,
    plan,
    go,
    resumeBook: resumeBook?.title,
    visitLibrary() {
      // Only workspace navigation resumes a book. Explicit shelf links,
      // imports, book recall and browser history keep their own destinations.
      if (resumeBook) {
        navigate('reader', resumeBook.id)
        return 'reader'
      }
      go('library')
      return 'library'
    },
    openNote,
    openSource,
    studyPassage: (source) => enterFlow(undefined, source),
    edit,
    card,
    review,
    show,
    toast,
    back,
    active,
    now,
  }
  // Title and keyboard shortcuts are observable in the first committed
  // frame. A same-document navigation must be live by then, too.
  useLayoutEffect(() => {
    const pop = () => {
      setRoute(getRoute(store, start))
      // Same-document Back and Forward do not fire beforeunload. Keep
      // a dirty form above the new page until the writer makes a choice.
      const edit = document.querySelector('dialog[open] [data-edit-guard] [data-unsaved=true]')
      if (!edit) show(null)
      else if (!edit.closest('[hidden]'))
        edit.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }))
    }
    const refresh = () => setTime(Date.now())
    const tick = setInterval(refresh, 15000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('popstate', pop)
    const opened = getRoute(store, start)
    if (opened.page !== route.page || opened.id !== route.id || opened.key !== route.key) pop()
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('popstate', pop)
    }
  }, [])
  useLayoutEffect(() => {
    const pending = status !== 'saved' || !!operation || changedTrial
    // Session storage survives most reloads but ends with the tab. A
    // draft can be the only writing at risk even after a library save.
    const block = (e: BeforeUnloadEvent) => e.preventDefault()
    const guard = () => {
      if (pending || draftCount()) window.addEventListener('beforeunload', block)
      else window.removeEventListener('beforeunload', block)
    }
    guard()
    const stop = watchDraftCount(guard)
    return () => {
      stop()
      window.removeEventListener('beforeunload', block)
    }
  }, [status, operation, changedTrial])
  useLayoutEffect(() => {
    setNotice((last) => (last?.item ? undefined : last))
  }, [page])
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('dialog')) return
      if (!active || e.defaultPrevented || e.isComposing || e.altKey || editable(e.target)) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show({ kind: 'search' })
        return
      }
      if (editable(e.target) || e.metaKey || e.ctrlKey) return
      if (e.key === '?') {
        e.preventDefault()
        show({ kind: 'help' })
        return
      }
      if (e.key === 'g') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) setJump(true)
        return
      }
      if (page === 'reader' || page === 'review') return
      if (e.key === 'n' && page !== 'library') {
        e.preventDefault()
        edit()
        return
      }
      if (e.key === 'a' && page !== 'cards') {
        e.preventDefault()
        card()
        return
      }
      if (
        e.key === '/' &&
        !['notes', 'library', 'cards', 'atlas', 'maps', 'studio', 'discover'].includes(page)
      ) {
        e.preventDefault()
        show({ kind: 'search' })
        return
      }
      if (e.key === 'd' && page === 'desk') {
        e.preventDefault()
        show({ kind: 'plan' })
        return
      }
      if (e.key === 'q' && page === 'desk') {
        e.preventDefault()
        if (!e.repeat) show({ kind: 'forecast' })
        return
      }
      if (
        (e.key === 'r' &&
          !['flow', 'bridge', 'maps', 'cards', 'library'].includes(page) &&
          !(page === 'notes' && selectedNote.current?.topic)) ||
        (e.key === ' ' && page === 'desk' && !(e.target instanceof HTMLButtonElement))
      ) {
        e.preventDefault()
        if (!e.repeat) startDesk()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  // Saving a single setting or check leaves the study session mounted.
  if (operation)
    return (
      <main className="restore-progress" role="status" aria-live="polite">
        <h1>{collectionActions[operation].busy}</h1>
        <progress aria-label="Saving books and study records" />
        <p>Keep this tab open until saving finishes.</p>
      </main>
    )
  const actions = {
    ...data,
    getBlob: store.getBlob,
    onImport: (cards: Flashcard[]) => {
      if (cards.length)
        void updateCollection('cards', {
          data: { ...data, cards: [...data.cards, ...cards] },
          files: {},
        })
    },
    active,
    openNote,
    openSource,
    onEdit: card,
    onChange: (c: Flashcard) => write((d) => ({ ...d, cards: replace(d.cards, c) })),
  }
  const book = data.books.find((b) => b.id === id)
  function content() {
    switch (page) {
      case 'discover':
        return <Discover />
      case 'compare':
        return <Compare />
      case 'tour':
        return <StudyGuide />
      case 'desk':
        return <Desk start={startDesk} />
      case 'atlas':
        return <Atlas />
      case 'maps':
        return <Maps key={id} />
      case 'bridge':
        return <Bridge key={id} />
      case 'studio':
        return <Studio />
      case 'flow':
        return <Flow />
      case 'library':
        return <LibraryView />
      case 'notes':
        return (
          <Notes
            reopened={reopened}
            list={route.list}
            leaveList={() => {
              updateVisit({ noteList: undefined })
              setRoute(getRoute(store))
            }}
          />
        )
      case 'cards':
        return (
          <Flashcards
            {...actions}
            onReview={review}
            onDelete={(c: Flashcard) =>
              show({
                kind: 'confirm',
                title: 'Delete flashcard?',
                description:
                  c.front +
                  (data.notes.some((n) => n.cardIds?.includes(c.id))
                    ? ' Its direct links from main notes will be removed.'
                    : ''),
                label: 'Delete flashcard',
                action: () =>
                  write((d) => ({
                    ...d,
                    cards: d.cards.filter((x) => x.id !== c.id),
                    notes: d.notes.map((n) =>
                      n.cardIds?.includes(c.id)
                        ? { ...n, cardIds: n.cardIds.filter((id) => id !== c.id) }
                        : n,
                    ),
                  })),
              })
            }
          />
        )
      case 'review':
        return (
          <Review
            key={route.key}
            {...actions}
            options={options}
            onCompare={(draft) => show({ kind: 'card', draft, compareLinked: true })}
            onClose={() => back('cards')}
            onGrade={(c, log) =>
              write((d) => ({ ...d, cards: replace(d.cards, c), logs: [...d.logs, log] }))
            }
            onUndo={(c, logId) =>
              write((d) => ({
                ...d,
                cards: replace(d.cards, c),
                logs: d.logs.filter((l) => l.id !== logId),
              }))
            }
          />
        )
      case 'reader':
        return book ? (
          <Reader
            book={book}
            notes={data.notes}
            active={active}
            getBlob={store.getBlob}
            target={target}
            checkingSource={route.checkingSource}
            helpOpen={overlay?.kind === 'help'}
            highlights={data.highlights}
            onBookmarks={(bookmarks) =>
              write((d) => ({
                ...d,
                books: d.books.map((b) => (b.id === id ? { ...b, bookmarks } : b)),
              }))
            }
            onPosition={(page, fraction) => {
              // The saved position takes over after a citation jump, even within a chapter.
              if (target && history.state?.key === route.key && visit().target?.bookId === id) {
                updateVisit({ target: undefined, checkingSource: undefined })
                if (route.checkingSource) {
                  reading.remember(id)
                  remember('reader', id)
                }
              }
              write((d) => {
                const b = d.books.find((b) => b.id === id)
                if (!b || (b.page === page && b.fraction === fraction)) return d
                return { ...d, books: replace(d.books, { ...b, page, fraction, updated: Date.now() }) }
              })
            }}
            onHighlight={(h, saved) => {
              let entry: string | undefined
              write((d) => {
                const next = saveHighlight(d, h)
                const s = fromHighlight(h)
                entry = (
                  entryForSource(next, s) ?? entryForSource(next, { ...s, highlightId: undefined })
                )?.id
                return next
              })
              afterSave(store, () => {
                if (entry && store.committed().notes.some((n) => n.id === entry)) saved()
              })
            }}
            onDeleteHighlight={(key) => {
              const mark = data.highlights.find((h) => h.id === key)
              if (!mark) return
              const entry = entryForSource(data, fromHighlight(mark))
              if (entry) show({ kind: 'removeNote', id: entry.id })
              else show({ kind: 'removeMark', id: key })
            }}
            onNote={(source) => edit(entryForSource(data, source) ?? { source, role: 'reference' })}
            onStudy={(source) => enterFlow(undefined, source)}
            onPin={(source) => show({ kind: 'pin', material: { source } })}
            onCite={(source) => show({ kind: 'cite', source })}
            onFigure={async (source, image) => {
              const asset = await prepareFigure(image)
              card({ source, deck: book.title, ...asset })
            }}
            onCard={(source) => {
              const entry = entryForSource(data, source)
              card({ source: entry ? entrySource(entry) : source, deck: book.title })
            }}
            openNote={openNote}
            onClose={() => {
              if (!visit().checkingSource) reading.remember('')
              back('library')
            }}
          />
        ) : (
          <div className="empty-state">
            This book isn’t in your library.
            <button className="btn" onClick={() => go('library')}>
              Library
            </button>
          </div>
        )
    }
  }
  return (
    <Context.Provider value={ctx}>
      <TimerProvider>
        <Shell list={route.list}>
          <LoadBoundary
            store={store}
            home={page === 'desk' ? undefined : () => go('desk')}
            key={page === 'notes' ? page : reopened + ':' + page + id}
          >
            <Suspense fallback={<div className="empty-state">Opening…</div>}>{content()}</Suspense>
          </LoadBoundary>
        </Shell>
        {recovery[0] && (
          <RecoverWriting
            key={recovery[0].draftId}
            item={recovery[0]}
            next={() => setRecovery((list) => list.slice(1))}
            destination={navigate}
          />
        )}
        {jump && <Jump recent={openRecent} />}
        {overlay && (
          <LoadBoundary key={overlay.kind} store={store} dismiss={() => show(null)}>
            <Suspense fallback={<OpeningDialog dismiss={() => show(null)} />}>
              {overlay.kind === 'create' || overlay.kind === 'search' || overlay.kind === 'help' ? (
                <Commands
                  key={overlay.kind}
                  kind={overlay.kind}
                  focusDrafts={overlay.kind === 'create' && overlay.focusDrafts}
                />
              ) : overlay.kind === 'note' || overlay.kind === 'card' ? (
                <DraftEditor key={overlay.kind} overlay={overlay} />
              ) : overlay.kind === 'cite' ? (
                <CitePassage source={overlay.source} />
              ) : (
                <Dialogs key={overlay.kind} overlay={overlay} />
              )}
            </Suspense>
          </LoadBoundary>
        )}
        {returnReview && !overlay && !operation && (
          <aside className="return-review">
            <button className="btn" onClick={() => show(returnReview)}>
              Back to review
            </button>
            <button
              className="icon-btn"
              aria-label="Dismiss return to review"
              onClick={() => rememberReview(undefined)}
            >
              ×
            </button>
          </aside>
        )}
        {notice && <Notice notice={notice} open={openRecent} dismiss={hideNotice} />}
      </TimerProvider>
    </Context.Provider>
  )
}

const root = createRoot(document.getElementById('root')!)
openLibrary(() =>
  root.render(
    <main className="empty-state load-problem library-status" role="status">
      <h1>Updating your library</h1>
      <p>
        Finish your work and close older Lumen tabs to continue. Your saved notes and books will stay
        here.
      </p>
    </main>,
  ),
)
  .then((store) => {
    recoverDrafts(store.snapshot().data)
    root.render(
      <LoadBoundary store={store}>
        <TourProvider>
          <App store={store} recovered={takeInterrupted(store.snapshot().data)} />
        </TourProvider>
      </LoadBoundary>,
    )
  })
  .catch((error) => {
    const newer = error?.name === 'VersionError'
    const full = error?.name === 'QuotaExceededError'
    if (!newer) console.error(error)
    root.render(
      <main className="empty-state load-problem library-status">
        <h1>{newer ? 'Your library uses a newer Lumen version' : 'Couldn’t open your library'}</h1>
        <p role="alert">
          {trial
            ? 'Try opening the downloaded trial in a current browser on your computer.'
            : newer
              ? 'Close older tabs and open the latest release at this address.'
              : full
                ? 'There isn’t enough storage to open Lumen. Free up space on your device and try again.'
                : 'Lumen needs IndexedDB storage. Allow site data in your browser and try again.'}
        </p>
        {!trial && (
          <p>
            Keep your browser’s site data for <strong>{location.origin}</strong>. Clearing it deletes
            your local library.
          </p>
        )}
        <button className="btn primary" onClick={() => location.reload()}>
          Try again
        </button>
      </main>,
    )
  })
