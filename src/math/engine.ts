import { render } from 'katex'
import 'katex/dist/katex.min.css'

export function typeset(host: HTMLElement, tex: string, displayMode: boolean) {
  render(tex, host, {
    displayMode,
    output: 'htmlAndMathml',
    strict: 'error',
    throwOnError: true,
    trust: false,
    macros: {},
    globalGroup: false,
    maxExpand: 200,
    maxSize: 10,
  })
}
