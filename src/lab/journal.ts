import type { Comparison } from './records'
import { parts } from './records'
import { reading, methodNames, partNames, timeLabel, timeUsed } from './model'

export function journal(run: Comparison) {
  const lines = [
    '# Lumen · Personal study comparison',
    'Self-rated, completed attempts only. Different reading difficulty, previous knowledge and time spent can affect the results.',
  ]
  run.trials.forEach((t, i) => {
    if (t.stage !== 'result') return
    const l = reading(t)
    lines.push(
      '## ' + (i + 1) + '. ' + l.title + ' · ' + methodNames[t.mode],
      'Studied ' +
        timeLabel(t.studied!) +
        ' · ' +
        timeUsed(t.studied! - t.started!) +
        ' including breaks',
      'Delayed check ' + timeLabel(t.tested!) + ' · ' + timeUsed(t.tested! - t.studied!) + ' later',
      [
        t.familiar ? 'Familiar material' : 'New material',
        t.exposed ? 'Extra exposure' : 'No extra exposure reported',
      ].join(' · '),
    )
    for (const part of parts) {
      const applied = part === 'application'
      lines.push('### ' + partNames[part] + ' · ' + t.grades[part])
      if (applied) lines.push(l.question)
      lines.push(
        '**First attempt**',
        t.text[part] ?? '',
        '**' + (applied ? 'Reference answer' : 'One valid example') + '**',
        applied ? l.answer : l.rubric[part],
      )
    }
    if (t.text.revision) lines.push('### Correction', t.text.revision)
    lines.push('### Reading', l.body)
  })
  return new Blob([lines.join('\n\n') + '\n'], { type: 'text/markdown;charset=utf-8' })
}
