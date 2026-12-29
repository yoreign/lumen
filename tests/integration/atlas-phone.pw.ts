import type { Page } from '@playwright/test'
import { seed } from '../../src/seed'
import { indexNotes } from '../../src/links'
import { expect, test } from './harness'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

// Check what was actually painted. A direct edge must lead to a real
// neighbor and the line must not disappear under any unrelated label.
async function geometry(p: Page, desktop = false) {
  return p.locator('.map-plane').evaluate((canvas, desktop) => {
    const rect = canvas.getBoundingClientRect()
    const top = canvas.querySelector('.atlas-tools')!.getBoundingClientRect().bottom
    const bottom = canvas.querySelector('.map-bottom')!.getBoundingClientRect().top
    const nodes = [...canvas.querySelectorAll<HTMLButtonElement>('[data-node]')].map((el) => {
      const box = el.getBoundingClientRect()
      return {
        id: el.dataset.node!,
        selected: el.ariaPressed === 'true',
        onScreen:
          box.left >= rect.left && box.right <= rect.right && box.top >= top && box.bottom <= bottom,
        x: parseFloat(el.style.left),
        y: parseFloat(el.style.top),
        w: el.offsetWidth,
        h: el.offsetHeight,
      }
    })
    const root = nodes.find((n) => n.selected)!
    const edges = [...canvas.querySelectorAll<SVGPathElement>('.map-world svg path')]
    const crossings: string[] = []
    const endpoints: string[] = []
    for (const line of edges) {
      if (desktop && !line.classList.contains('selected-edge')) continue
      const a = line.dataset.from!,
        b = line.dataset.to!
      if (line.classList.contains('selected-edge')) {
        const neighbor = a === root.id ? b : a
        endpoints.push(neighbor)
        const end = line.getPointAtLength(a === root.id ? line.getTotalLength() : 0)
        const destination = nodes.find((n) => n.id === neighbor)!
        if (
          Math.abs(end.y - destination.y) > 1 ||
          Math.abs(Math.abs(end.x - destination.x) - (desktop ? 0 : destination.w / 2)) > 4
        )
          crossings.push('Detached link to ' + neighbor)
      }
      const other = nodes.filter((n) => n.id !== a && n.id !== b)
      const length = line.getTotalLength()
      for (let i = 0; i <= length; i += 3) {
        const point = line.getPointAtLength(i)
        const label = other.find(
          (n) => Math.abs(n.x - point.x) < n.w / 2 && Math.abs(n.y - point.y) < n.h / 2,
        )
        if (label) {
          crossings.push(a + ' → ' + b + ' crosses ' + label.id)
          break
        }
      }
    }
    return {
      id: root.id,
      visible: root.onScreen,
      direct: endpoints.sort(),
      inView: nodes.filter((n) => endpoints.includes(n.id) && n.onScreen).length,
      all: nodes.filter((n) => n.onScreen).length,
      crossings,
    }
  }, desktop)
}
test.describe('Atlas on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test('traces the selected note in both layouts and fits two complete branches around the inspector', async ({
    page: p,
  }) => {
    const { data } = seed()
    const root = data.notes[0].id
    const adjacent = [...indexNotes(data.notes).adjacent.get(root)!].sort()
    await p.goto('/#atlas')
    const network = button(p, 'Network layout')
    const tree = button(p, 'Mind map layout')
    await expect(network).toHaveAttribute('aria-pressed', 'true')
    await expect
      .poll(() => geometry(p))
      .toMatchObject({ id: root, visible: true, direct: adjacent, crossings: [] })
    await tree.tap()
    await expect(tree).toHaveAttribute('aria-pressed', 'true')
    await expect
      .poll(() => geometry(p))
      .toMatchObject({
        id: root,
        visible: true,
        direct: adjacent,
        inView: adjacent.length,
        crossings: [],
      })
    await button(p, 'Show both levels').tap()
    await expect.poll(() => geometry(p)).toMatchObject({ all: data.notes.length, crossings: [] })
    await button(p, 'Focus on direct links').tap()
    await button(p, 'Toggle note panel').tap()
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [360, 640],
      [568, 320],
      [750, 880],
    ]) {
      await p.setViewportSize({ width, height })
      await expect
        .poll(
          async () => {
            const view = await geometry(p)
            return view.visible && view.inView >= 2 && !view.crossings.length
          },
          { message: 'Two clear branches at ' + width + ' x ' + height },
        )
        .toBe(true)
    }
    await p.setViewportSize({ width: 390, height: 844 })
    const child = p.locator('.atlas-node[data-connected]').filter({ hasText: 'The spacing effect' })
    await child.tap()
    await expect(p.locator('.atlas-panel h1')).toHaveText('The spacing effect')
    const selected = data.notes.find((n) => n.title === 'The spacing effect')!
    await expect
      .poll(() => geometry(p))
      .toMatchObject({
        id: selected.id,
        visible: true,
        direct: [...indexNotes(data.notes).adjacent.get(selected.id)!].sort(),
        crossings: [],
      })
    await network.tap()
    await expect.poll(() => geometry(p)).toMatchObject({ id: selected.id, visible: true, crossings: [] })
  })

  test('a branch can be traversed by keyboard, dragged and reset without pinning the network', async ({
    page: p,
  }) => {
    await p.goto('/#atlas')
    await button(p, 'Mind map layout').tap()
    const root = p.locator('.atlas-node[aria-pressed=true]')
    const initial = await root.getAttribute('data-node')
    await p.keyboard.press('Shift+ArrowDown')
    await expect(root).not.toHaveAttribute('data-node', initial!)
    await expect(p.locator('.atlas-panel')).toBeVisible()
    await button(p, 'Close note panel').tap()
    const original = await root.boundingBox()
    if (!original) throw Error('No selected branch')
    const x = original.x + original.width / 2,
      y = original.y + original.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + 32, y + 12, { steps: 5 })
    await p.mouse.up()
    const reset = button(p, 'Reset layout')
    await expect(reset).toBeVisible()
    await expect.poll(async () => (await root.boundingBox())?.x).toBeCloseTo(original.x + 32, 0)
    await reset.tap()
    await expect(reset).toHaveCount(0)
    await button(p, 'Network layout').tap()
    await expect(reset).toHaveCount(0)
    await expect.poll(() => geometry(p)).toMatchObject({ crossings: [], visible: true })
  })
})

test('desktop traces each selection around unrelated labels without moving them', async ({ page }) => {
  const { data } = seed()
  const notes = data.notes
  const adjacent = indexNotes(notes).adjacent
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/#atlas')
  const nodes = page.locator('.atlas-node')
  await expect(nodes).toHaveCount(notes.length)
  const positions = () =>
    nodes.evaluateAll((els) =>
      els.map((el) => [(el as HTMLElement).style.left, (el as HTMLElement).style.top]),
    )
  const before = await positions()
  for (const n of notes) {
    await expect(page.locator('.atlas-node[aria-pressed=true]')).toHaveAttribute('data-node', n.id)
    expect(await geometry(page, true)).toMatchObject({
      id: n.id,
      direct: [...adjacent.get(n.id)!].sort(),
      crossings: [],
    })
    expect(await positions()).toEqual(before)
    await page.keyboard.press('j')
  }
})
