import { normalize } from './links'

// Results arrive in preference order inside each tier. Do not stop at the
// first page of body text: an exact title can be anywhere in a large library.
export function rankedMatches<T>(query: string, limit = Infinity) {
  const term = normalize(query)
  const tiers: T[][] = [[], [], [], []]
  function add(title: string, body: () => string, item: () => T) {
    const key = normalize(title)
    const rank = !term || key === term ? 0 : key.startsWith(term) ? 1 : key.includes(term) ? 2 : 3
    const tier = tiers[rank]
    if (tier.length < limit && (rank < 3 || normalize(body()).includes(term))) tier.push(item())
  }
  return { add, results: () => tiers.flat().slice(0, limit), full: () => tiers[0].length >= limit }
}

// Prefer the intended reference even when many newer titles start with it.
export function titleMatches<T extends { id: string; title: string; address?: string }>(
  items: T[],
  query: string,
  limit: number,
  skip?: Set<string>,
) {
  const matches = rankedMatches<T>(query, limit)
  for (const item of items) {
    if (skip?.has(item.id)) continue
    matches.add(
      item.address === query.trim() ? item.address : item.title,
      () => item.address ?? '',
      () => item,
    )
    if (matches.full()) break
  }
  return matches.results()
}
