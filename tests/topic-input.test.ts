import { describe, expect, it } from 'vitest'
import {
  completeTopic,
  normalizeTopics,
  parseTopics,
  topicLine,
  topicMatches,
  topicRange,
} from '../src/zettel/topics'

describe('Topic editing', () => {
  it('normalizes imported names once and preserves embedded hashes and multiword topics', () => {
    const topics = normalizeTopics([' # #NASA', '  #NA SA  ', '#', 'nasa', '  ', 'C#', ' # c# '])
    expect(topics).toEqual(['nasa', 'na sa', 'c#'])
    expect(normalizeTopics(topics)).toBe(topics)
    expect(parseTopics('NASA, #Na Sa   #nasa #C#')).toEqual(topics)
    expect(topicLine(topics)).toBe('#nasa #na sa #c#')
    expect(parseTopics(topicLine(topics))).toEqual(topics)
  })

  it('matches a prefix inside a token and replaces that token without moving its neighbors', () => {
    const text = '#first,  MeXX   #last one'
    const range = topicRange(text, text.indexOf('X'))
    expect(range.query).toBe('me')
    expect(completeTopic(text, range, 'memory palace')).toEqual({
      text: '#first,  #memory palace   #last one',
      caret: '#first,  #memory palace'.length,
    })
    expect(topicRange(text, text.indexOf(',')).query).toBe('first')
    expect(topicRange(text, text.indexOf(',') + 1).query).toBe('')
    expect(topicRange(text, text.length).query).toBe('last one')
  })

  it('lists prefixes before partial matches, skips existing tags and respects the limit', () => {
    const options = ['working memory', 'memory', 'memory palace', 'metaphors', 'planet', 'first']
    const text = '#memory #me #first'
    expect(topicMatches(text, topicRange(text, text.indexOf(' #first')), options)).toEqual([
      'memory palace',
      'metaphors',
      'working memory',
    ])
    expect(topicMatches('#', topicRange('#', 1), options, 2)).toEqual(['working memory', 'memory'])
    expect(topicMatches('#memory', topicRange('#memory', 7), ['memory'])).toEqual([])
  })
})
