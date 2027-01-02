import { sameParts } from '../passages'
import type { Source } from '../types'

/** An in-book place carries text coordinates and scroll fractions, never a DOM node. */
export type Place = {
  page: number
  anchor?: string
  focus?: Source
  fraction: number
  across: number
}

type Trail = { back: Place[]; forward: Place[] }
export const emptyTrail: Trail = { back: [], forward: [] }

function same(a: Place, b: Place) {
  return (
    a.page === b.page &&
    Math.abs(a.fraction - b.fraction) < 0.000001 &&
    Math.abs(a.across - b.across) < 0.000001 &&
    a.focus?.start === b.focus?.start &&
    a.focus?.end === b.focus?.end &&
    a.focus?.quote === b.focus?.quote &&
    sameParts(a.focus ?? {}, b.focus ?? {}) &&
    a.focus?.highlightId === b.focus?.highlightId
  )
}

function append(stack: Place[], place: Place) {
  const last = stack.at(-1)
  return last && same(last, place) ? stack : [...stack.slice(-31), place]
}

export function remember(trail: Trail, from: Place, to: Place): Trail {
  if (same(from, to)) return trail
  return { back: append(trail.back, from), forward: [] }
}

export function retrace(trail: Trail, direction: keyof Trail, here: Place) {
  // Reading on after a jump can bring us back to the same spot without a jump.
  const index = trail[direction].findLastIndex((place) => !same(place, here))
  if (index < 0) return
  const dest = trail[direction][index]
  const remaining = trail[direction].slice(0, index)
  const next =
    direction === 'back'
      ? { back: remaining, forward: append(trail.forward, here) }
      : { back: append(trail.back, here), forward: remaining }
  return { dest, next }
}
