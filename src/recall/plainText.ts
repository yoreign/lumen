import type { Flashcard } from './types'

type PlainCard = Pick<Flashcard, 'front' | 'back' | 'deck'>
export interface TextDeck {
  cards: PlainCard[]
  ignoredFields: boolean
}

const maxBytes = 16 * 1024 * 1024
const maxRows = 50_000

export async function readDeck(file: File): Promise<TextDeck> {
  if (!/\.(txt|tsv)$/i.test(file.name)) throw Error('Choose a .txt or .tsv file exported as plain text.')
  if (file.size > maxBytes) throw Error('Split files larger than 16 MiB into smaller text files.')
  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw Error('Save the file as UTF-8 plain text and try again.')
  }
  return parseDeck(text)
}

/** Quoted tabs and line breaks belong to the field. Keep source line numbers for errors. */
function* records(text: string) {
  let index = 0
  let line = 1
  while (index < text.length) {
    const rowStart = line
    if (text[index] === '#') {
      const end = text.indexOf('\n', index)
      const comment = text.slice(index + 1, end === -1 ? undefined : end)
      yield { comment, line: rowStart }
      index = end === -1 ? text.length : end + 1
      line++
      continue
    }
    const fields: string[] = []
    while (true) {
      if (fields.length >= 512) throw Error('Too many columns on line ' + rowStart + '.')
      if (text[index] === '"') {
        const start = ++index
        while (index < text.length) {
          if (text[index] === '"') {
            if (text[index + 1] !== '"') break
            index++
          }
          if (text[index] === '\n') line++
          index++
        }
        if (index === text.length) throw Error('Unclosed quotation mark on line ' + rowStart + '.')
        fields.push(text.slice(start, index).replaceAll('""', '"').trim())
        index++
        if (index < text.length && text[index] !== '\t' && text[index] !== '\n') {
          throw Error('Unexpected text after a quoted field on line ' + line + '.')
        }
      } else {
        const start = index
        while (index < text.length && text[index] !== '\t' && text[index] !== '\n') index++
        fields.push(text.slice(start, index).trim())
      }
      if (text[index] !== '\t') break
      index++
    }
    if (fields.some(Boolean)) yield { fields, line: rowStart }
    index++
    line++
  }
}

function column(value: string, line: number) {
  const position = Number(value)
  if (!Number.isInteger(position) || position < 1 || position > 512) {
    throw Error('Invalid column number on line ' + line + '.')
  }
  return position - 1
}

/**
 * Support Anki's plain-text file headers. Never parse a field as markup,
 * follow embedded URLs, or transfer the scheduling history of another app.
 */
export function parseDeck(text: string): TextDeck {
  if (text.includes('\0')) throw Error('Use a UTF-8 text file with a tab between the front and back.')
  const cards: PlainCard[] = []
  let ignoredFields = false
  let deck = ''
  let deckColumn = -1
  const excluded = new Set<number>()
  let names: string[] = []
  let front = -1
  let back = -1
  for (const row of records(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))) {
    if (row.comment !== undefined) {
      const split = row.comment.indexOf(':')
      if (split < 0 || cards.length) continue
      const key = row.comment.slice(0, split).trim().toLowerCase()
      const value = row.comment.slice(split + 1).trim()
      if (key === 'separator' && value.toLowerCase() !== 'tab') {
        throw Error('Choose the tab separator when exporting your flashcards.')
      }
      if (key === 'html' && value.toLowerCase() !== 'false') {
        throw Error('Export again with HTML and media references turned off.')
      }
      if (key === 'deck') deck = value
      if (key === 'deck column') deckColumn = column(value, row.line)
      if (key === 'columns') {
        names = value
          .toLowerCase()
          .split('\t', 513)
          .map((name) => name.trim())
        if (names.length > 512) throw Error('Too many column names in the file header.')
      }
      if (['guid column', 'notetype column', 'tags column'].includes(key)) {
        excluded.add(column(value, row.line))
      }
      continue
    }
    const fields = row.fields!
    if (!cards.length) {
      if (!names.length && /^front\tback(\tdeck)?$/i.test(fields.join('\t'))) {
        names = fields.map((name) => name.toLowerCase())
        continue
      }
      if (deckColumn < 0) deckColumn = names.indexOf('deck')
      if (excluded.has(deckColumn)) throw Error('The deck column conflicts with another Anki field.')
      if (deckColumn >= 0) excluded.add(deckColumn)
      const candidates = fields.map((_, i) => i).filter((i) => !excluded.has(i))
      front = names.includes('front') ? names.indexOf('front') : candidates[0]
      back = names.includes('back') ? names.indexOf('back') : (candidates.find((i) => i !== front) ?? -1)
      if (excluded.has(front) || excluded.has(back) || front === back) {
        throw Error('The front and back must use separate text columns.')
      }
    }
    if (!fields[front] || !fields[back]) {
      throw Error('Line ' + row.line + ' needs a front and a back separated by a tab.')
    }
    if (cards.length === maxRows) throw Error('Import at most 50,000 flashcards at a time.')
    if (fields.some((value, i) => value && i !== front && i !== back && i !== deckColumn)) {
      ignoredFields = true
    }
    const destination = fields[deckColumn] || deck
    if (destination.length > 512)
      throw Error('Shorten the deck name on line ' + row.line + ' to 512 characters.')
    cards.push({ front: fields[front], back: fields[back], deck: destination })
  }
  if (!cards.length)
    throw Error('No flashcards found. Include at least one row with a front and a back.')
  return { cards, ignoredFields }
}

function identity(card: PlainCard) {
  return JSON.stringify([card.deck, card.front, card.back])
}

export function previewImport(parsed: TextDeck, existing: Flashcard[], target: string) {
  const seen = new Set(existing.map(identity))
  const additions: PlainCard[] = []
  for (const row of parsed.cards) {
    const card = { ...row, deck: row.deck || target.trim() || 'General' }
    const id = identity(card)
    if (seen.has(id)) continue
    seen.add(id)
    additions.push(card)
  }
  return { additions, duplicates: parsed.cards.length - additions.length }
}

function quote(text: string) {
  return '"' + text.replaceAll('"', '""') + '"'
}

export function exportDeck(cards: PlainCard[]) {
  const header = '#separator:tab\n#html:false\n#deck column:3\n#columns:Front\tBack\tDeck\n'
  return (
    header +
    cards.map((card) => [card.front, card.back, card.deck].map(quote).join('\t')).join('\n') +
    '\n'
  )
}
