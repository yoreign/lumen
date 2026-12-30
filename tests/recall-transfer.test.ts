import { describe, expect, it } from 'vitest'
import { createCard } from '../src/recall/scheduler'
import { exportDeck, parseDeck, previewImport, readDeck } from '../src/recall/plainText'

describe('plain-text deck transfer', () => {
  it('parses UTF-8, CRLF, empty lines and a deck fallback', async () => {
    const file = new File(
      ['\uFEFF#separator:tab\r\n\r\n¿Capital de Perú?\t Lima \r\n太陽\tSun\r\n'],
      'geography.tsv',
    )
    const deck = await readDeck(file)
    expect(deck.ignoredFields).toBe(false)
    expect(previewImport(deck, [], ' Words ').additions).toEqual([
      { deck: 'Words', front: '¿Capital de Perú?', back: 'Lima' },
      { deck: 'Words', front: '太陽', back: 'Sun' },
    ])
  })

  it('reads Anki deck, note-type, GUID and tags metadata without treating them as answers', () => {
    const text = [
      '#separator:tab',
      '#html:false',
      '#guid column:1',
      '#notetype column:2',
      '#deck column:3',
      '#tags column:6',
      'xx99\tBasic\tMath::Geometry\tSides of a triangle?\tThree\tshapes',
    ].join('\n')
    expect(parseDeck(text)).toEqual({
      cards: [{ deck: 'Math::Geometry', front: 'Sides of a triangle?', back: 'Three' }],
      ignoredFields: true,
    })
  })

  it('handles named fields, comments, header deck and per-row overrides', () => {
    const text = '#deck:General\n#columns:Back\tDeck\tFront\nA\tLocal\tQ\n# comment\nC\t\tB\n'
    expect(parseDeck(text).cards).toEqual([
      { front: 'Q', back: 'A', deck: 'Local' },
      { front: 'B', back: 'C', deck: 'General' },
    ])
    expect(parseDeck('Front\tBack\tDeck\nX\tY\tZ').cards).toEqual([{ front: 'X', back: 'Y', deck: 'Z' }])
  })

  it('round-trips literal text, leading hashes, embedded tabs, quotes and line breaks', () => {
    const sample = [
      { front: '#topic', back: 'a\tbutton', deck: 'A “quoted” deck' },
      { front: 'Say "hello".', back: 'line 1\n#deck:Other\nline 3', deck: 'Math' },
      { front: '<img src=x onerror=alert(1)>', back: '=2+2', deck: 'Literal HTML' },
      { front: 'Front', back: 'Back', deck: 'Deck' },
    ]
    const text = exportDeck(sample)
    expect(text).toContain('#html:false')
    expect(parseDeck(text)).toEqual({ cards: sample, ignoredFields: false })
  })

  it('skips exact duplicates in the file or library without overwriting reviewed cards', () => {
    const deck = parseDeck('F\tA\nF\tA\nF\tB\nF\tB\nf\tB')
    const existing = createCard({ deck: 'D', front: 'F', back: 'A', due: 42, flagged: true })
    const result = previewImport(deck, [existing], 'D')
    expect(result.duplicates).toBe(3)
    expect(result.additions).toEqual([
      { deck: 'D', front: 'F', back: 'B' },
      { deck: 'D', front: 'f', back: 'B' },
    ])
    expect(previewImport(deck, [existing], 'Other').duplicates).toBe(2)
    expect(existing).toMatchObject({ due: 42, flagged: true, back: 'A' })
  })

  it.each([
    ['#separator:comma\na,b', 'tab separator'],
    ['#html:true\nA\tB', 'HTML'],
    ['#deck column:0\na\tb', 'column number'],
    ['#deck column:1\n#guid column:1\na\tb', 'conflicts'],
    ['# ignored\n', 'No flashcards'],
    ['ok\tyes\nwrong\n', 'Line 2'],
    ['\tmissing front\n', 'Line 1'],
    ['"bad\tquote', 'Unclosed'],
    ['"field"junk\tanswer', 'Unexpected text'],
    ['a\u0000b\tc', 'UTF-8'],
  ])('rejects malformed or unsupported text before any write (%s)', (text, message) => {
    expect(() => parseDeck(text)).toThrow(message)
  })

  it('limits column counts and deck names before constructing an oversized preview', () => {
    expect(() => parseDeck('#columns:' + 'A\t'.repeat(514) + '\nQ\tA')).toThrow('Too many column names')
    expect(() => parseDeck('A\t'.repeat(512) + 'Z')).toThrow('Too many columns')
    expect(() => parseDeck('#deck:' + 'a'.repeat(513) + '\nQ\tA')).toThrow('512 characters')
  })

  it('rejects binary data, invalid encoding and oversize input', async () => {
    await expect(readDeck(new File(['binary'], 'test.apkg'))).rejects.toThrow('plain text')
    await expect(readDeck(new File([new Uint8Array([0xff])], 'bad.txt'))).rejects.toThrow('UTF-8')
    await expect(
      readDeck(new File([new Uint8Array(16 * 1024 * 1024 + 1)], 'large.txt')),
    ).rejects.toThrow('16 MiB')
    expect(() => parseDeck('A\tB\n'.repeat(50_001))).toThrow('50,000 flashcards')
  })
})
