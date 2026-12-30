// Optional source reproducibility tool. The app and the normal build use the
// checked-in result and never contact a model registry. See docs/models.md.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const source = process.argv[2]
assert(source, 'Pass the local directory containing the pinned Potion source files.')
function checked(name, digest) {
  const file = readFileSync(join(source, name))
  assert.equal(createHash('sha256').update(file).digest('hex'), digest, 'Unexpected source ' + name)
  return file
}
const raw = checked(
  'model.safetensors',
  '8a7140edd17ffab30ddcff1135eda127df57abfae856203dbd7b3d061295c31a',
)
const { model } = JSON.parse(
  checked('tokenizer.json', 'e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50'),
)
const tokens = Buffer.from(
  Object.keys(model.vocab)
    .sort((a, b) => model.vocab[a] - model.vocab[b])
    .join('\n') + '\n',
)
const end = 8 + Number(raw.readBigUInt64LE())
const { embeddings } = JSON.parse(raw.toString('utf8', 8, end))
assert.equal(embeddings.dtype, 'F32')
const [count, width] = embeddings.shape
assert.deepEqual([count, width], [29528, 128])
assert.deepEqual(embeddings.data_offsets, [0, count * width * 4])
assert.equal(raw.length, end + count * width * 4)
assert.equal(tokens.toString().trimEnd().split('\n').length, count)

// Signed eight-bit weights, each token with its own positive float scale.
// Preserve relative token weights when pooling across a passage.
const scales = Buffer.alloc(count * 4)
const weights = Buffer.alloc(count * width)
let error = 0,
  power = 0
for (let r = 0; r < count; r++) {
  const row = Array.from({ length: width }, (_, j) => raw.readFloatLE(end + 4 * (r * width + j)))
  const unit = Math.fround(Math.max(...row.map(Math.abs)) / 127)
  assert(Number.isFinite(unit) && unit > 0)
  scales.writeFloatLE(unit, r * 4)
  row.forEach((v, i) => {
    const q = Math.round(v / unit)
    weights.writeInt8(q, r * width + i)
    error += (v - q * unit) ** 2
    power += v * v
  })
}
assert(Math.sqrt(error / power) < 0.01)
const header = Buffer.alloc(16)
header.write('LMV1')
header.writeUInt32LE(count, 4)
header.writeUInt32LE(width, 8)
header.writeUInt32LE(tokens.length, 12)
const binary = Buffer.concat([header, scales, weights, tokens])
writeFileSync(process.argv[3] ?? 'public/potion-en-v1.bin', binary)
console.log('Packed bytes', binary.byteLength, 'relative RMS error', Math.sqrt(error / power))
console.log(createHash('sha256').update(binary).digest('hex'))
