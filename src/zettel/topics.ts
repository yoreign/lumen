function canonical(raw: string) {
  return raw
    .replace(/^[\s#]+/u, '')
    .trimEnd()
    .toLowerCase()
}

/** The library stores tags without a leading hash. Keep the first occurrence in place. */
export function normalizeTopics(tags: string[]) {
  const seen = new Set<string>()
  let changed = false
  for (const raw of tags) {
    const tag = canonical(raw)
    if (!tag || tag !== raw || seen.has(tag)) changed = true
    if (tag) seen.add(tag)
  }
  return changed ? [...seen] : tags
}

/** A space is part of a topic unless the next word starts a new hashtag. */
export function parseTopics(input: string): string[] {
  return normalizeTopics(input.split(/,|\s+(?=#)/u))
}

export function topicLine(tags: string[]) {
  return tags.map((tag) => '#' + tag).join(' ')
}

/** Replace only the topic under the caret, leaving neighboring topics intact. */
export function topicRange(text: string, caret: number) {
  let start = 0
  let end = text.length
  for (const match of text.matchAll(/,|\s+(?=#)/gu)) {
    if (match.index! >= caret) {
      end = match.index!
      break
    }
    start = match.index! + match[0].length
  }
  // Match what the writer has typed so far, even while correcting a
  // word in the middle. An accepted completion replaces the full topic.
  const query = canonical(text.slice(start, Math.min(end, caret)))
  return { start, end, query }
}

type Range = ReturnType<typeof topicRange>

/** Prefer prefixes. Keep the library's frequency order within each group. */
export function topicMatches(text: string, range: Range, topics: string[], limit = 6) {
  const used = new Set(parseTopics(text))
  const starts: string[] = []
  const includes: string[] = []
  for (const topic of topics) {
    if (used.has(topic)) continue
    if (topic.startsWith(range.query)) starts.push(topic)
    else if (includes.length < limit && topic.includes(range.query)) includes.push(topic)
    if (starts.length >= limit) break
  }
  return [...starts, ...includes].slice(0, limit)
}

export function completeTopic(text: string, range: Range, topic: string) {
  const token = text.slice(range.start, range.end)
  const from = range.start + token.length - token.trimStart().length
  const to = from + token.trim().length
  const before = text.slice(0, from) + '#' + topic
  return { text: before + text.slice(to), caret: before.length }
}
