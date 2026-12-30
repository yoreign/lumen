import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Upload, X } from 'lucide-react'
import { download } from '../utils'
import { createCard } from './scheduler'
import { exportDeck, previewImport, readDeck, type TextDeck } from './plainText'
import { readPackage } from './anki/readPackage'
import { skipLabels, type PackageDeck, type Reason } from './anki/common'
import type { Flashcard } from './types'
import './transfer.css'

interface TransferProps {
  cards: Flashcard[]
  selection: Flashcard[]
  defaultDeck: string
  onImport: (cards: Flashcard[]) => void
  onClose: () => void
}

function label(count: number) {
  return count + (count === 1 ? ' flashcard' : ' flashcards')
}

function excerpt(text: string, limit = 170) {
  if (text.length <= limit) return text
  return text.slice(0, limit).replace(/[\ud800-\udbff]$/, '') + '…'
}

function Preview({ rows }: { rows: TextDeck['cards'] }) {
  const [page, setPage] = useState(0)
  const offset = Math.min(page, Math.floor((rows.length - 1) / 3)) * 3
  const visible = rows.slice(offset, offset + 3)
  return (
    <div>
      <div className="between lc-transfer-pager">
        <span id="lc-preview-heading" aria-live="polite">
          Import preview · {offset + 1}–{offset + visible.length} of {label(rows.length)}
        </span>
        {rows.length > 3 && (
          <div className="row">
            <button
              className="icon-btn"
              disabled={!offset}
              aria-label="Previous preview"
              onClick={() => setPage(offset / 3 - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-btn"
              disabled={offset + 3 >= rows.length}
              aria-label="Next preview"
              onClick={() => setPage(offset / 3 + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <table aria-labelledby="lc-preview-heading">
        <thead>
          <tr>
            <th>Front</th>
            <th>Back</th>
            <th>Deck</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((card, i) => (
            <tr key={offset + i}>
              <td data-field="Front">{excerpt(card.front)}</td>
              <td data-field="Back">{excerpt(card.back)}</td>
              <td data-field="Deck">{excerpt(card.deck, 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Transfer({ cards, selection, defaultDeck, onImport, onClose }: TransferProps) {
  const [parsed, setParsed] = useState<TextDeck | PackageDeck>()
  const summary = parsed && 'summary' in parsed ? parsed.summary : undefined
  const [filename, setFilename] = useState('')
  const [target, setTarget] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const preview = useMemo(() => parsed && previewImport(parsed, cards, target), [parsed, cards, target])
  const needsDeck = parsed?.cards.some((card) => !card.deck)

  async function choose(file?: File) {
    if (!file || loading) return
    const controller = new AbortController()
    pending.current = controller
    setError('')
    setParsed(undefined)
    setFilename(file.name)
    setLoading(true)
    try {
      if (/\.colpkg$/i.test(file.name)) throw Error('Export a single Anki deck as an .apkg file.')
      const deck = /\.apkg$/i.test(file.name)
        ? await readPackage(file, controller.signal)
        : await readDeck(file)
      if (controller.signal.aborted) return
      setParsed(deck)
      setTarget((defaultDeck || file.name.replace(/\.(tsv|txt)$/i, '') || 'General').slice(0, 512))
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : 'Could not read the selected file.')
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null
        if (fileInput.current) fileInput.current.value = ''
        setLoading(false)
      }
    }
  }

  function save() {
    const now = Date.now()
    if (preview?.additions.length) onImport(preview.additions.map((card) => createCard(card, now)))
  }

  return (
    <section
      className="panel lc-transfer"
      id="lc-transfer"
      aria-label="Flashcard transfer"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="between">
        <h2>Flashcard transfer</h2>
        <button className="icon-btn" aria-label="Close flashcard transfer" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <p>
        Import a trusted Anki deck (.apkg) or tab-separated text (.txt, .tsv). Exports are plain text.
      </p>
      <div className="row wrap">
        <input
          type="file"
          hidden
          ref={fileInput}
          aria-label="Flashcard file"
          accept=".apkg,.txt,.tsv,text/plain,text/tab-separated-values"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <button
          autoFocus
          className="btn"
          aria-disabled={loading}
          onClick={() => !loading && fileInput.current?.click()}
        >
          <Upload size={16} />
          {loading ? 'Reading…' : 'Choose file'}
        </button>
        {loading && (
          <button className="btn" onClick={onClose}>
            Cancel import
          </button>
        )}
        {selection.length > 0 && (
          <button
            className="btn"
            onClick={() =>
              download(
                new Blob([exportDeck(selection)], { type: 'text/plain;charset=utf-8' }),
                'Lumen-cards.txt',
              )
            }
          >
            <Download size={16} />
            Export {label(selection.length)}
          </button>
        )}
      </div>
      <details>
        <summary>Supported files</summary>
        <p>
          For .apkg files, use a deck you trust. Standard English Basic, reverse, typed and simple Cloze
          flashcards become plain questions and answers. Flashcards requiring media or unsupported
          layouts are skipped. Export without media to stay under 16 MiB and include at most 10,000
          flashcards.
        </p>
        <p>
          In Anki, export notes in plain text with the tab separator. Turn off HTML and media references.
          Include deck names if you want to keep them.
        </p>
        <p>
          For a custom UTF-8 .txt or .tsv file, put the front and back on each line with a tab between
          them. Add a header of Front, Back, Deck separated by tabs to include deck names. Each file can
          contain up to 50,000 flashcards and 16 MiB of text.
        </p>
        <p>
          Text exports include questions, answers and deck names. Use a library backup to keep images,
          links and review history.
        </p>
      </details>
      {error && <p role="alert">{error} Your flashcards are unchanged.</p>}
      {parsed && preview && (
        <div className="lc-preview">
          <h3 className="truncate">{filename}</h3>
          {needsDeck && (
            <label>
              Deck for unassigned flashcards
              <input
                maxLength={512}
                value={target}
                placeholder="General"
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          )}
          {summary && (
            <div className="lc-package-report" id="lc-package-report">
              <p>
                <strong>{label(summary.total)} in this file.</strong> Imported flashcards start as new.
                Tags, styles, media and review history stay in Anki.
              </p>
              {summary.total > parsed.cards.length && (
                <ul aria-label="Skipped flashcards">
                  {Object.entries(summary.skipped).map(([reason, count]) => (
                    <li key={reason}>
                      {label(count)} skipped · {skipLabels[reason as Reason]}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {preview.additions.length > 0 && <Preview rows={preview.additions} />}
          {parsed.ignoredFields && <p>Additional columns such as tags will be skipped.</p>}
          <div className="between wrap">
            <p role="status">
              {label(preview.additions.length)} ready. {preview.duplicates}{' '}
              {preview.duplicates === 1 ? 'duplicate' : 'duplicates'} skipped.
            </p>
            <button
              className="btn primary"
              aria-describedby={summary ? 'lc-package-report' : undefined}
              disabled={!preview.additions.length}
              onClick={save}
            >
              Import {label(preview.additions.length)}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
