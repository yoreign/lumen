import { crc32 } from 'node:zlib'
import type { Library } from '../src/types'

// Construct a file independent of the product's export validator.
// Even these intentionally malformed archives must have correct checksums.
export function fixtureArchive(
  data: Library,
  files: Record<string, Blob>,
  version: 3 | 4 | 5 = data.forecast ? 5 : data.comparison ? 4 : 3,
) {
  const images = [...new Set(data.cards.flatMap((c) => (c.figure ? [c.figure.id] : [])))]
  const blobs = [...data.books.map((b) => b.id), ...images].map((id) => files[id])
  const header = Buffer.from(JSON.stringify({ version, sizes: blobs.map((b) => b.size), data }))
  const size = Buffer.alloc(4)
  size.writeUInt32BE(header.length)
  const body = new Blob(['LUMEN-' + version + '\n', size, header, ...blobs])
  return body.arrayBuffer().then((buffer) => {
    const trailer = Buffer.alloc(4)
    trailer.writeUInt32BE(crc32(new Uint8Array(buffer)))
    return new Blob([body, trailer])
  })
}
