import { expect, it } from 'vitest'
import { arrange, cardWidth, cardHeight } from '../src/maps/layout'
import type { Structure } from '../src/types'

const layout = (kind: Structure['kind'], depths: number[]) =>
  arrange({ kind, steps: depths.map((level, i) => ({ noteId: 'note-' + i, level })) })

it('separates the spine, branches and hub with stable outline addresses', () => {
  const depths = [0, 1, 1, 2, 0, 0, 1]
  for (const kind of ['train', 'hub'] as const) {
    const plan = layout(kind, depths)
    expect(plan.vertices.map((v) => v.address)).toEqual(['1', '1.1', '1.2', '1.2.1', '2', '3', '3.1'])
    expect(plan.edges.filter((e) => e.spine)).toHaveLength(kind === 'train' ? 2 : 0)
    expect(plan.edges.filter((e) => e.from < 0)).toHaveLength(kind === 'train' ? 0 : 3)
    expect(plan.edges.find((e) => e.to === 3)).toEqual({ from: 2, to: 3, spine: false })
  }
})

it('fits nested outlines without overlapping labels, through the supported 500 steps', () => {
  const nested = Array.from({ length: 500 }, (_, i) =>
    i % 13 < 6 ? i % 13 : Math.max(0, 10 - (i % 13)),
  )
  for (const kind of ['train', 'hub'] as const)
    for (const depths of [[], [0], new Array(18).fill(0), [0, 1, 2, 3, 4, 5], nested]) {
      const plan = layout(kind, depths)
      const nodes = plan.center ? [...plan.vertices, plan.center] : plan.vertices
      for (const [i, p] of nodes.entries()) {
        expect(p.x).toBeGreaterThanOrEqual(cardWidth / 2)
        expect(p.x).toBeLessThanOrEqual(plan.width - cardWidth / 2)
        expect(p.y).toBeGreaterThanOrEqual(cardHeight / 2)
        expect(p.y).toBeLessThanOrEqual(plan.height - cardHeight / 2)
        expect(
          nodes
            .slice(i + 1)
            .some((q) => Math.abs(q.x - p.x) < cardWidth && Math.abs(q.y - p.y) < cardHeight),
        ).toBe(false)
      }
    }
})

it('keeps a topic hub with short branches legible inside a laptop-width pane', () => {
  const plan = layout('hub', [0, 0, 1, 0, 1, 0])
  expect(plan.width).toBeLessThan(800)
  expect(plan.height).toBeLessThan(360)
  expect(plan.vertices[2].y - plan.vertices[1].y).toBeGreaterThan(cardHeight)
})
