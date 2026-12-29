import { formulas } from '../math/syntax'

export type TextRun = { text: string; changed: boolean }

let segmenter: Intl.Segmenter | undefined

function clusters(text: string) {
  // Check raw length first. Even a single visible character can contain
  // thousands of combining marks. Never split an emoji or accent as fallback.
  if (
    text.length > 256 ||
    !text.trim() ||
    /[\r\n\v\f\u0085\u2028\u2029]/.test(text) ||
    formulas(text).length ||
    typeof Intl.Segmenter !== 'function'
  )
    return
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const parts = Array.from(segmenter.segment(text), ({ segment }) => segment)
  if (parts.length <= 80) return parts
}

function append(runs: TextRun[], text: string, changed: boolean) {
  const last = runs.at(-1)
  if (last?.changed === changed) last.text += text
  else runs.push({ text, changed })
}

/** Align short answers by their longest common subsequence. Compare only
 * canonical forms and always return the original, copyable characters. */
export function compareText(answer: string, reference: string) {
  const a = clusters(answer)
  const b = clusters(reference)
  if (!a || !b) return
  const left = a.map((c) => c.normalize('NFC'))
  const right = b.map((c) => c.normalize('NFC'))
  const common = Array.from({ length: a.length + 1 }, () => new Uint8Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] =
        left[i] === right[j] ? 1 + common[i + 1][j + 1] : Math.max(common[i + 1][j], common[i][j + 1])
    }
  }

  const typed: TextRun[] = []
  const expected: TextRun[] = []
  let firstDifference: number | undefined
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (left[i] === right[j]) {
      append(typed, a[i++], false)
      append(expected, b[j++], false)
    } else {
      firstDifference ??= i + 1
      if (j === b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1]))
        append(typed, a[i++], true)
      else append(expected, b[j++], true)
    }
  }
  return { typed, expected, firstDifference }
}
