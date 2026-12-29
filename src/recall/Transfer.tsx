import { useMemo, useRef, useState } from 'react'
import { Download, Upload, X } from 'lucide-react'
import { download } from '../utils'
import { createCard } from './scheduler'
import { exportDeck, previewImport, readDeck, type TextDeck } from './plainText'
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
  return count + (count === 1 ? ' card' : ' cards')
}

export default function Transfer({ cards, selection, defaultDeck, onImport, onClose }: TransferProps) {
  const [parsed, setParsed] = useState<TextDeck>()
  const [filename, setFilename] = useState('')
  const [target, setTarget] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const preview = useMemo(() => parsed && previewImport(parsed, cards, target), [parsed, cards, target])
  const needsDeck = parsed?.cards.some((card) => !card.deck)

  async function choose(file?: File) {
    if (!file || loading) return
    setError('')
    setParsed(undefined)
    setFilename(file.name)
    setLoading(true)
    try {
      const deck = await readDeck(file)
      setParsed(deck)
      setTarget((defaultDeck || file.name.replace(/\.(tsv|txt)$/i, '') || 'General').slice(0, 512))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the selected file.')
    } finally {
      if (fileInput.current) fileInput.current.value = ''
      setLoading(false)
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
      aria-label="Card transfer"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="between">
        <h2>Card transfer</h2>
        <button className="icon-btn" aria-label="Close card transfer" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <p>
        Move questions, answers and deck names in an Anki text file. Use a library backup to keep your
        links, images and review history.
      </p>
      <div className="row wrap">
        <input
          type="file"
          hidden
          ref={fileInput}
          aria-label="Card file"
          accept=".txt,.tsv,text/plain,text/tab-separated-values"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <button autoFocus className="btn" disabled={loading} onClick={() => fileInput.current?.click()}>
          <Upload size={16} />
          {loading ? 'Reading…' : 'Choose text file'}
        </button>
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
        <summary>File format</summary>
        <p>
          In Anki, export notes in plain text with the tab separator. Turn off HTML and media references.
          Include deck names if you want to keep them.
        </p>
        <p>
          For a custom UTF-8 .txt or .tsv file, put the front and back on each line with a tab between
          them. Add a header of Front, Back, Deck separated by tabs to include deck names. Each file can
          contain up to 50,000 cards and 16 MiB of text.
        </p>
      </details>
      {error && <p role="alert">{error} Your cards are unchanged.</p>}
      {parsed && preview && (
        <div className="lc-preview">
          <h3 className="truncate">{filename}</h3>
          {needsDeck && (
            <label>
              Deck for unassigned cards
              <input
                maxLength={512}
                value={target}
                placeholder="General"
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          )}
          {preview.additions.length > 0 && (
            <table>
              <caption>Import preview · first {label(Math.min(preview.additions.length, 3))}</caption>
              <thead>
                <tr>
                  <th>Front</th>
                  <th>Back</th>
                  <th>Deck</th>
                </tr>
              </thead>
              <tbody>
                {preview.additions.slice(0, 3).map((card, i) => (
                  <tr key={i}>
                    <td>{card.front.slice(0, 170)}</td>
                    <td>{card.back.slice(0, 170)}</td>
                    <td>{card.deck.slice(0, 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {parsed.ignoredFields && <p>Additional columns such as tags will be skipped.</p>}
          <div className="between wrap">
            <p role="status">
              {label(preview.additions.length)} ready. {preview.duplicates}{' '}
              {preview.duplicates === 1 ? 'duplicate' : 'duplicates'} skipped.
            </p>
            <button className="btn primary" disabled={!preview.additions.length} onClick={save}>
              Import {label(preview.additions.length)}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
