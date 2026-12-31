import type { Note } from './types'

type Point = { x: number; y: number }

// Desk shows up to 28 recent ideas. Reserve the first three tag groups'
// headings even when their notes appear late in the list.
export function deskMap(notes: Pick<Note, 'id' | 'tags'>[]) {
  const groups = [...new Set(notes.map((note) => note.tags[0]))]
  const hubs =
    groups.length === 1
      ? [{ x: 210, y: 126 }]
      : [
          { x: 126, y: 137 },
          { x: 268, y: 83 },
          { x: 279, y: 176 },
        ].slice(0, groups.length)
  const positions = new Map<string, Point & { main: boolean }>()
  const taken: Point[] = []
  function clear({ x, y }: Point) {
    return (
      x >= 9 &&
      x <= 411 &&
      y >= 9 &&
      y <= 237 &&
      hubs.every(
        (p) =>
          (Math.abs(p.x - x) >= 100 || p.y - y < 10 || p.y - y > 45) &&
          Math.hypot(p.x - x, p.y - y) >= 25,
      ) &&
      taken.every((p) => Math.hypot(p.x - x, p.y - y) >= 15)
    )
  }
  function place(target: Point) {
    if (clear(target)) return target
    // Only move dots that collide. Pick the nearest free spot in the 420 × 246 view.
    let best = target
    let distance = Infinity
    for (let x = 12; x <= 410; x += 16) {
      for (let y = 12; y <= 236; y += 16) {
        const d = (target.x - x) ** 2 + (target.y - y) ** 2
        if (d < distance && clear({ x, y })) {
          best = { x, y }
          distance = d
        }
      }
    }
    return best
  }
  const counts = groups.map(() => 0)
  for (const note of notes) {
    const group = groups.indexOf(note.tags[0])
    const center = hubs[group % hubs.length]
    const index = counts[group]++
    if (index === 0 && group < hubs.length) {
      positions.set(note.id, { ...center, main: true })
      continue
    }
    const angle = index * 2.4 + group * 2 + 1.5
    const radius = 38 + 13 * (index % 5)
    const point = place({
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius * 0.78,
    })
    taken.push(point)
    positions.set(note.id, { ...point, main: false })
  }
  return positions
}
