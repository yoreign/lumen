import { characterEntities } from 'character-entities'
import type { Candidate, Reason } from './common'

export interface Layout {
  front: string
  back: string
}
export type Model = 'basic' | 'typed' | 'reverse' | 'optional' | 'cloze'

function pattern(value: string) {
  return value
    .trim()
    .replace(/<hr\s+id=["']?answer["']?\s*\/?>/gi, '<hr>')
    .replace(/<br\s*\/?>/gi, '<br>')
    .replace(/(\}\}|>)\s+(?=\{\{|<)/g, '$1')
}

// Match only the literal stock layouts. Never evaluate template code or
// assume the first two fields form an answer in an arbitrary note type.
export function recognize(names: string[], layouts: Layout[]): Model | undefined {
  if (names.some((name) => name.includes('|'))) return
  const fields = names.join('|')
  const matches = (ord: number, q: string, a: string) =>
    layouts[ord] && pattern(layouts[ord].front) === q && pattern(layouts[ord].back) === a
  if (
    layouts.length === 1 &&
    (fields === 'Text|Back Extra' || fields === 'Text|Extra') &&
    matches(0, '{{cloze:Text}}', '{{cloze:Text}}<br>{{' + names[1] + '}}')
  )
    return 'cloze'
  if (
    fields === 'Front|Back' &&
    layouts.length === 1 &&
    matches(0, '{{Front}}{{type:Back}}', '{{Front}}<hr>{{type:Back}}')
  )
    return 'typed'
  if (!matches(0, '{{Front}}', '{{FrontSide}}<hr>{{Back}}')) return
  if (fields === 'Front|Back' && layouts.length === 1) return 'basic'
  if (layouts.length !== 2) return
  if (fields === 'Front|Back' && matches(1, '{{Back}}', '{{FrontSide}}<hr>{{Front}}')) return 'reverse'
  if (
    fields === 'Front|Back|Add Reverse' &&
    matches(1, '{{#Add Reverse}}{{Back}}{{/Add Reverse}}', '{{FrontSide}}<hr>{{Front}}')
  )
    return 'optional'
}

const media =
  /<\s*(?:\/\s*)?(?:img|picture|svg|audio|video|source|object|embed|iframe|canvas|anki-play-icon)\b|\[(?:sound:|anki:|latex\]|\${1,2}\])|\\includegraphics\b/i
const unsupported = /<[!?a-z/]/i

// Decode just once, without an HTML parser or any DOM capable of fetching
// images. Preserve explicit line breaks and boundaries between blocks.
function plain(field: string) {
  let invalid = false
  const text = field.replace(/<[!?a-z/][^<>]*>/gi, (tag) => {
    if (/^<\/?(?:b|i|em|strong|u|span)\s*>$/i.test(tag)) return ''
    if (/^<br\s*\/?>$/i.test(tag)) return '\n'
    if (/^<\/?(?:div|p)\s*>$/i.test(tag)) return '\u001e'
    invalid = true
    return ''
  })
  if (invalid || unsupported.test(text)) return
  const result = text
    .replace(/\u001e[\s\u001e]*/g, '\n')
    .replace(/&(#(?:x[0-9a-f]{1,6}|\d{1,7})|[a-z][a-z\d]{1,31});/gi, (entity, key: string) => {
      if (key[0] !== '#') return Object.hasOwn(characterEntities, key) ? characterEntities[key] : entity
      const code = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1))
      if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        invalid = true
        return ''
      }
      return String.fromCodePoint(code)
    })
    .replace(/\u00a0/g, ' ')
    .trim()
  if (!invalid && !/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(result)) return result
}

function cloze(text: string, extra: string, ord: number, deck: string): Candidate | Reason {
  const deletion = /\{\{c([1-9]\d{0,2})::([^{}]+?)\}\}/g
  const outside = text.replace(deletion, '')
  if (/\{\{|\}\}/.test(outside)) return 'cloze'
  let found = false,
    invalid = false,
    answer = '',
    position = 0,
    hasCue = !!outside.trim()
  const front = text.replace(deletion, (whole, id: string, body: string, offset: number) => {
    const [part, hint, ...rest] = body.split('::')
    if (!part.trim() || rest.length) invalid = true
    answer += text.slice(position, offset) + part
    position = offset + whole.length
    if (Number(id) !== ord + 1) {
      hasCue = true
      return part
    }
    found = true
    if (hint?.trim()) hasCue = true
    return '[' + (hint?.trim() || '…') + ']'
  })
  if (!found || invalid || !hasCue) return 'cloze'
  answer += text.slice(position)
  return { front, back: extra ? answer + '\n\n' + extra : answer, deck }
}

export function convert(
  model: Model | undefined,
  ord: number,
  fields: string,
  deck?: string,
): Candidate | Reason {
  if (!deck || /[\0-\x1f]/.test(deck) || !fields) return 'incomplete'
  if (deck.length > 512 || fields.length > 32768) return 'oversized'
  if (media.test(fields)) return 'media'
  if (!model || !Number.isInteger(ord) || ord < 0) return 'model'
  const parts = fields.split('\u001f')
  if (parts.length !== (model === 'optional' ? 3 : 2)) return 'incomplete'
  const front = plain(parts[0]),
    back = plain(parts[1])
  if (front === undefined || back === undefined) return 'markup'
  if (media.test(front) || media.test(back)) return 'media'
  if (!front || (!back && model !== 'cloze')) return 'incomplete'
  if (model === 'cloze') return cloze(front, back, ord, deck)
  if (/\{\{c\d+::/i.test(front + back)) return 'cloze'
  if (ord === 0) return { front, back, deck }
  if (ord !== 1 || (model !== 'reverse' && model !== 'optional')) return 'model'
  if (model === 'optional' && !plain(parts[2])) return 'incomplete'
  return { front: back, back: front, deck }
}
