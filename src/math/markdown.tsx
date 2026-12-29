import type { Components } from 'react-markdown'
import type { Plugin } from 'unified'
import type { Tokenizer, State } from 'micromark-util-types'
import type {} from 'remark-parse'
import { delimiter, mathBudget, terminator } from './syntax'
import { Equation } from './MathText'

declare module 'micromark-util-types' {
  interface TokenTypeMap {
    studyMath: 'studyMath'
    studyMathEol: 'studyMathEol'
    studyMathLine: 'studyMathLine'
  }
}
declare module 'mdast-util-from-markdown' {
  interface CompileData {
    studyMath?: ReturnType<typeof mathBudget>
  }
}

// Parse before Markdown removes backslashes or interprets emphasis in TeX.
// Register only for prose, leaving inline and fenced code to CommonMark.
const tokenize: Tokenizer = function (effects, ok, nok) {
  return (first) => {
    if (first === null) return nok(first)
    effects.enter('studyMath')
    effects.enter('studyMathLine')
    effects.consume(first)
    return (second) => {
      if (second === null) return nok(second)
      const close = delimiter(first, second)
      if (!close) return nok(second)
      effects.consume(second)
      const scan = terminator(close)
      let atLineStart = false
      const inside: State = (code) => {
        if (code === null) return nok(code)
        const status = scan(code)
        if (status === 'invalid') return nok(code)
        // Micromark uses a separate empty token for each line break when
        // assembling multiline chunks. Leave the source itself untouched.
        const eol = code === -5 || code === -4 || code === -3
        if (eol) {
          if (!atLineStart) effects.exit('studyMathLine')
          effects.enter('studyMathEol')
        } else if (atLineStart) effects.enter('studyMathLine')
        effects.consume(code)
        if (eol) effects.exit('studyMathEol')
        atLineStart = eol
        if (status === 'more') return inside
        effects.exit('studyMathLine')
        effects.exit('studyMath')
        return ok
      }
      return inside
    }
  }
}

export const remarkStudyMath: Plugin = function () {
  const data = this.data()
  const syntax = (data.micromarkExtensions ??= [])
  const compile = (data.fromMarkdownExtensions ??= [])
  syntax.push({ text: { 36: { tokenize }, 92: { tokenize } } })
  compile.push({
    enter: {
      studyMath(token) {
        const source = this.sliceSerialize(token)
        const accept = (this.data.studyMath ??= mathBudget())
        const formula = source.slice(2, -2).trim() && accept(source)
        this.enter(
          {
            type: 'inlineCode',
            value: source,
            data: {
              hName: 'span',
              hProperties: { className: formula ? ['study-equation'] : [] },
              hChildren: [{ type: 'text', value: source }],
            },
          },
          token,
        )
      },
    },
    exit: {
      studyMath(token) {
        this.exit(token)
      },
    },
  })
}

export const mathComponents: Components = {
  span: ({ node: _node, children, className, ...rest }) =>
    className === 'study-equation' && typeof children === 'string' ? (
      <Equation source={children} />
    ) : (
      <span className={className} {...rest}>
        {children}
      </span>
    ),
}
