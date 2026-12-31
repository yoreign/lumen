import { describe, expect, it } from 'vitest'
import { formulas, safeFormula } from '../src/math/syntax'
import { suggestCards, type SuggestionKind } from '../src/recall/suggestions'
import { seed } from '../src/seed'

const { notes } = seed().data
const candidate = (text: string, kind: SuggestionKind) =>
  suggestCards({ text }).find((item) => item.kind === kind)

describe('prompts from readings and notes', () => {
  it('keeps an authored cue and the learner’s complete answer first without rewriting the note', () => {
    const note = notes[6]
    const input = Object.freeze({
      text: note.body,
      cue: '  Why does a slow thermostat overshoot? ',
      title: note.title,
    })
    const choices = suggestCards(input)
    expect(choices[0]).toEqual({
      kind: 'question',
      front: input.cue.trim(),
      back: note.body,
    })
    expect(suggestCards(input)).toEqual(choices)
    expect(choices[0].back).not.toBe(note.source!.quote)
  })

  it('uses the question at the start of the retrieval note and a separate answer', () => {
    const first = suggestCards({ text: notes[0].body, title: notes[0].title })[0]
    expect(first.kind).toBe('question')
    expect(first.front).toBe('What does a closed book change?')
    expect(first.back).toContain('rebuild the argument')
    expect(first.back).not.toContain(first.front)
    expect(suggestCards({ text: 'Q: What is the unit?\nA: The watt.' })[0]).toEqual({
      kind: 'question',
      front: 'What is the unit?',
      back: 'The watt.',
    })
    expect(
      suggestCards({ text: 'A stock can stay constant.', title: 'What happens at balance?' })[0].kind,
    ).toBe('question')
  })

  it('asks for an explanation using the short note title, with the note as feedback', () => {
    const note = notes[6]
    const [first] = suggestCards({ text: note.body, title: note.title })
    expect(first.kind).toBe('explain')
    expect(first.front).toContain(note.title)
    expect(first.back).toBe(note.body)
    expect(first.front).not.toContain('[…]')
  })

  it('keeps a full factual question distinct from completion, including plurals and uncertainty', () => {
    const [full, blank] = suggestCards({ text: notes[6].source!.quote })
    expect(full).toEqual({
      kind: 'question',
      front: 'What can a delayed response lead to?',
      back: 'overcorrection',
    })
    expect(blank.kind).toBe('gap')
    expect(candidate('The bees might affect pollination.', 'question')).toEqual({
      kind: 'question',
      front: 'What might the bees affect?',
      back: 'pollination',
    })
    for (const text of [
      'The bees might not affect pollination.',
      'This could increase storage.',
      'The bees cannot improve pollination.',
      'No disturbance can cause melting.',
      'A lake may absorb no sunlight.',
      'Water may absorb energy if exposed.',
    ])
      expect(candidate(text, 'question'), text).toBeUndefined()
  })

  it('retains dotted abbreviations in facts, definitions and explicit answers', () => {
    const claim = 'The exchange rate can affect U.S. imports.'
    const definition = 'Acceleration is a vector, i.e. it has direction.'
    expect(candidate(claim + ' Imports also depend on demand.', 'question')?.back).toBe('U.S. imports')
    expect(candidate(definition + ' Speed is a scalar.', 'definition')?.back).toBe(
      'a vector, i.e. it has direction.',
    )
    expect(candidate('Who led the study? Dr. Chen. The team followed up later.', 'question')?.back).toBe(
      'Dr. Chen.',
    )
    expect(candidate('Changes may affect the U.S.', 'question')?.back).toBe('the U.S.')
    expect(
      candidate('Changes may affect the U.S. The central bank met yesterday.', 'question')?.back,
    ).toBe('the U.S.')
    expect(candidate('Changes may affect U.S. Treasury bills.', 'question')?.back).toBe(
      'U.S. Treasury bills',
    )
    for (const text of [claim, definition]) {
      const gap = candidate(text, 'gap')!
      expect(gap.front.replace('[…]', gap.back)).toBe(text)
    }
  })

  it('prefers authored wording if the same prompt would be offered twice', () => {
    const cue = 'What does “Albedo” mean?'
    const text = '# Light\n\nAlbedo is the fraction of sunlight a surface reflects.'
    const result = suggestCards({ text, cue })
    expect(result[0]).toEqual({ kind: 'question', front: cue, back: text })
    expect(result.some((item) => item.kind === 'reverse')).toBe(true)
    expect(new Set(result.map((item) => item.front)).size).toBe(result.length)
  })

  it('offers both directions of the field guide’s definition independently of the rest of the paragraph', () => {
    // scripts/field-guide.py, page 2
    const meaning = 'the fraction of sunlight a surface reflects.'
    const text =
      'Albedo is ' +
      meaning +
      ' Under a high sun, open water usually reflects less light than snow-covered ice and absorbs more energy.'
    const [direct, reverse] = suggestCards({ text })
    expect(direct.kind).toBe('definition')
    expect(direct.front).toContain('Albedo')
    expect(direct.back).toBe(meaning)
    expect(reverse.kind).toBe('reverse')
    expect(reverse.front).toContain(meaning)
    expect(reverse.front.toLowerCase()).not.toContain('albedo')
    expect(reverse.back).toBe('Albedo')
  })

  it.each([
    [
      '**Albedo** is defined as reflected power divided by incident power.',
      'Albedo',
      'reflected power divided by incident power.',
    ],
    ['CPU stands for central processing unit.', 'CPU', 'central processing unit.'],
    ['la maison — the house', 'la maison', 'the house'],
    ['cafe\u0301: coffee', 'cafe\u0301', 'coffee'],
    ['光合作用：植物利用光能合成有机物的过程。', '光合作用', '植物利用光能合成有机物的过程。'],
  ])('keeps the selected term and meaning intact in %s', (text, term, back) => {
    expect(candidate(text, 'definition')?.back).toBe(back)
    expect(candidate(text, 'reverse')?.back).toBe(term)
  })

  it('skips a reverse question when the term is already in the definition', () => {
    const text = 'The electric field is the force per unit charge in an ELECTRIC field.'
    expect(candidate(text, 'definition')).toBeDefined()
    expect(candidate(text, 'reverse')).toBeUndefined()
  })

  it.each([
    ['la maison — the house\nle livre — the book', 'la maison', 'the house'],
    ['# Glossary\n• **nieve**: snow\r\n• hielo: ice', 'nieve', 'snow'],
    ['mañana\ttomorrow\nayer\tyesterday', 'mañana', 'tomorrow'],
    ['eau — 水\nfeu — 火', 'eau', '水'],
    ['ثلج: snow\nمطر: rain', 'ثلج', 'snow'],
    [
      '光合作用：植物利用光能合成有机物的过程\n呼吸：吸入气体和呼出气体',
      '光合作用',
      '植物利用光能合成有机物的过程',
    ],
  ])('keeps a single pair together in %s', (text, term, meaning) => {
    const [one, two] = suggestCards({ text })
    expect(one).toMatchObject({ kind: 'definition', back: meaning })
    expect(one.front).toContain(term)
    expect(two).toMatchObject({ kind: 'reverse', back: term })
    expect(two.front).toContain(meaning)
    expect(one.hint).toContain('first pair')
    expect(suggestCards({ text, cue: 'My original prompt' })[0].back).toBe(text)
  })

  it('still joins soft wraps inside one definition', () => {
    const text = 'Albedo is the fraction of sunlight\na surface reflects.'
    expect(candidate(text, 'definition')?.back).toBe('the fraction of sunlight a surface reflects.')
  })

  it.each([
    ['CPU (central processing unit)', 'CPU', 'central processing unit'],
    ['World Health Organization (WHO).', 'WHO', 'World Health Organization'],
    [
      'NASA: National Aeronautics and Space Administration',
      'NASA',
      'National Aeronautics and Space Administration',
    ],
    ['IT stands for information technology.', 'IT', 'information technology.'],
    ['U.S. stands for United States.', 'U.S.', 'United States.'],
  ])('uses an explicitly supplied expansion in %s', (text, code, meaning) => {
    expect(candidate(text, 'definition')).toMatchObject({
      front: 'What does ' + code + ' stand for?',
      back: meaning,
    })
    expect(candidate(text, 'reverse')?.back).toBe(code)
  })

  it('does not guess the meaning of an arbitrary parenthesis or a descriptive gloss', () => {
    expect(candidate('CPU (an electronic component)', 'definition')).toBeUndefined()
    expect(candidate('World Health Organization (ABC)', 'definition')).toBeUndefined()
    expect(candidate('CPU: an electronic component', 'definition')?.front).not.toContain('stand for')
  })

  it.each([
    'This is a useful example.',
    'Note: the sample was small.',
    'Water is cold.',
    'A cue is not an answer.',
    'It is the oldest building.',
  ])('avoids treating a general claim as a definition: %s', (text) => {
    expect(candidate(text, 'definition')).toBeUndefined()
  })
})

describe('a single recoverable gap', () => {
  it('can reconstitute every starter quotation and prefers the object of a short claim', () => {
    const answers = notes.map((n) => {
      const original = n.source!.quote
      const gap = candidate(original, 'gap')!
      expect(gap.front.replace('[…]', () => gap.back)).toBe(original)
      return gap.back
    })
    expect(answers[0]).toBe('later recall')
    expect(answers[1]).toBe('delayed recall')
    expect(answers[7]).toBe('constant')
  })

  it('does not turn a named value into a definition or hide the label instead of the value', () => {
    const text = 'The capital of France is Paris.'
    expect(candidate(text, 'definition')).toBeUndefined()
    expect(candidate(text, 'gap')).toMatchObject({
      front: 'The capital of France is […].',
      back: 'Paris',
    })
  })

  it('keeps the causal qualifier while hiding the result and keeps a unit beside a quantity', () => {
    expect(candidate(notes[6].source!.quote, 'gap')).toMatchObject({
      front: 'A delayed response can lead to […].',
      back: 'overcorrection',
    })
    expect(candidate(notes[5].source!.quote, 'gap')).toMatchObject({
      front: 'In a […], the result of an action influences what happens next.',
      back: 'feedback loop',
    })
    // scripts/field-guide.py, page 3
    const text =
      'Each square metre that changes from snowy ice to open water absorbs an extra 120 watts under this sun.'
    expect(candidate(text, 'gap')).toMatchObject({ front: text.replace('120', '[…]'), back: '120' })
  })

  it.each([
    '1.2e-5',
    '2.50E+6',
    '−4.5e−7',
    '3 × 10^8',
    '1.0 × 10⁻³',
    '10^-5',
    '−.25',
    '1,234.50',
    '1 234 567,90',
    '−0,05',
    '+1/3',
    '١٫٢e−٥',
  ])('masks the entire measurement %s and leaves its units intact', (value) => {
    const text = 'At equilibrium the concentration is ' + value + ' mol/L.'
    expect(candidate(text, 'gap')).toMatchObject({
      front: 'At equilibrium the concentration is […] mol/L.',
      back: value,
    })
  })

  it('does not cut out digits from inside a larger token', () => {
    for (const token of ['1.2e-5kg', 'B12', '12–19', 'p53', '10^-4M', '2.3e']) {
      const text = 'The reading reached ' + token + ' before the test.'
      const gap = candidate(text, 'gap')
      if (gap) expect(gap.front).toContain(token)
    }
  })

  it('prefers an explicitly marked phrase and preserves its original accents', () => {
    const text = 'The traveler orders [[cafe\u0301 au lait]] every morning.'
    expect(candidate(text, 'gap')).toEqual({
      kind: 'gap',
      front: 'The traveler orders […] every morning.',
      back: 'cafe\u0301 au lait',
    })
  })

  it('never shows the same hidden wording twice, including Unicode and case variants', () => {
    for (const text of [
      'A **cafe\u0301** differs from a CAFÉ in spelling only.',
      'Feedback influences what future FEEDBACK can show.',
      '**Every single word is selected here.**',
      ...notes.map((n) => n.source!.quote),
    ]) {
      const item = candidate(text, 'gap')
      if (!item) continue
      expect(item.front.match(/\[…\]/g)).toHaveLength(1)
      expect(item.front.normalize('NFKC').toLowerCase()).not.toContain(
        item.back.normalize('NFKC').toLowerCase(),
      )
    }
  })
})

describe('equations', () => {
  it.each([
    ['Mass–energy equivalence', 'E = mc²'],
    ['Voltage', 'V = I × R'],
    ['Density', String.raw`\(\rho = \frac{m}{V}\)`],
  ])('retains an explicit topic before a formula for %s', (title, formula) => {
    const item = candidate(title + ': ' + formula, 'equation')
    expect(item?.front).toContain(title)
    expect(item?.back).toBe(formula)
  })

  it('declines unanswered equations and can still extract a later complete equation', () => {
    for (const text of [
      String.raw`\(E = ?\)`,
      String.raw`\[E = \boxed{?}\]`,
      String.raw`$$E = \ldots$$`,
      String.raw`\(E = \underline{ }\)`,
      String.raw`\(E = ？\)`,
      'E = ...',
    ]) {
      expect(candidate(text, 'equation'), text).toBeUndefined()
    }
    const full = String.raw`\(E = mc^2\)`
    expect(candidate(String.raw`\(E = ?\) then ` + full, 'equation')?.back).toBe(full)
    expect(candidate(String.raw`\(s = 1 + 2 + \cdots + n\)`, 'equation')).toBeDefined()
  })

  it.each([
    [String.raw`\(E = mc^2\)`, String.raw`\(E = ?\)`],
    [String.raw`\[\frac{d}{dx}x^2 = 2x\]`, String.raw`\[\frac{d}{dx}x^2 = ?\]`],
    [String.raw`$$\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$$`, String.raw`$$\sum_{i=1}^{n} i = ?$$`],
  ])('retains the complete delimited source and asks only for the right side of %s', (text, left) => {
    const [item] = suggestCards({ text: 'In this model, ' + text + '.' })
    expect(item.kind).toBe('equation')
    expect(item.front).toContain('right-hand side')
    expect(formulas(item.front).map((f) => f.source)).toEqual([left])
    expect(safeFormula(left.slice(2, -2))).toBe(true)
    expect(item.back).toBe(text)
  })

  it.each(['E = mc²', 'A = πr²', 'F = m × a', '180 - 60 = 120 W/m²'])(
    'keeps literal equation text intact: %s',
    (text) => {
      const [item] = suggestCards({ text })
      expect(item.kind).toBe('equation')
      expect(item.front).toContain(text.split('=')[0].trim() + ' = ?')
      expect(item.back).toBe(text)
    },
  )

  it('avoids splitting code, markup, invalid groups and ambiguous equalities', () => {
    for (const text of [
      'a = b = c',
      'x == 1',
      'x >= 1',
      'name = Marco',
      'https://example.test/?q=x',
      '\x60x = 3\x60',
      '$x=y$',
      String.raw`\(x_{i=2}\)`,
      String.raw`\(x = \frac{1}{2\)`,
      String.raw`\(\href{https://example.test}{x}=y\)`,
      String.raw`\[x=y\]`.slice(0, -1),
      '\x60\x60\x60tex\n' + String.raw`\(x=4\)` + '\n\x60\x60\x60',
    ]) {
      expect(candidate(text, 'equation'), text).toBeUndefined()
      expect(candidate(text, 'gap'), text).toBeUndefined()
    }
  })
})

describe('conservative fallbacks', () => {
  it('leaves missing information for the learner rather than supplying an answer', () => {
    expect(suggestCards({ text: '  ' })).toEqual([])
    for (const text of ['aprender', 'force majeure', 'How does a glacier move?']) {
      const [item] = suggestCards({ text })
      expect(item).toMatchObject({ kind: 'fallback', back: '' })
      expect(item.front).toContain(text)
      expect(item.hint).toBeTruthy()
    }
    const input = 'The […] controls the rate.'
    expect(suggestCards({ text: input })).toEqual([
      expect.objectContaining({ kind: 'fallback', front: '', back: input }),
    ])
  })

  it('never treats a bare term as a complete explanation of a general note title', () => {
    const [item] = suggestCards({ title: 'Science', text: 'Albedo' })
    expect(item).toMatchObject({ kind: 'fallback', front: 'What does “Albedo” mean?', back: '' })
    expect(suggestCards({ title: 'Science', text: 'Albedo', cue: 'Which property?' })[0]).toMatchObject({
      kind: 'question',
      front: 'Which property?',
      back: 'Albedo',
    })
  })

  it('limits analysis to a complete early example and never returns a truncated fragment', () => {
    const sentence = notes[6].source!.quote
    const text = sentence + ' ' + 'a'.repeat(1_000_000)
    expect(candidate(text, 'gap')?.back).toBe('overcorrection')
    expect(suggestCards({ text: 'a'.repeat(1_000_000) })).toEqual([])
  })
})

it('uses a content word for a gap after an introductory phrase', () => {
  const text = 'As previously mentioned, an electric circuit needs a continuous path for current.'
  expect(candidate(text, 'gap')?.back).toBe('continuous')
})
