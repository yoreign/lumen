import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'

// Decode small release-test downloads independently of Lumen's restore code.
const fields = [
  'sizes',
  'books',
  'notes',
  'cards',
  'logs',
  'highlights',
  'positions',
  'comparison',
  'forecast',
  'dailyNew',
  'noteHistory',
  'boards',
  'flow',
  'deletedEntries',
]
const utf8 = new TextDecoder('utf-8', { fatal: true })

function framed(count, take) {
  const values = {}
  let prior = -1
  for (let i = 0; i < count; i++) {
    const header = take(9)
    const code = header[0]
    const rows = header.readUInt32BE(1)
    const text = utf8.decode(take(header.readUInt32BE(5)))
    const key = fields[code]
    assert(key && code >= prior, 'Unexpected metadata frame')
    assert.equal(!rows, !text)
    if (key === 'positions') {
      const positions = JSON.parse('{' + text + '}')
      const previous = values.positions ?? {}
      values.positions = { ...previous, ...positions }
      assert.equal(Object.keys(values.positions).length, Object.keys(previous).length + rows)
    } else if (['comparison', 'forecast', 'dailyNew', 'flow'].includes(key)) {
      assert.equal(rows, 1)
      assert.notEqual(code, prior)
      values[key] = JSON.parse(text)
    } else {
      const records = JSON.parse('[' + text + ']')
      assert.equal(records.length, rows)
      ;(values[key] ??= []).push(...records)
    }
    prior = code
  }
  for (const key of fields.slice(0, 7)) assert(Object.hasOwn(values, key), 'Missing ' + key)
  const { sizes, ...data } = values
  return { sizes, data }
}

export function inspectBackup(buffer) {
  const prefix = buffer.indexOf(10) + 1
  assert.match(buffer.subarray(0, prefix).toString(), /^LUMEN-([2-9]|10)\n$/)
  const version = Number(buffer.toString('ascii', 6, prefix - 1))
  const end = buffer.length - 4
  assert.equal(crc32(buffer.subarray(0, end)), buffer.readUInt32BE(end))
  let offset = prefix + 4
  function take(size) {
    assert(Number.isSafeInteger(size) && size >= 0 && offset + size <= end)
    const start = offset
    offset += size
    return buffer.subarray(start, offset)
  }
  const count = buffer.readUInt32BE(prefix)
  const metadata = version >= 6 ? framed(count, take) : JSON.parse(utf8.decode(take(count)))
  if (version < 6) assert.equal(metadata.version, version)
  const { data, sizes } = metadata
  const images = new Set(data.cards.flatMap((card) => (card.figure ? [card.figure.id] : [])))
  assert.equal(sizes.length, data.books.length + images.size)
  const attachments = buffer.subarray(offset, end)
  const files = sizes.map((size) => {
    assert(size > 0)
    return take(size)
  })
  assert.equal(offset, end)
  return { version, data, sizes, attachments, books: files.slice(0, data.books.length) }
}
