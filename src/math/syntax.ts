export const maxFormulaLength = 1536
const maxBodyLength = 12_000

export function mathBudget(max = 48, characters = maxBodyLength) {
  let count = 0
  let total = 0
  return (source: string) => ++count <= max && (total += source.length) <= characters
}

export function delimiter(first: number, second: number) {
  if (first === 36 && second === 36) return 36
  if (first !== 92) return
  if (second === 40) return 41
  if (second === 91) return 93
}

/** One scanner for plain card fields and micromark's streamed character codes. */
export function terminator(close: number) {
  let slash = false
  let dollar = false
  let length = 0
  return (code: number): 'more' | 'done' | 'invalid' => {
    if (++length > maxFormulaLength + 2) return 'invalid'
    if (slash) {
      slash = false
      if (close !== 36 && code === close) return 'done'
      // A fresh opener belongs to the next candidate, not a broken earlier one.
      if (code === 40 || code === 91) return 'invalid'
      return 'more'
    }
    if (code === 36 && dollar) return close === 36 ? 'done' : 'invalid'
    slash = code === 92
    dollar = code === 36
    return 'more'
  }
}

export interface Formula {
  start: number
  end: number
  source: string
}

/** Keep code snippets, code fences and escaped delimiters literal in plain text. */
export function formulas(text: string, compact = false): Formula[] {
  const result: Formula[] = []
  if (!text.includes('\\(') && !text.includes('\\[') && !text.includes('$$')) return result
  // A browser page can show forty prompts simultaneously.
  const accept = compact ? mathBudget(2, 256) : mathBudget()
  for (let i = 0; i < text.length - 1;) {
    const char = text[i]
    if (char === '`' || text.startsWith('~~~', i)) {
      let n = 1
      while (text[i + n] === char) n++
      const end = text.indexOf(char.repeat(n), i + n)
      if (end < 0 && n >= 3) break
      i = end < 0 ? i + n : end + n
      continue
    }
    const close = delimiter(text.charCodeAt(i), text.charCodeAt(i + 1))
    if (!close) {
      i += char === '\\' ? 2 : 1
      continue
    }
    const scan = terminator(close)
    let end = i + 2
    while (end < text.length) {
      const status = scan(text.charCodeAt(end++))
      if (status === 'invalid') break
      if (status !== 'done') continue
      const source = text.slice(i, end)
      if (source.slice(2, -2).trim()) {
        if (!accept(source)) return result
        result.push({ start: i, end, source })
      }
      i = end - 2
      break
    }
    i += 2
  }
  return result
}

// Keep untrusted imported fields to ordinary math. No programmable definitions,
// HTML extensions, external content or large layout instructions.
const forbidden =
  /\\(?:[egx]?def|global|let|futurelet|expandafter|csname|catcode|newcommand|renewcommand|providecommand|includegraphics|url|href|html[A-Za-z]*|input|write|read)(?![A-Za-z])/
// Keep environments to ordinary matrices and displays. These have a size
// determined by the input itself, with no separate column count to allocate.
const unsupportedEnvironment =
  /\\begin(?![A-Za-z])(?!\s*\{(?:[pbBvV]?matrix\*?|smallmatrix|array|[dr]?cases|align\*?|aligned|split|gather(?:ed|\*)?|equation\*?)\})/
const oversizedNegativeSpace =
  /(?:[{\[]|\\(?:m?kern|m?hskip))\s*-\s*\d{3,}(?:\.\d*)?\s*(?:em|ex|mu|pt|mm|cm|in|bp|pc|dd|cc|sp|px)\b/i

export function safeFormula(tex: string) {
  if (
    !tex ||
    tex.length > maxFormulaLength ||
    forbidden.test(tex) ||
    unsupportedEnvironment.test(tex) ||
    oversizedNegativeSpace.test(tex)
  )
    return false
  let depth = 0
  let commands = 0
  let cells = 0
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] === '\\') {
      if (++commands > 180) return false
      if (tex[++i] === '\\' && ++cells > 96) return false
    } else if (tex[i] === '{' && ++depth > 24) return false
    else if (tex[i] === '}' && --depth < 0) return false
    else if (tex[i] === '&' && ++cells > 96) return false
  }
  return depth === 0
}
