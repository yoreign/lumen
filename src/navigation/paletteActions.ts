import {
  FlaskConical,
  Map as MapIcon,
  Feather,
  Inbox,
  PanelsTopLeft,
  CalendarDays,
  Compass,
  Bookmark,
  BookOpen,
  FileText,
  Layers,
  LibraryBig,
  Link2,
  HardDrive,
  LayoutDashboard,
  PenLine,
  Play,
  Pin,
  ArrowUpRight,
  Flag,
  Upload,
  Waypoints,
  Moon,
  Timer,
  Sun,
  Sunrise,
  Keyboard,
  Lightbulb,
  Highlighter,
  History,
  NotebookPen,
} from 'lucide-react'
import type { BoardHit, Hit, SearchAction } from './workspaceSearch'
import { enterMap, mapped, mapLabel, rememberStep } from '../maps/workspace'
import { hasPair, mapHint } from '../maps/search'
import { type Workspace, noteCard } from '../context'
import { chooseAppearance } from '../appearance'
import { jot } from '../zettel/roles'
import { afterSave, type drafts } from '../drafts'
import { fromHighlight } from '../passages'
import { bookmarkSource } from '../reader/bookLog'
import type { PassageHit } from '../bookSearch'
import type { Board, Source } from '../types'
import { canPractice } from '../recall/scheduler'
import { uid } from '../utils'
import { flowProgress } from '../flowSession'

export type Action = SearchAction & {
  icon: typeof BookOpen
  key?: string
  run: () => void
  more?: () => Action[]
  hit?: PassageHit
  previewPlace?: boolean
  showContext?: boolean
}

export function captureActions(w: Workspace, held: ReturnType<typeof drafts>) {
  const { show, edit, card } = w
  const actions: Action[] = [
    {
      label: 'New note',
      aliases: ['Create note'],
      detail: 'Capture an idea',
      icon: NotebookPen,
      run: () => edit(),
      key: 'N',
    },
    {
      label: 'Add card',
      aliases: ['New card', 'New flashcard'],
      detail: 'Make a flashcard',
      icon: Layers,
      run: () => card(),
      key: 'A',
    },
    {
      label: 'Import book',
      detail: 'PDF or EPUB',
      icon: Upload,
      run: () => show({ kind: 'import' }),
      key: 'I',
    },
    { label: 'New board', detail: 'Studio', icon: PanelsTopLeft, run: () => show({ kind: 'newBoard' }) },
    {
      label: 'Fleeting note',
      detail: 'Jot a thought in your inbox',
      icon: Feather,
      key: 'G J',
      run: () => show(jot()),
    },
  ]
  const progress = flowProgress(w.data.flow)
  if (progress)
    actions.push({
      label: 'Resume Flow',
      aliases: ['Study session', 'Individual Flow'],
      detail: progress,
      icon: Moon,
      key: 'G F',
      run: () => w.go('flow'),
    })
  // Hidden boards still count toward New. Offer one way back per board,
  // without putting a draft or its source note titles in search.
  const hidden = new Map<Board, number>()
  const pairs = new Map<string, { action: Action; text: string }[]>()
  for (const item of held) {
    const note = item.kind === 'note'
    const id = note ? (item.bridge?.boardId ?? item.mapId) : undefined
    const board = id ? w.data.boards?.find((b) => b.id === id) : undefined
    if (board?.hidden) {
      hidden.set(board, (hidden.get(board) ?? 0) + 1)
      continue
    }
    if (note && item.recall) {
      const book = w.data.books.find((b) => b.id === item.recall?.bookId)
      if (book) {
        actions.push({
          label: 'Resume book recall',
          detail: book.title,
          icon: BookOpen,
          run: () => w.go('library', 'recall:' + book.id),
        })
        continue
      }
    }
    if (note && item.bridge) {
      const { boardId, first, second } = item.bridge
      const a = w.data.notes.find((n) => n.id === first)
      const b = w.data.notes.find((n) => n.id === second)
      if (
        a &&
        b &&
        board?.structure &&
        [first, second].every((id) => board.structure!.steps.some((s) => s.noteId === id))
      ) {
        const action: Action = {
          label: 'Resume connection',
          detail: a.title + ' → ' + b.title + ' · ' + board.title,
          icon: Moon,
          run: () => {
            rememberStep(w.store, boardId, first, second, { key: item.key, request: uid() })
            w.go('bridge', boardId)
          },
        }
        actions.push(action)
        const pair = JSON.stringify([boardId, first, second])
        const group = pairs.get(pair) ?? []
        const { answer, title, label, question } = item.bridge
        group.push({ action, text: answer || title || label || question })
        pairs.set(pair, group)
        continue
      }
    }
    const detail = note ? item.draft.title || item.draft.body : item.draft.front || item.draft.back
    actions.push({
      label: note ? 'Resume note' : 'Resume card',
      detail: detail || 'Untitled',
      icon: note ? NotebookPen : Layers,
      run: () => show({ ...item, resume: item.key }),
    })
  }
  // An interrupted save can leave more than one attempt for the same pair.
  // Only show excerpts when needed to distinguish those attempts.
  for (const group of pairs.values()) {
    if (group.length < 2) continue
    group.forEach(({ action, text }, i) => {
      if (!text || typeof text !== 'string') return
      const excerpt = text.slice(0, 60).replace(/\s+/g, ' ').trim()
      action.label += ' · ' + (i + 1) + ' of ' + group.length
      action.detail = excerpt + (text.length > 60 ? '…' : '') + ' · ' + action.detail
      action.showContext = true
    })
  }
  for (const [board, count] of hidden) {
    actions.push({
      label: 'Resume in Studio · ' + board.title,
      detail: 'Show sources, then open New for ' + count + (count === 1 ? ' draft' : ' drafts'),
      showContext: true,
      icon: PanelsTopLeft,
      run: () => w.go('studio', board.id),
    })
  }
  return actions
}
export function workspaceActions(w: Workspace, actions: Action[]) {
  const {
    data,
    go,
    show,
    plan: { cards: due },
    review,
    selectedNote,
  } = w
  const commands: Action[] = [
    ...actions,
    {
      label: 'Inbox',
      detail: 'Fleeting and reference notes',
      icon: Inbox,
      key: 'G I',
      run: () => go('notes', 'inbox:'),
    },
    {
      label: 'Desk',
      aliases: ['Home'],
      detail: 'Reading and reviews',
      icon: LayoutDashboard,
      run: () => go('desk'),
    },
    { label: 'Notes', aliases: ['Zettelkasten'], icon: FileText, run: () => go('notes') },
    { label: 'Flashcards', aliases: ['Cards', 'Decks'], icon: Layers, run: () => go('cards') },
    {
      label: 'Personal comparison',
      aliases: ['Compare'],
      detail: 'Compare four study routines',
      icon: FlaskConical,
      run: () => go('compare'),
    },
    {
      label: 'Study guide',
      aliases: ['Tour'],
      detail: 'Try the four modes',
      icon: Compass,
      run: () => go('tour'),
    },
    {
      label: 'One-day check',
      detail: data.forecast?.active ? 'Resume your check' : 'Predict tomorrow’s recall',
      icon: Sunrise,
      run: () => show({ kind: 'forecast' }),
    },
    {
      label: 'Daily review plan',
      detail: 'Limit new cards',
      icon: CalendarDays,
      run: () => show({ kind: 'plan' }),
    },
    {
      label: w.page === 'review' ? 'Return to review' : 'Start review',
      aliases: ['Review', 'Start review'],
      icon: Layers,
      run: () => (w.page === 'review' ? show(null) : due.length ? review() : go('cards')),
    },
    { label: 'Library', icon: LibraryBig, run: () => go('library') },
    { label: 'Studio', icon: PanelsTopLeft, detail: 'Boards & synthesis', run: () => go('studio') },
    {
      label: 'Discover connections',
      aliases: ['Discover'],
      icon: Lightbulb,
      detail: 'Atlas · Find unlinked mentions',
      run: () => go('discover', selectedNote.current?.id),
    },
    {
      label: 'Mind map',
      aliases: ['Atlas', 'Connections'],
      icon: Waypoints,
      detail: 'Atlas',
      run: () => go('atlas', selectedNote.current?.id),
    },
    {
      label: 'Maps',
      aliases: ['Hubs', 'Trains of thought'],
      icon: MapIcon,
      detail: 'G A',
      run: () => go('maps'),
    },
    {
      label: 'New map',
      aliases: ['New hub', 'New train of thought'],
      icon: MapIcon,
      detail: 'Atlas',
      run: () => show({ kind: 'mapDetails' }),
    },
    ...(flowProgress(data.flow)
      ? []
      : [
          {
            label: 'Study session',
            aliases: ['Flow'],
            icon: Moon,
            detail: 'Flow',
            run: () => go('flow'),
          },
        ]),
    { label: 'Focus timer', detail: 'G B', icon: Timer, run: () => show({ kind: 'timer' }) },
    {
      label: 'Keyboard shortcuts',
      aliases: ['Help', 'Shortcuts'],
      icon: Keyboard,
      run: () => show({ kind: 'help' }),
    },
    ...(data.notes.length > 1
      ? [
          {
            label: 'Explain a connection',
            icon: Waypoints,
            detail: 'Atlas',
            run: () => show({ kind: 'connection', left: selectedNote.current?.id ?? data.notes[0].id }),
          },
        ]
      : []),
    {
      label: 'Ten-minute guide',
      detail: 'Try all four workspaces',
      icon: BookOpen,
      run: () => show({ kind: 'guide' }),
    },
    {
      label:
        document.documentElement.dataset.appearance === 'night'
          ? 'Switch to day mode'
          : 'Switch to night mode',
      icon: document.documentElement.dataset.appearance === 'night' ? Sun : Moon,
      detail: 'Appearance',
      run: () => {
        chooseAppearance(document.documentElement.dataset.appearance === 'night' ? 'day' : 'night')
        show(null)
      },
    },
    { label: 'Learning science', icon: Lightbulb, run: () => show({ kind: 'science' }) },
    { label: 'Markdown import and export', icon: FileText, run: () => show({ kind: 'markdown' }) },
    {
      label: 'Note history',
      icon: History,
      detail: 'Edits and deleted notes',
      run: () => show({ kind: 'history' }),
    },
    {
      label: 'Verify backup',
      detail: 'Storage and file check',
      icon: HardDrive,
      run: () => show({ kind: 'storage' }),
    },
    {
      label: 'Settings and backup',
      aliases: ['Settings', 'Backup'],
      icon: HardDrive,
      run: () => show({ kind: 'settings' }),
    },
  ]
  return commands
}

function passageActions(w: Workspace, source: Source, deck: string): Action[] {
  return [
    {
      label: 'Write a cited note',
      icon: PenLine,
      key: 'N',
      run: () => w.edit({ source, role: 'reference' }),
    },
    {
      label: 'Cite in existing note',
      icon: Link2,
      key: 'L',
      run: () => w.show({ kind: 'cite', source }),
    },
    { label: 'Make a card', icon: Layers, key: 'C', run: () => w.card({ source, deck }) },
    {
      label: 'Pin to Studio',
      icon: Pin,
      key: 'P',
      run: () => w.show({ kind: 'pin', material: { source } }),
    },
    { label: 'Study in Flow', icon: Moon, key: 'F', run: () => w.studyPassage(source) },
    {
      label: 'Open book notebook',
      icon: NotebookPen,
      key: 'B',
      run: () => w.show({ kind: 'bookNotebook', id: source.bookId }),
    },
  ]
}

export function passageAction(w: Workspace, hit: PassageHit): Action {
  return {
    hit,
    label: hit.title,
    detail: hit.location,
    icon: BookOpen,
    run: () => w.openSource(hit.source),
    more: () => passageActions(w, hit.source, hit.title),
  }
}

function boardAction(w: Workspace, { item, match, studio }: BoardHit): Action {
  if (item.hidden || !mapped(item)) {
    return {
      label: item.title,
      detail: 'Studio board',
      icon: PanelsTopLeft,
      run: () => w.go('studio', item.id),
    }
  }
  const member = match?.memberId
  const open = () => enterMap(w, item.id, member)
  function visit(page: 'studio' | 'bridge') {
    if (member) rememberStep(w.store, item.id, member)
    w.go(page, item.id)
  }
  const write = () => visit('studio')
  const context = match ? mapHint(match) : studio ? 'Studio writing or evidence' : ''
  return {
    label: item.title,
    detail: [mapLabel(item.structure.kind), context].filter(Boolean).join(' · '),
    showContext: !!context,
    icon: MapIcon,
    // A draft or evidence match belongs at the writing desk. All other
    // map results open the map, even if found through the Boards filter.
    run: studio ? write : open,
    more: () => {
      const actions: Action[] = [
        { label: 'Open in Maps', icon: MapIcon, key: 'M', run: open },
        { label: 'Write in Studio', icon: Feather, key: 'W', run: write },
      ]
      if (hasPair(item, w.data.notes))
        actions.push({ label: 'Think in Flow', icon: Moon, key: 'F', run: () => visit('bridge') })
      return actions
    },
  }
}

export function resultAction(w: Workspace, hit: Hit, commands: Action[]): Action {
  switch (hit.kind) {
    case 'action':
      return commands[hit.index]
    case 'note': {
      const n = hit.item
      return {
        label: n.title,
        detail: n.tags.length ? 'Note · ' + n.tags.join(', ') : 'Note',
        icon: FileText,
        run: () => w.openNote(n.id),
        more: () => [
          { label: 'Make a card', icon: Layers, key: 'C', run: () => w.card(noteCard(n)) },
          { label: 'Show on map', icon: Waypoints, key: 'M', run: () => w.go('atlas', n.id) },
          {
            label: 'Add to map',
            icon: MapIcon,
            key: 'T',
            run: () => w.show({ kind: 'placeOnMap', noteIds: [n.id] }),
          },
          {
            label: 'Pin to Studio',
            icon: Pin,
            key: 'P',
            run: () => w.show({ kind: 'pin', material: { noteId: n.id } }),
          },
          { label: 'Study in Flow', icon: Moon, key: 'F', run: () => w.go('flow', n.id) },
          {
            label: 'Discover connections',
            icon: Lightbulb,
            key: 'U',
            run: () => w.go('discover', n.id),
          },
          { label: 'Edit note', icon: PenLine, key: 'E', run: () => w.edit(n) },
        ],
      }
    }
    case 'card': {
      const c = hit.item
      return {
        label: c.front,
        detail: 'Card · ' + c.deck,
        icon: Layers,
        run: () => w.card(c),
        more: () => {
          const options: Action[] = []
          const noteId = c.noteId,
            source = c.source
          if (w.page !== 'review' && canPractice(c))
            options.push({
              label: 'Practice card',
              detail: 'No grade recorded',
              icon: Play,
              key: 'R',
              run: () => w.review({ ids: [c.id], practice: true }),
            })
          if (noteId && w.data.notes.some((n) => n.id === noteId))
            options.push({
              label: 'Open linked note',
              icon: FileText,
              key: 'N',
              run: () => w.openNote(noteId),
            })
          if (source && w.data.books.some((b) => b.id === source.bookId))
            options.push({
              label: 'Check source',
              icon: ArrowUpRight,
              key: 'B',
              run: () => w.openSource(source, 'preview'),
            })
          options.push({
            label: c.flagged ? 'Remove flag' : 'Flag for later',
            icon: Flag,
            key: 'F',
            run: () => {
              w.write((d) => ({
                ...d,
                cards: d.cards.map((item) =>
                  item.id === c.id ? { ...item, flagged: !item.flagged, updated: Date.now() } : item,
                ),
              }))
              w.show(null)
              afterSave(w.store, () => w.toast(c.flagged ? 'Flag removed' : 'Card flagged'))
            },
          })
          return options
        },
      }
    }
    case 'book': {
      const b = hit.item
      return {
        label: b.title,
        detail: [b.format.toUpperCase(), b.author].filter(Boolean).join(' · '),
        icon: BookOpen,
        run: () => w.go('reader', b.id),
        more: () => [
          {
            label: 'Open book notebook',
            icon: NotebookPen,
            key: 'B',
            run: () => w.show({ kind: 'bookNotebook', id: b.id }),
          },
          {
            label: 'Edit book and shelves',
            icon: PenLine,
            key: 'E',
            run: () => w.show({ kind: 'bookDetails', id: b.id }),
          },
        ],
      }
    }
    case 'bookmark': {
      const { book, item } = hit
      const unit = book.format === 'epub' ? 'Section ' : 'Page '
      const percent = Math.round(item.fraction * 1000) / 10
      return {
        label: item.label || 'Saved position',
        detail: 'Bookmark · ' + unit + item.page + ' · ' + percent + '% down · ' + book.title,
        icon: Bookmark,
        previewPlace: true,
        run: () => w.openSource(bookmarkSource(book.id, item), 'preview'),
      }
    }
    case 'board':
      return boardAction(w, hit)
    case 'highlight': {
      const h = hit.item,
        book = hit.book
      return {
        label: h.quote,
        detail:
          'Highlight · ' + (book.format === 'epub' ? 'Section ' : 'Page ') + h.page + ' · ' + book.title,
        icon: Highlighter,
        run: () => w.openSource(fromHighlight(h), 'preview'),
        more: () => passageActions(w, fromHighlight(h), book.title),
      }
    }
  }
}
