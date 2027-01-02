import type { Library } from '../types'
import { checkedRow, fields, ordinaryVersion, type Field } from './schema'

const MiB = 1024 ** 2
export const defaults = {
  legacyBytes: 128 * MiB,
  metadataBytes: 512 * MiB,
  rowBytes: 128 * MiB,
  frameBytes: MiB,
  frameRows: 1024,
  rows: 2_000_000,
  frames: 16_384,
}
export type Limits = typeof defaults
export type BackupEstimate = {
  bytes: number
  limit: number
  rows: number
  rowLimit: number
  files: number
  pressure: number
  version: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | null
  error?: string
}

const frameHeader = 9 // field code, number of records, payload bytes
const maxStructure = 65_536
export function uint32(value: number) {
  const bytes = new DataView(new ArrayBuffer(4))
  bytes.setUint32(0, value)
  return bytes
}

// JSON.stringify escapes lone surrogates. Count the UTF-8 bytes of its output
// without creating a second full-sized copy of a long passage or board.
function byteLength(text: string) {
  let bytes = text.length
  const first = text.search(/[\u0080-\uffff]/)
  if (first < 0) return bytes
  for (let i = first; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code <= 127) continue
    bytes += code <= 2047 ? 1 : 2
    if (code >= 0xd800 && code <= 0xdbff) i++
  }
  return bytes
}

// A byte ceiling alone allows millions of tiny array elements in one draft.
// Count punctuation outside quoted text before JSON.parse or schema validation.
// The parser still checks JSON syntax. Empty groups have zero payload bytes.
function bounded(text: string, count: number) {
  if (!text || !count) return !text && !count
  let depth = 0
  let quoted = false
  let tokens = 0
  let rows = 1
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted && c === '\\') i++
    else if (c === '"') quoted = !quoted
    else if (!quoted) {
      if (c === ',' && !depth) {
        if (++rows > count) return false
        tokens = 0
        continue
      }
      if (c === '[' || c === '{') depth++
      else if (c === ']' || c === '}') depth--
      else if (c !== ':' && c !== ',') continue
      if (depth < 0 || depth > 32 || ++tokens > maxStructure) return false
    }
  }
  return rows === count && !depth && !quoted
}

function* positions(value: Library['positions']) {
  for (const key in value) if (Object.hasOwn(value, key)) yield [key, value[key]]
}

function serialize(field: Field, value: unknown, failure: Error) {
  const row = checkedRow(field, value, failure)
  if (field.kind === 'positions') {
    const [id, point] = row as [string, Library['positions'][string]]
    return JSON.stringify(id) + ':' + JSON.stringify(point)
  }
  return JSON.stringify(row)
}

function frame(code: number, count: number, bytes: number) {
  const header = new DataView(new ArrayBuffer(frameHeader))
  header.setUint8(0, code)
  header.setUint32(1, count)
  header.setUint32(5, bytes)
  return header
}

// Produce the same normalized fragments for ordinary backups, frames and estimates.
// Only the punctuation differs. Blobs can be shared by both candidate layouts.
// The capacity scan keeps no serialized payloads and never opens files.
export async function encodeMetadata(
  data: Library,
  sizes: number[],
  limits: Limits,
  failure: Error,
  measure = false,
) {
  const version = ordinaryVersion(data, sizes.length - data.books.length)
  const classic: BlobPart[] = []
  const framed: BlobPart[] = []
  let classicBytes = 0
  let framedBytes = 4
  let frames = 0
  let rows = 0
  let longest = 0
  let resumeAt = Date.now() + 16
  function punctuation(text: string) {
    classicBytes += text.length
    if (!measure) classic.push(text)
  }
  punctuation('{"version":' + version + ',"sizes":')
  for (const field of fields) {
    const { name, kind } = field
    const value = name === 'sizes' ? sizes : data[name]
    if (value === undefined && field.optional) continue
    if (name === 'books') punctuation(',"data":{')
    if (name !== 'sizes') punctuation((name === 'books' ? '' : ',') + '"' + name + '":')
    if (kind === 'list' && !Array.isArray(value)) throw failure
    if (kind === 'positions' && !object(value)) throw failure
    const items =
      kind === 'positions' ? positions(data.positions) : kind === 'list' ? (value as unknown[]) : [value]
    if (kind !== 'value') punctuation(kind === 'list' ? '[' : '{')
    let first = true
    let index = 0
    let count = 0
    let bytes = 0
    const batch: string[] = []
    function flush() {
      if (!count && !first) return
      if (!first) punctuation(',')
      first = false
      classicBytes += bytes
      framedBytes += frameHeader + bytes
      if (++frames > limits.frames || framedBytes > limits.metadataBytes)
        throw Error(
          'Library metadata exceeds the backup limit. Reduce large imports or long entries first.',
        )
      if (!measure) {
        const payload = new Blob([batch.join(',')])
        if (payload.size !== bytes) throw failure
        classic.push(payload)
        framed.push(frame(field.code, count, bytes), payload)
        batch.length = 0
      }
      bytes = count = 0
    }

    for (const item of items) {
      index++
      if (++rows > limits.rows) throw Error('Too many records for a single library backup.')
      const text = serialize(field, item, failure)
      const size = byteLength(text)
      if (size > limits.rowBytes || (text.length > maxStructure && !bounded(text, 1)))
        throw Error(
          'Record ' + index + ' in “' + name + '” is too large or complex to back up. Shorten it first.',
        )
      if (count && (count === limits.frameRows || bytes + 1 + size > limits.frameBytes)) flush()
      if (!measure) batch.push(text)
      bytes += count ? size + 1 : size
      count++
      longest = Math.max(longest, size)
      if ((rows % 256 === 0 || size >= 65536) && Date.now() >= resumeAt) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
        resumeAt = Date.now() + 16
      }
    }
    flush()
    if (kind !== 'value') punctuation(kind === 'list' ? ']' : '}')
  }
  punctuation('}}')
  // v6 and later use one framing protocol at every library size.
  const format = version >= 6 ? version : classicBytes > limits.legacyBytes ? 6 : version
  const bytes = format >= 6 ? framedBytes : classicBytes
  const estimate: BackupEstimate = {
    bytes,
    limit: limits.metadataBytes,
    rows,
    rowLimit: limits.rows,
    files: sizes.length,
    version: format,
    pressure: Math.max(
      bytes / limits.metadataBytes,
      rows / limits.rows,
      frames / limits.frames,
      longest / limits.rowBytes,
    ),
  }
  const parts = format >= 6 ? [uint32(frames), ...framed] : [uint32(classicBytes), ...classic]
  return { estimate, parts }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Both readers validate rows immediately. Replace the parsed records in
// place so restoring a large legacy header needs no second array of clones.
type Collected = Record<string, unknown>
function append(output: Collected, field: Field, value: unknown, failure: Error, count?: number) {
  const { kind, name } = field
  if (kind === 'positions') {
    if (!object(value)) throw failure
    const target = (output.positions ??= {}) as Library['positions']
    let received = 0
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue
      const [id, point] = checkedRow(field, [key, value[key]], failure) as [
        string,
        Library['positions'][string],
      ]
      if (Object.hasOwn(target, id)) throw failure
      target[id] = point
      received++
    }
    if (count !== undefined && received !== count) throw failure
  } else if (kind === 'value') {
    output[name] = checkedRow(field, value, failure)
  } else {
    if (!Array.isArray(value) || (count !== undefined && value.length !== count)) throw failure
    const prior = output[name] as unknown[] | undefined
    if (name === 'noteHistory' && (prior?.length ?? 0) + value.length > 50) throw failure
    for (let i = 0; i < value.length; i++) {
      const row = checkedRow(field, value[i], failure)
      if (prior) prior.push(row)
      else value[i] = row
    }
    if (!prior) output[name] = value
  }
}

function unpack(output: Collected, start: number, failure: Error) {
  if (fields.some((field) => !field.optional && !Object.hasOwn(output, field.name))) throw failure
  const { sizes, ...data } = output
  return { data: data as unknown as Library, sizes: sizes as number[], start }
}

export function readLegacy(input: unknown, version: number, start: number, failure: Error) {
  if (!object(input) || !object(input.data) || input.version !== version) throw failure
  const output: Collected = {}
  for (const field of fields) {
    const value = field.name === 'sizes' ? input.sizes : input.data[field.name]
    if (value !== undefined) append(output, field, value, failure)
  }
  return unpack(output, start, failure)
}

export async function readFrames(
  blob: Blob,
  count: number,
  limits: Limits,
  failure: Error,
  headerBytes: number,
) {
  const output: Record<string, unknown> = {}
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let start = headerBytes + 4
  let rows = 0
  let previous = -1
  let empty = false
  if (!count || count > limits.frames) throw failure
  for (let i = 0; i < count; i++) {
    if (start + frameHeader > blob.size) throw failure
    const header = new DataView(await blob.slice(start, start + frameHeader).arrayBuffer())
    const code = header.getUint8(0)
    const length = header.getUint32(1)
    const bytes = header.getUint32(5)
    const field = fields[code]
    start += frameHeader
    rows += length
    if (
      !field ||
      code < previous ||
      (code === previous && (!length || empty || field.kind === 'value')) ||
      (field.kind === 'value' && length !== 1) ||
      (bytes === 0) !== (length === 0) ||
      length > limits.frameRows ||
      rows > limits.rows ||
      bytes > (length === 1 ? limits.rowBytes : limits.frameBytes) ||
      start + bytes > blob.size ||
      start + bytes - headerBytes > limits.metadataBytes
    )
      throw failure
    previous = code
    empty = !length
    const { kind } = field
    const text = decoder.decode(await blob.slice(start, start + bytes).arrayBuffer())
    start += bytes
    if (!bounded(text, length)) throw failure
    const value =
      kind === 'positions'
        ? JSON.parse('{' + text + '}')
        : kind === 'value'
          ? JSON.parse(text)
          : length === 1
            ? [JSON.parse(text)]
            : JSON.parse('[' + text + ']')
    append(output, field, value, failure, length)
  }
  return unpack(output, start, failure)
}
