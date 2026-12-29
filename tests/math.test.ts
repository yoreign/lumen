import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { remarkStudyMath, mathComponents } from '../src/math/markdown'
import { formulas, safeFormula, maxFormulaLength } from '../src/math/syntax'
import { exportDeck, parseDeck } from '../src/recall/plainText'

function markup(text: string) {
  return renderToStaticMarkup(
    createElement(Markdown, {
      children: text,
      remarkPlugins: [gfm, remarkStudyMath],
      components: mathComponents,
    }),
  )
}

function sources(text: string) {
  return formulas(text).map((it) => it.source)
}

const inline = String.raw`\(f(x) = x^2\)`
const block = String.raw`\[\frac{a_b}{c_d}\]`
const matrix = String.raw`$$
\begin{pmatrix}
a & b \\
c & d
\end{pmatrix}
$$`

describe('math delimiters across cards and Markdown', () => {
  it('keeps TeX source through a plain text Anki deck round trip', () => {
    const cards = [{ front: 'Find ' + inline, back: matrix + '\n' + block, deck: 'STEM' }]
    const recovered = parseDeck(exportDeck(cards)).cards
    expect(recovered).toEqual(cards)
    expect(sources(recovered[0].back)).toEqual([matrix, block])
  })

  it('recognizes all three forms including adjacent and multiline equations', () => {
    const text = 'Given ' + inline + block + '\n\n' + matrix
    expect(sources(text)).toEqual([inline, block, matrix])
    const html = markup(text)
    expect(html.match(/lm-equation/g)).toHaveLength(3)
    expect(html.match(/lm-block/g)).toHaveLength(2)
    expect(html).toContain('a &amp; b')
    expect(html).toContain('a_b')
  })

  it('leaves currency, code, escaped delimiters and prose alone', () => {
    for (const text of [
      'A $5 notebook and a $12 pen.',
      '$x$ is single-dollar text.',
      '`' + inline + '` and `' + block + '`',
      '```tex\n' + inline + '\n' + matrix + '\n```',
      '~~~\n' + block + '\n~~~',
      String.raw`\\(escaped\\) and \$$5`,
      'Read *this* first. [An ordinary link](https://example.test)',
    ]) {
      expect(sources(text), text).toEqual([])
      expect(markup(text), text).not.toContain('lm-equation')
    }
  })

  it('lets CommonMark handle surrounding emphasis, links, tables and nested code', () => {
    const text =
      '**Given** ' +
      inline +
      ' [read](#wiki-Math)\n\n| Prompt |\n| --- |\n| ' +
      block +
      ' |\n\n> `' +
      matrix +
      '`'
    const html = markup(text)
    expect(html).toContain('<strong>Given</strong>')
    expect(html).toContain('<a href="#wiki-Math">read</a>')
    expect(html).toContain('<table>')
    expect(html).toContain('<code>')
    expect(html.match(/lm-equation/g)).toHaveLength(2)
  })

  it('recovers after an unclosed marker and copies escaped backslashes faithfully', () => {
    const input = String.raw`\(unclosed then \(a\\) + b\)`
    expect(sources(input)).toEqual([String.raw`\(a\\) + b\)`])
    expect(markup(input).match(/lm-equation/g)).toHaveLength(1)
    expect(sources(String.raw`\(\) $$$$ \[ \]`)).toEqual([])
  })

  it('keeps Markdown line endings, blockquotes and malformed input safe to preview', () => {
    for (const newline of ['\n', '\r', '\r\n']) {
      const equation = matrix.replaceAll('\n', newline)
      expect(markup(equation).match(/lm-equation/g)).toHaveLength(1)
      expect(
        markup(
          equation
            .split(newline)
            .map((line) => '> ' + line)
            .join(newline),
        ),
      ).toContain('<blockquote>')
    }
    for (const text of [
      '\\(',
      '$$',
      '\\[missing',
      '\\(' + 'a'.repeat(maxFormulaLength + 1) + '\\)',
      '\\[a\n\nb\\]',
    ]) {
      expect(markup(text)).not.toContain('lm-equation')
    }
  })

  it('uses per-document budgets while retaining text beyond each limit', () => {
    const text = (inline + ' ').repeat(70)
    expect(formulas(text)).toHaveLength(48)
    expect(formulas(text, true)).toHaveLength(2)
    expect(formulas('$$' + 'x'.repeat(257) + '$$', true)).toHaveLength(0)
    expect(markup(text).match(/lm-equation/g)).toHaveLength(48)
    expect(markup(text).match(/f\(x\)/g)).toHaveLength(70)
    expect(sources('$$' + 'a'.repeat(maxFormulaLength + 1) + '$$')).toEqual([])
    expect(sources(('$$' + 'a'.repeat(1400) + '$$ ').repeat(20))).toHaveLength(8)
  })
})

describe('untrusted expressions', () => {
  it('accepts standard TeX, matrices, escaped braces and integrals', () => {
    for (const item of [
      inline,
      block,
      matrix,
      String.raw`\[\int_0^1 (x+1) \,dx = \frac32\]`,
      String.raw`\(\{a,b\}\)`,
    ])
      expect(safeFormula(item.slice(2, -2))).toBe(true)
  })

  it('rejects malformed groups, macros, remote resources, HTML and excessive layout', () => {
    for (const item of [
      String.raw`\href{https://example.test}{a}`,
      String.raw`\includegraphics{https://example.test}`,
      String.raw`\htmlStyle{color:blue}{x}`,
      String.raw`\newcommand{\hello}{x}`,
      String.raw`\gdef\hello{1}`,
      String.raw`\begin{alignedat}{64}a&b\end{alignedat}`,
      String.raw`\hspace{-500em}`,
      'x'.repeat(maxFormulaLength + 1),
      '{'.repeat(25) + 'a' + '}'.repeat(25),
      'a&'.repeat(97),
      '{x',
      '}x{',
    ])
      expect(safeFormula(item)).toBe(false)
  })
})
