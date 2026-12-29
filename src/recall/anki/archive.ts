import { inflateSync } from 'fflate'
import { Decompress } from 'fzstd'
import { check, maxDatabase, maxPackage } from './common'

const files = ['collection.anki21b', 'collection.anki21', 'collection.anki2']
const packageSizeError =
  'Split this deck into .apkg files up to 16 MiB with a collection up to 24 MiB. Export without media to reduce the file size.'

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xedb88320 & -(value & 1))
  return value
})
function crc32(data: Uint8Array) {
  let crc = -1
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ -1) >>> 0
}

// A strict ZIP32 reader for four root entries. Read the central directory
// first so no media or compatibility placeholder needs to be inflated.
function collection(data: Uint8Array) {
  check(data.length <= maxPackage, packageSizeError)
  const bytes = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const u16 = (at: number) => bytes.getUint16(at, true)
  const u32 = (at: number) => bytes.getUint32(at, true)
  let end = data.length - 22
  while (end >= 0 && data.length - end <= 65557 && u32(end) !== 0x06054b50) end--
  check(
    end >= 0 && data.length - end <= 65557 && end + 22 + u16(end + 20) === data.length,
    'Choose a complete Anki .apkg deck file.',
  )
  const count = u16(end + 10)
  const directory = u32(end + 16)
  check(
    u32(end + 4) === 0 && count === u16(end + 8) && count <= 4096 && directory + u32(end + 12) === end,
    'Choose a single ZIP32 deck with at most 4,096 entries. Export again without media.',
  )
  const entries = new Map<string, number>()
  const name = (at: number, size: number) =>
    new TextDecoder('utf-8', { ignoreBOM: true }).decode(data.subarray(at, at + size))
  let cursor = directory
  for (let index = 0; index < count; index++) {
    check(cursor + 46 <= end && u32(cursor) === 0x02014b50)
    const length = u16(cursor + 28)
    if (length <= 24) {
      const file = name(cursor + 46, length)
      if (files.includes(file) || file === 'meta') {
        check(!entries.has(file))
        entries.set(file, cursor)
      }
    }
    cursor += 46 + length + u16(cursor + 30) + u16(cursor + 32)
  }
  check(cursor === end)
  function extract(file: string, maximum: number) {
    const at = entries.get(file)!
    const flags = u16(at + 8),
      method = u16(at + 10)
    const size = u32(at + 20),
      expanded = u32(at + 24),
      local = u32(at + 42)
    check(
      !(flags & ~0x80e) && (method === 0 || method === 8),
      'Unsupported ZIP format. Export an unencrypted .apkg file.',
    )
    check(expanded > 0 && expanded <= maximum, packageSizeError)
    check(
      local + 30 <= directory &&
        u32(local) === 0x04034b50 &&
        flags === u16(local + 6) &&
        method === u16(local + 8),
    )
    const offset = local + 30 + u16(local + 26) + u16(local + 28)
    check(
      offset + size <= directory &&
        u16(local + 26) === file.length &&
        name(local + 30, file.length) === file,
    )
    const input = data.subarray(offset, offset + size)
    const output = method === 0 ? input : inflateSync(input, { out: new Uint8Array(expanded + 1) })
    check(output.length === expanded && crc32(output) === u32(at + 16))
    return output
  }
  const file = files.find((key) => entries.has(key))
  check(file, 'No supported Anki collection found in this .apkg file.')
  if (entries.has('meta')) {
    const meta = extract('meta', 64)
    check(
      meta.length === 2 && meta[0] === 8 && meta[1] === 3 - files.indexOf(file),
      'This Anki export version is unsupported or its collection is missing.',
    )
  }
  const packed = extract(file, maxDatabase)
  return file === files[0] ? zstd(packed) : packed
}

// Inspect a single standard Zstd frame before the decoder allocates a
// history window. Current Anki exports omit their uncompressed length.
function zstd(data: Uint8Array) {
  const bytes = new DataView(data.buffer, data.byteOffset, data.byteLength)
  check(data.length >= 9 && bytes.getUint32(0, true) === 0xfd2fb528)
  const flags = data[4],
    single = !!(flags & 32)
  check(!(flags & 0x1b))
  let offset = single ? 5 : 6
  const sizeBytes = [single ? 1 : 0, 2, 4, 8][flags >>> 6]
  let size = 0
  for (let i = 0; i < sizeBytes; i++) size += data[offset++] * 256 ** i
  if (sizeBytes === 2) size += 256
  const descriptor = data[5]
  const window = single ? size : 2 ** (10 + (descriptor >>> 3)) * (1 + (descriptor & 7) / 8)
  check(
    size <= maxDatabase && window > 0 && window <= 8 * 1024 * 1024,
    'This collection needs too much memory. Export a smaller deck or use a legacy .apkg export.',
  )
  // Bound the block count and refuse concatenated frames, including any
  // second frame whose allocation requirements we did not validate.
  for (let block = 0; ; block++) {
    check(block < 1024 && offset + 3 <= data.length)
    const header = data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16)
    const kind = (header >>> 1) & 3,
      length = header >>> 3
    check(kind !== 3 && length <= 131072)
    offset += 3 + (kind === 1 ? 1 : length)
    if (header & 1) break
  }
  check(offset + (flags & 4) === data.length)
  const output = new Uint8Array(size || maxDatabase)
  let written = 0
  new Decompress((block) => {
    check(written + block.length <= output.length, packageSizeError)
    output.set(block, written)
    written += block.length
  }).push(data, true)
  check(!sizeBytes || written === size)
  return output.subarray(0, written)
}

export function extractDatabase(data: Uint8Array) {
  const raw = collection(data)
  check(raw.length >= 512 && new TextDecoder().decode(raw.subarray(0, 16)) === 'SQLite format 3\0')
  const bytes = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const page = bytes.getUint16(16) === 1 ? 65536 : bytes.getUint16(16)
  check(page >= 512 && (page & (page - 1)) === 0 && page * bytes.getUint32(28) === raw.length)
  check(bytes.getUint32(56) === 1 && (bytes.getUint16(18) === 0x0101 || bytes.getUint16(18) === 0x0202))
  return raw
}
