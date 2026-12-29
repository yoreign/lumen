import { formulas, safeFormula } from '../math/syntax'

export type SuggestionInput = { text: string; title?: string; cue?: string }
export type SuggestionKind =
  'question' | 'definition' | 'reverse' | 'equation' | 'gap' | 'explain' | 'fallback'
export type CardSuggestion = {
  kind: SuggestionKind
  front: string
  back: string
  hint?: string
}

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
const question = /[?？؟]$/u
const markup = /[\x60\\$={}<>]|~~~|\[(?:…|\.{3})\]|\]\(|https?:\/\//i
const label = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '\u2019()/-]{0,68}$/u
const generic =
  /^(?:it|this|that|these|those|we|they|i|you|he|she|there|here|note|example|warning|tip|figure|chapter|section|answer|question|step|q|a)\b/i
const close: Record<string, string> = { '(': ')', '[': ']', '{': '}' }
// Keep dotted abbreviations such as U.S. imports and i.e. with their continuation.
const sentenceBreak = /(?<=[.!?؟])(?<!\p{L}\.\p{L}\.)(?<!\b(?:Dr|Mr|Ms|Mrs|Prof|St)\.)\s+|(?<=[。！？])/u

// A sum can contain an index such as i=1. Only split at a single outer equality.
function leftSide(expression: string) {
  if (!safeFormula(expression) || /[<>!%&:;?？؟]|\\(?:begin|end)\b|\\\\/.test(expression)) return
  const stack: string[] = []
  let equal = -1
  for (let i = 0; i < expression.length; i++) {
    const ch = expression[i]
    if (ch === '\\') i++
    else if (close[ch]) stack.push(close[ch])
    else if (')}]'.includes(ch)) {
      if (stack.pop() !== ch) return
    } else if (ch === '=' && !stack.length) {
      if (equal >= 0) return
      equal = i
    }
  }
  if (equal < 1 || stack.length) return
  const left = expression.slice(0, equal).trim()
  const right = expression.slice(equal + 1).trim()
  if (!left || !right || left === right || /[+\-*/^_]$/.test(left) || /[+\-*/^_]$|^[*/^_]/.test(right))
    return
  if (/^(?:[\s.{}()[\]…_]|\\(?:[lc]?dots|square|Box|boxed|underline|text)\b)+$/u.test(right)) return
  return { left, right }
}

function equation(text: string, title: string): CardSuggestion | undefined {
  if (!text.includes('=')) return
  const found = formulas(text)
  const line = text.split('\n', 1)[0].trim().replace(/[.]$/, '')
  if (!found.length) {
    // Only infer plain equations from short symbolic lines, never code or prose.
    if (
      line.length > 240 ||
      !/^[\p{L}\p{M}\p{N}\s=+\-−*/×÷·^(){}_.√]+$/u.test(line) ||
      /\p{L}\s+\p{L}/u.test(line) ||
      (/\p{L}{4}/u.test(line) && !/[+\-−*/×÷·^√]/.test(line))
    )
      return
  }
  for (const block of found.length ? found : [undefined]) {
    const source = block?.source ?? line
    const parts = leftSide(block ? source.slice(2, -2).trim() : source)
    if (!parts) continue
    const prompt = parts.left + ' = ?'
    const visible = block ? source.slice(0, 2) + prompt + source.slice(-2) : prompt
    const topic = title && !fold(title).includes(fold(parts.right)) ? title + '\n' : ''
    return {
      kind: 'equation',
      front: topic + 'What goes on the right-hand side?\n' + visible,
      back: source,
      ...(!topic && { hint: 'Add the topic or conditions if the left side could mean several things.' }),
    }
  }
}

function definition(sentence: string): CardSuggestion[] {
  const pair =
    /^(.{1,69}?)(\s+(?:is defined as|refers to|means|stands for|is|are)\s+|\s*[:：—]\s*|\s+[-–]\s+)(.+)$/iu.exec(
      sentence,
    )
  if (!pair) return []
  const [, term, separator, meaning] = pair
  const link = separator.trim().toLowerCase()
  const bare = term.replace(/^(?:a|an|the) /i, '')
  if (
    !label.test(term) ||
    !/\p{L}/u.test(term) ||
    generic.test(bare) ||
    bare.split(' ').length > 6 ||
    meaning.length < 2 ||
    meaning.length > 240 ||
    /^(?:not|never)\b/i.test(meaning) ||
    ((link === 'is' || link === 'are') && !/^(?:a|an|the) .+/i.test(meaning))
  )
    return []
  const abbreviation = link === 'stands for'
  const front = abbreviation ? 'What does ' + term + ' stand for?' : 'What does “' + term + '” mean?'
  const result: CardSuggestion[] = [{ kind: 'definition', front, back: meaning }]
  if (!fold(meaning).includes(fold(bare)) && meaning.length <= 160) {
    result.push({
      kind: 'reverse',
      front:
        (abbreviation ? 'Which abbreviation stands for this?' : 'Which term fits this description?') +
        '\n' +
        meaning,
      back: bare,
    })
  }
  return result
}

// Keep the modal, verb and object intact. This works for singular and plural
// subjects without guessing conjugations or turning a possibility into a fact.
function fact(sentence: string): CardSuggestion | undefined {
  const match =
    /^(.{1,68}?) (can|may|might|could) (lead to|result in|cause|trigger|improve|reduce|increase|prevent|produce|affect|change|support|absorb) ([^,;!?]{1,140})$/i.exec(
      sentence,
    )
  if (!match) return
  const [, subject, modal, verb, object] = match
  const back = object.replace(/(?<!\p{L}\.\p{L})\.$/u, '')
  if (
    !label.test(subject) ||
    generic.test(subject.replace(/^(?:an?|the) /i, '')) ||
    !back ||
    /\b(?:not|never|no|neither|nor|cannot|without|if|unless)\b|n['’]t\b/i.test(sentence)
  )
    return
  const name = subject.replace(/^(?:An?|The|Some|Many|[A-Z][a-z]+ing) /, (s) => s.toLowerCase())
  const front = 'What ' + modal + ' ' + name + ' ' + verb + '?'
  if (!fold(front).includes(fold(back))) return { kind: 'question', front, back }
}

// Keep the original sentence around one literal answer. Prefer explicit
// emphasis, a quantity or a short result over an arbitrary long word.
function gap(sentence: string, marked?: string): CardSuggestion | undefined {
  const words = sentence.match(/[\p{L}][\p{L}\p{M}\p{N}]*(?:['’‑-][\p{L}\p{M}]+)*/gu) ?? []
  if (words.length < 4 || /[?？؟]/.test(sentence)) return
  const quantity = sentence.match(/(?<![\p{L}\p{N}])[-−+]?\d+(?:[.,/]\d+)*(?![\p{L}\p{N}])/u)?.[0]
  const result = sentence.match(
    /\b(?:leads? to|causes?|results? in|depends? on|is called|known as|improves?|absorbs?|remains?|becomes?|is|are) ([^,.;:!?]{2,55}?)(?= (?:while|compared|when|if|unless|because|under)\b|[.!]?$)/i,
  )?.[1]
  const value =
    result && result.split(' ').length <= 6 && !/^(?:not|no|never)\b/i.test(result) ? result : undefined
  const setting = sentence.match(/^In (?:an? |the )?([^,]{3,48}), /i)?.[1]
  const content = words.filter(
    (w) =>
      w.length >= 5 &&
      !/^(?:about|after|again|before|being|could|every|first|other|should|their|there|these|thing|those|under|using|where|which|while|without|would)$/i.test(
        w,
      ),
  )
  const ranked = content.sort((a, b) => b.length - a.length)
  for (const answer of [marked, quantity, value, setting, ...ranked]) {
    if (!answer || answer.length > 60) continue
    const i = sentence.indexOf(answer)
    if (i < 0) continue
    const front = sentence.slice(0, i) + '[…]' + sentence.slice(i + answer.length)
    if (fold(front).includes(fold(answer)) || (front.match(/\p{L}/gu)?.length ?? 0) < 8) continue
    return { kind: 'gap', front, back: answer }
  }
}

/** Local, editable alternatives. Only copy answers from the supplied material.
 * A fallback can deliberately leave one side for the learner to complete. */
export function suggestCards({ text, title = '', cue = '' }: SuggestionInput): CardSuggestion[] {
  const raw = text.trim()
  if (!raw) return []
  const excerpt = raw.slice(0, 4096)
  const topic = title.length <= 80 && label.test(title.trim()) ? title.trim() : ''
  const options: CardSuggestion[] = []
  function add(item?: CardSuggestion) {
    if (
      item &&
      item.back.trim() &&
      !options.some((previous) => fold(previous.front) === fold(item.front))
    )
      options.push(item)
  }
  const supplied = cue.trim() || (question.test(title.trim()) ? title.trim() : '')
  if (supplied && supplied.length <= 4000 && raw.length <= 4096 && fold(supplied) !== fold(raw)) {
    add({
      kind: 'question',
      front: supplied,
      back: raw,
      ...(raw.length > 480 && { hint: 'Consider shortening the answer to one checkable point.' }),
    })
  }
  const math = equation(excerpt, topic)
  if (math) {
    add(math)
    return options
  }
  const paragraph = excerpt
    .replace(/^#{1,6}[ \t]+[^\n]{1,120}\n+\s*/, '')
    .split(/\n\s*\n/, 1)[0]
    .replace(/\s+/g, ' ')
    .trim()
  const marked = paragraph.match(/\*\*([^*]+)\*\*|\[\[([^\[\]]+)\]\]/)
  const plain = paragraph.replace(/\*\*([^*]+)\*\*|\[\[([^\[\]]+)\]\]/g, '$1$2')
  const [sentence, next] = plain.split(sentenceBreak, 2)
  if (sentence && sentence.length <= 360 && !markup.test(sentence)) {
    if (question.test(sentence)) {
      if (next && next.length <= 360 && !question.test(next) && !markup.test(next) && !supplied)
        add({
          kind: 'question',
          front: sentence.replace(/^Q:\s*/i, ''),
          back: next.replace(/^A:\s*/i, ''),
        })
    } else {
      const pair = definition(sentence)
      pair.forEach(add)
      if (!pair.length && !supplied) add(fact(sentence))
      if (!options.length && topic && !fold(topic).includes(fold(sentence).replace(/[.!。]$/, ''))) {
        add({
          kind: 'explain',
          front: 'How would you explain “' + topic + '” in your own words?',
          back: plain.length <= 480 && !markup.test(plain) ? plain : sentence,
        })
      }
      add(gap(sentence, marked?.[1] ?? marked?.[2]))
    }
  }
  if (options.length) return options
  if (raw.length > 4096) return []
  if (question.test(raw) && raw.length <= 240 && !markup.test(raw))
    return [{ kind: 'fallback', front: raw, back: '', hint: 'Add a checkable answer before saving.' }]
  if (
    label.test(raw) &&
    /\p{L}/u.test(raw) &&
    raw.split(/\s+/).length <= 4 &&
    !generic.test(raw) &&
    !/\b(?:is|are|was|has|can)\b/i.test(raw)
  )
    return [
      {
        kind: 'fallback',
        front: 'What does “' + raw + '” mean?',
        back: '',
        hint: 'Add the meaning in your own words.',
      },
    ]
  return [
    { kind: 'fallback', front: '', back: raw, hint: 'Write a specific question for this selection.' },
  ]
}
