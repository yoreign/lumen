/** Rebuild static diagrams and equations. Never copy URLs, CSS, handlers,
 * animation, foreign content or executable annotations from a publication. */
const svg = 'http://www.w3.org/2000/svg'
const math = 'http://www.w3.org/1998/Math/MathML'
const shapes = new Set(
  'svg g rect path line circle ellipse polyline polygon text tspan title desc'.split(' '),
)
const attributes = [
  'viewBox',
  'preserveAspectRatio',
  'width',
  'height',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'fill-rule',
  'opacity',
  'stroke-opacity',
  'fill-opacity',
  'transform',
  'font-size',
  'text-anchor',
  'font-weight',
]
const notation = new Set(
  (
    'math semantics mrow mi mn mo mtext mspace ms mfrac msqrt mroot mstyle ' +
    'merror mpadded mphantom menclose msub msup msubsup munder mover munderover mmultiscripts mprescripts ' +
    'none mtable mtr mtd mlabeledtr'
  ).split(' '),
)

export function staticFigure(original: Element): Element | undefined {
  const vector = original.localName === 'svg'
  const allowed = vector ? shapes : notation
  let budget = 10_000
  function copy(element: Element, depth: number): Element | undefined {
    if (depth > 64 || --budget < 0 || !allowed.has(element.localName)) return
    const result = document.createElementNS(vector ? svg : math, element.localName)
    if (vector) {
      for (const key of attributes) {
        const value = element.getAttribute(key)
        if (
          value &&
          value.length < 200_000 &&
          /^[\w\s.,%+#()\-]+$/.test(value) &&
          !/url\s*\(/i.test(value)
        ) {
          result.setAttribute(key, value)
        }
      }
    } else if (element.localName === 'math' && element.getAttribute('display') === 'block') {
      result.setAttribute('display', 'block')
    }
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) result.append(child.textContent || '')
      if (child.nodeType === Node.ELEMENT_NODE) {
        const item = copy(child as Element, depth + 1)
        if (item) result.append(item)
      }
    }
    return result
  }
  return copy(original, 0)
}
