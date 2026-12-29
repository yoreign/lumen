import { expect, test } from 'vitest'
import { citationResolver, verifiedSpan } from '../../src/reader/text'

const lookup = (text: string, pdf = false) =>
  citationResolver(text, (source) => verifiedSpan(text, source), pdf)

test('a PDF transcript never steals a matching native heading, including a whole-page scan', () => {
  const quote = 'Figure 1'
  const locate = lookup('Figure 1. Albedo on the lake.', true)
  for (const fraction of [undefined, 0, 0.85]) expect(locate({ quote, fraction })).toBeUndefined()
  const position = { start: 0, end: quote.length }
  expect(locate({ quote, ...position, fraction: 0.85 })).toEqual(position)
  expect(locate({ quote, id: 'saved' })).toEqual(position)
  expect(locate({ quote, highlightId: 'saved' })).toEqual(position)
})

test('legacy citations require a complete, case-sensitive, unique quotation', () => {
  const prefix = 'ice '.repeat(135)
  const text = prefix + 'thins. ' + prefix + 'grows.'
  const locate = lookup(text)
  const quote = prefix + 'grows.'
  expect(locate({ quote })).toEqual({ start: text.indexOf(quote), end: text.length })
  expect(locate({ quote: prefix + 'melts.' })).toBeUndefined()
  expect(locate({ quote: 'Ice' })).toBeUndefined()
  expect(locate({ quote: 'ice' })).toBeUndefined()
  expect(lookup('ababa')({ quote: 'aba' })).toBeUndefined()
  expect(lookup('coldwater')({ quote: 'cold water' })).toBeUndefined()
  expect(locate({ quote: 'grows.', fraction: 0 })).toBeUndefined()
})

test('incomplete and stale positions never fall through to a different occurrence', () => {
  const locate = lookup('rain, rain, snow')
  expect(locate({ quote: 'rain', start: 6, end: 10 })).toEqual({ start: 6, end: 10 })
  expect(locate({ quote: 'rain', start: 12, end: 16 })).toBeUndefined()
  expect(locate({ quote: 'snow', start: 0, end: 4 })).toBeUndefined()
  expect(locate({ quote: 'snow', start: 12 })).toBeUndefined()
  expect(locate({ quote: 'snow', end: 16 })).toBeUndefined()
})
