// Compact, read-only Model2Vec inference. The only input table is the
// pinned, quantized, English Potion model shipped with Lumen.
const count = 29528
const width = 128
const maxPieces = 512

export type Vector = Float32Array
export function cosine(a: Vector, b: Vector) {
  let dot = 0
  for (let i = 0; i < width; i++) dot += a[i] * b[i]
  return dot
}
function unit(values: Vector) {
  const magnitude = Math.sqrt(cosine(values, values))
  if (magnitude > 0) for (let j = 0; j < width; j++) values[j] /= magnitude
  return values
}

// Lowercase, strip combining accents, split punctuation and Han characters,
// then use the longest continuation in the source WordPiece vocabulary.
// Unknown words contribute nothing, including any partially matched prefix.
function split(text: string) {
  return text
    .replace(/[\t\n\r]/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\uFFFD]/gu, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[\p{Script=Han}\p{P}\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/gu, ' $& ')
    .trim()
    .split(/\s+/u)
}

export function readModel(bytes: ArrayBuffer) {
  if (bytes.byteLength !== 4117402) throw Error('Incorrect similarity model size')
  const view = new DataView(bytes)
  if (
    view.getUint32(0) !== 0x4c4d5631 ||
    view.getUint32(4, true) !== count ||
    view.getUint32(8, true) !== width ||
    view.getUint32(12, true) !== 219690
  )
    throw Error('Unknown similarity model')
  const scales = new Float32Array(count)
  for (let i = 0; i < count; i++) scales[i] = view.getFloat32(16 + i * 4, true)
  const table = new Int8Array(bytes, 16 + count * 4, count * width)
  const names = new TextDecoder('utf-8', { fatal: true })
    .decode(new Uint8Array(bytes, 16 + count * (width + 4)))
    .trimEnd()
    .split('\n')
  const ids = new Map(names.map((word, i) => [word, i]))
  if (ids.size !== count || !scales.every((n) => n > 0 && Number.isFinite(n)))
    throw Error('Incomplete similarity model')
  const pieces = new Map<string, number[]>()
  function tokenize(word: string) {
    const exact = ids.get(word)
    if (exact !== undefined) return [exact]
    if (!word || word.length > 100) return []
    const cached = pieces.get(word)
    if (cached) return cached
    const row: number[] = []
    let start = 0
    while (start < word.length) {
      let end = Math.min(start + 18, word.length)
      let hit
      while (end > start) {
        hit = ids.get((start ? '##' : '') + word.slice(start, end))
        if (hit !== undefined) break
        end--
      }
      if (hit === undefined) return []
      row.push(hit)
      start = end
    }
    if (pieces.size < 12000) pieces.set(word, row)
    return row
  }
  function embed(text: string) {
    const out = new Float32Array(width)
    let added = 0
    for (const word of split(text)) {
      for (const id of tokenize(word)) {
        const at = id * width,
          scale = scales[id]
        for (let j = 0; j < width; j++) out[j] += scale * table[at + j]
        added++
        if (added === maxPieces) break
      }
      if (added >= maxPieces) break
    }
    // Length-normalizing the sum is equivalent to normalizing the mean.
    return unit(out)
  }
  return { embed }
}
export type Model = ReturnType<typeof readModel>
