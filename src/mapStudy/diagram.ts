import { isMain } from '../zettel/branches'
import type { Note, LinkDescription } from '../types'
import type { Mask } from '../recall/types'
import { descriptionFor } from '../descriptions'
import { color } from '../context'

export type Choice = 'center' | 'branch' | 'relation'
type Label = { info: LinkDescription; reverse: boolean }
type Corner = { x: number; y: number; w: number; h: number }
export type Branch = { note: Note; description?: Label; place: Corner; caption: Corner; text: Corner }
export type Diagram = {
  width: number
  height: number
  origin: Note
  center: Corner
  main: Corner
  branches: Branch[]
}
export const maxBranches = 6
const short = (s: string, max: number) =>
  s.length > max ? s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : s

// Always position the target in the frame, including when the chosen note
// has many neighbors. Keep the other branches in the same order.
export function compose(notes: Note[], origin: Note, neighbors: Note[], target?: Note): Diagram {
  if (!isMain(origin)) throw new Error('Choose a main note for the diagram.')
  const eligible = neighbors.filter(isMain)
  const group = eligible.slice(0, maxBranches)
  if (target && eligible.includes(target) && !group.includes(target)) group[maxBranches - 1] = target
  const half = Math.ceil(group.length / 2)
  const width = group.length <= 1 ? 1210 : 1800
  const height = Math.max(500, half * 310 + 76)
  const center = { x: group.length <= 1 ? 50 : 650, y: (height - 278) / 2, w: 500, h: 278 }
  const main = { x: center.x + 14, y: center.y + 18, w: center.w - 28, h: center.h - 36 }
  const branches = group.map((note, i) => {
    const right = i % 2 === 0
    const count = right ? half : group.length - half
    const x = right ? width - 546 : 46
    const y = height / 2 + (Math.floor(i / 2) - (count - 1) / 2) * 310 - 122
    const description = descriptionFor(notes, origin.id, note.id)
    const place = { x, y, w: 500, h: 244 }
    const caption = { x: x + 32, y: y + 14, w: 444, h: 78 }
    const text = { x: x + 26, y: y + 100, w: 450, h: 130 }
    return { note, description, place, caption, text }
  })
  return { width, height, origin, center, main, branches }
}
export function maskFor(diagram: Diagram, choice: Choice, target: Note): Mask {
  const entry = diagram.branches.find((b) => b.note === target)
  const box =
    choice === 'center' || !entry ? diagram.main : choice === 'relation' ? entry.caption : entry.text
  return {
    x: box.x / diagram.width,
    y: box.y / diagram.height,
    w: box.w / diagram.width,
    h: box.h / diagram.height,
  }
}

export function questionFor(diagram: Diagram, choice: Choice, target: Note) {
  const entry = diagram.branches.find((b) => b.note === target)
  const { origin, branches } = diagram
  const desc = entry?.description
  const [a, b] = desc?.reverse ? [target, origin] : [origin, target]
  const relation = desc?.info
  const front =
    choice === 'center'
      ? 'Which idea belongs at the center of this map?'
      : choice === 'branch'
        ? 'Which linked idea is hidden on this map?'
        : 'How does “' + a.title + '” relate to “' + b.title + '”?'
  const back =
    choice === 'relation' && relation
      ? [a.title + ' ' + relation.label + ' ' + b.title, relation.reason].filter(Boolean).join('\n\n')
      : choice === 'branch'
        ? target.title
        : origin.title

  function caption(reveal: boolean) {
    const subject = !reveal && choice === 'center' ? 'Hidden' : short(origin.title, 76)
    const lines = branches.map(({ note, description }) => {
      const name = !reveal && choice === 'branch' && note === target ? 'Hidden' : short(note.title, 50)
      if (!description) return name
      if (!reveal && choice === 'relation' && note === target) return name + ' (link hidden)'
      return (
        name +
        ' (' +
        (description.reverse ? 'to center' : 'from center') +
        ', ' +
        short(description.info.label, 32) +
        ')'
      )
    })
    return 'Center — ' + subject + '. Linked ideas — ' + lines.join('. ') + '.'
  }
  return {
    front,
    back,
    noteId: choice === 'branch' ? target.id : origin.id,
    description: short(caption(true), 500),
    cue: short(caption(false), 800),
  }
}

type Brush = CanvasRenderingContext2D
function round(ctx: Brush, { x, y, w, h }: Corner, r: number, fill: string, stroke?: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.lineWidth = 3
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}
function fitted(
  ctx: Brush,
  text: string,
  rect: Corner,
  options: { size: number; minimum: number; lines: number; ink: string; serif?: boolean },
) {
  const lines: string[] = []
  const width = rect.w - 24
  let size = options.size
  const content = Array.from(short(text.trim().replace(/\s+/g, ' '), 200))
  for (; size >= options.minimum; size -= 2) {
    ctx.font =
      '600 ' +
      size +
      'px ' +
      (options.serif ? '"Source Serif 4 Variable", Georgia, serif' : '"Inter Variable",sans-serif')
    lines.length = 0
    let start = 0
    while (start < content.length && lines.length < options.lines) {
      let end = start + 1,
        space = 0
      while (
        end < content.length &&
        ctx.measureText(content.slice(start, end + 1).join('')).width <= width
      ) {
        if (content[end] === ' ') space = end
        end++
      }
      if (end < content.length && space > start && content[end] !== ' ' && space - start > 3) end = space
      const words = content.slice(start, end).join('').trim()
      if (words) lines.push(words)
      start = end
      while (content[start] === ' ') start++
    }
    if (size - 2 < options.minimum) {
      if (start < content.length && lines.length) {
        let last = Array.from(lines.at(-1)!)
        while (last.length > 1 && ctx.measureText(last.join('') + '…').width > width) last.pop()
        lines[lines.length - 1] = last.join('') + '…'
      }
      break
    }
    if (start >= content.length && lines.length * size * 1.13 < rect.h - 6) break
  }
  ctx.textBaseline = 'middle'
  ctx.fillStyle = options.ink
  ctx.textAlign = 'center'
  const line = size * 1.13
  lines.forEach((words, i) =>
    ctx.fillText(
      words,
      rect.x + rect.w / 2,
      rect.y + rect.h / 2 + (i - (lines.length - 1) / 2) * line + 1,
      width,
    ),
  )
}

export function draw(canvas: HTMLCanvasElement, diagram: Diagram) {
  const { width, height, center, main, origin, branches } = diagram
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Canvas is unavailable here.')
  ctx.fillStyle = '#fbf9f3'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#deddd4'
  for (let x = 25; x < width; x += 36) for (let y = 23; y < height; y += 36) ctx.fillRect(x, y, 3, 3)
  const sx = center.x + center.w / 2,
    sy = height / 2
  for (const { note, place } of branches) {
    const x = place.x + place.w / 2,
      y = place.y + place.h / 2,
      m = (sx + x) / 2
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.bezierCurveTo(m, sy, m, y, x, y)
    ctx.lineWidth = 6
    ctx.strokeStyle = color(note.tags[0])
    ctx.stroke()
  }
  for (const { note, place, text, caption, description } of branches) {
    const hue = color(note.tags[0])
    round(ctx, place, 30, '#ffffff', hue)
    round(ctx, { ...caption, x: caption.x - 3, w: caption.w + 6 }, 18, hue + '23')
    const label = description
      ? (description.reverse ? '← ' : '→ ') + description.info.label
      : 'Linked idea'
    fitted(ctx, label, caption, { size: 32, minimum: 24, lines: 2, ink: '#364239' })
    fitted(ctx, note.title, text, { size: 40, minimum: 30, lines: 3, ink: '#202824' })
  }
  round(ctx, center, 36, '#193e35')
  fitted(ctx, origin.title, main, { size: 50, minimum: 34, lines: 4, ink: '#fff9e8', serif: true })
}
