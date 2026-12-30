import type { Database, Sqlite3Static, SqlValue } from '@sqlite.org/sqlite-wasm'
import { check, maxCards, type PackageDeck } from './common'
import { convert, recognize, type Layout, type Model } from './convert'

const decoder = new TextDecoder('utf-8', { fatal: true })
const encoder = new TextEncoder()
const oversized = 'This collection is too large. Export a smaller deck or use plain text.'

function* rows(db: Database, sql: string, limit: number) {
  const statement = db.prepare(sql)
  try {
    while (statement.step()) {
      check(--limit >= 0, oversized)
      yield statement.get({})
    }
  } finally {
    statement.finalize()
  }
}

function id(value: unknown) {
  // genanki writes model IDs as decimal strings in the legacy JSON.
  if (typeof value === 'string' && /^\d{1,16}$/.test(value)) value = Number(value)
  check(typeof value === 'number' && Number.isSafeInteger(value))
  return value
}

function objects<T>(value: SqlValue) {
  check(typeof value === 'string')
  const items = JSON.parse(value)
  check(items && typeof items === 'object' && !Array.isArray(items))
  const list = Object.values(items) as T[]
  check(list.length <= 2048, oversized)
  return list
}

interface LegacyModel {
  id: number
  type: number
  flds: { ord: number; name: string }[]
  tmpls: { ord: number; qfmt: string; afmt: string }[]
}

function legacy(col: Record<string, SqlValue>) {
  const decks = new Map<number, string>(),
    models = new Map<number, Model | undefined>()
  for (const deck of objects<{ id: number; name: string }>(col.decks)) {
    check(typeof deck.name === 'string')
    decks.set(id(deck.id), deck.name.trim())
  }
  for (const model of objects<LegacyModel>(col.models)) {
    if (
      !Array.isArray(model.flds) ||
      !Array.isArray(model.tmpls) ||
      model.flds.length > 3 ||
      model.tmpls.length > 2 ||
      !model.flds.every((f, i) => f.ord === i && typeof f.name === 'string') ||
      !model.tmpls.every(
        (t, i) => t.ord === i && typeof t.qfmt === 'string' && typeof t.afmt === 'string',
      )
    )
      continue
    const kind = recognize(
      model.flds.map((f) => f.name),
      model.tmpls.map((t) => ({ front: t.qfmt, back: t.afmt })),
    )
    if (model.type === (kind === 'cloze' ? 1 : 0)) models.set(id(model.id), kind)
  }
  return { decks, models }
}

// The first two fields of a stock modern CardTemplate.Config protobuf are
// the question and answer strings. Treat any other layout as unsupported.
function layout(blob: SqlValue) {
  if (!(blob instanceof Uint8Array)) return
  let offset = 0
  const text = (tag: number) => {
    if (blob[offset++] !== tag) return
    const first = blob[offset++]
    const second = first & 128 ? blob[offset++] : 0
    if (second & 128) return
    const size = (first & 127) + 128 * second
    if (!size || offset + size > blob.length) return
    const start = offset
    offset += size
    return decoder.decode(blob.subarray(start, offset))
  }
  const front = text(10),
    back = text(18)
  if (front && back) return { front, back }
}

function modern(db: Database) {
  const decks = new Map<number, string>(),
    models = new Map<number, Model | undefined>()
  const descriptions = new Map<number, { names: string[]; layouts: Layout[]; invalid?: boolean }>()
  for (const row of rows(db, 'SELECT id, name FROM decks NOT INDEXED', 2048)) {
    check(typeof row.name === 'string')
    decks.set(id(row.id), row.name.replaceAll('\u001f', '::').trim())
  }
  for (const row of rows(db, 'SELECT ntid, ord, name FROM fields NOT INDEXED', 4096)) {
    const key = id(row.ntid),
      index = id(row.ord)
    if (!descriptions.has(key)) descriptions.set(key, { names: [], layouts: [] })
    const desc = descriptions.get(key)!
    if (index < 0 || index > 2 || typeof row.name !== 'string') desc.invalid = true
    else desc.names[index] = row.name
  }
  for (const row of rows(db, 'SELECT ntid, ord, config FROM templates NOT INDEXED', 2048)) {
    const desc = descriptions.get(id(row.ntid))
    if (!desc || desc.invalid) continue
    const index = id(row.ord),
      template = layout(row.config)
    if (index < 0 || index > 1 || !template) desc.invalid = true
    else desc.layouts[index] = template
  }
  for (const [key, desc] of descriptions) {
    if (!desc.invalid) models.set(key, recognize(desc.names, desc.layouts))
  }
  return { decks, models }
}

function readCards(db: Database): PackageDeck {
  // No package-defined SQL, views, virtual tables or computed fields.
  const tables = new Set<string>()
  for (const row of rows(db, "SELECT name,sql FROM sqlite_schema WHERE type='table'", 128)) {
    if (
      typeof row.name === 'string' &&
      typeof row.sql === 'string' &&
      /^CREATE TABLE /i.test(row.sql) &&
      !/\bGENERATED\b|\bAS\s*\(/i.test(row.sql)
    )
      tables.add(row.name)
  }
  check(['col', 'notes', 'cards'].every((name) => tables.has(name)))
  const col = db.selectObject('SELECT ver, models, decks FROM col LIMIT 1')
  check(
    col &&
      (col.ver === 11 ||
        (col.ver === 18 && ['decks', 'fields', 'templates'].every((name) => tables.has(name)))),
    'Unsupported Anki collection format. Try a legacy .apkg export or plain text.',
  )
  const { decks, models } = col.ver === 11 ? legacy(col) : modern(db)
  const result: PackageDeck = { cards: [], ignoredFields: false, summary: { total: 0, skipped: {} } }
  let bytes = 0
  const statement = `SELECT c.did,c.ord,n.mid,CAST(n.flds AS BLOB) AS content
    FROM cards AS c NOT INDEXED LEFT JOIN notes AS n NOT INDEXED ON n.id=c.nid`
  for (const row of rows(db, statement, maxCards)) {
    const { summary, cards } = result
    summary.total++
    const fields = row.content instanceof Uint8Array ? decoder.decode(row.content) : ''
    const converted = convert(
      row.mid == null ? undefined : models.get(id(row.mid)),
      id(row.ord),
      fields,
      decks.get(id(row.did)),
    )
    if (typeof converted === 'string') {
      summary.skipped[converted] = (summary.skipped[converted] ?? 0) + 1
      continue
    }
    bytes += encoder.encode(converted.front + converted.back + converted.deck).length
    check(bytes <= 8 * 1024 * 1024, oversized)
    cards.push(converted)
  }
  check(result.summary.total, 'This Anki collection contains no flashcards.')
  return result
}

export function readDatabase(sqlite: Sqlite3Static, data: Uint8Array) {
  const { capi: c, wasm } = sqlite
  const db = new sqlite.oo1.DB(':memory:')
  let pointer: number | undefined
  try {
    check(!c.sqlite3_db_config(db, c.SQLITE_DBCONFIG_DEFENSIVE, 1, 0))
    check(!c.sqlite3_db_config(db, c.SQLITE_DBCONFIG_TRUSTED_SCHEMA, 0, 0))
    check(!c.sqlite3_db_config(db, c.SQLITE_DBCONFIG_ENABLE_TRIGGER, 0, 0))
    check(!c.sqlite3_db_config(db, c.SQLITE_DBCONFIG_ENABLE_VIEW, 0, 0))
    c.sqlite3_limit(db, c.SQLITE_LIMIT_LENGTH, 2 * 1024 * 1024)
    c.sqlite3_limit(db, c.SQLITE_LIMIT_SQL_LENGTH, 32768)
    c.sqlite3_limit(db, c.SQLITE_LIMIT_ATTACHED, 0)
    c.sqlite3_limit(db, c.SQLITE_LIMIT_COLUMN, 64)
    c.sqlite3_limit(db, c.SQLITE_LIMIT_EXPR_DEPTH, 32)
    let ticks = 0
    c.sqlite3_progress_handler(db, 5000, () => Number(++ticks > 4000), 0)
    db.exec('PRAGMA hard_heap_limit=50331648; PRAGMA temp_store=MEMORY')
    // Anki declares a custom text collation even for fields indexed by ID.
    // Only numeric joins and full scans are allowed. Fail closed if SQLite
    // ever requires a comparison using that collation.
    let compared = false
    check(
      !c.sqlite3_create_collation_v2(
        db,
        'unicase',
        c.SQLITE_UTF8,
        0,
        () => {
          compared = true
          return 0
        },
        0,
      ),
    )
    pointer = wasm.allocFromTypedArray(data)
    // Anki writes a complete checkpointed export with WAL flags. SQLite
    // deserialize requires rollback mode. Adjust only the private WASM copy.
    wasm.heap8u().fill(1, pointer + 18, pointer + 20)
    check(
      !c.sqlite3_deserialize(
        db,
        'main',
        pointer,
        data.length,
        data.length,
        c.SQLITE_DESERIALIZE_READONLY,
      ),
    )
    db.exec(
      'PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA cell_size_check=ON; PRAGMA cache_size=-1024',
    )
    check(db.selectValue('PRAGMA query_only') === 1 && db.selectValue('PRAGMA trusted_schema') === 0)
    // Keep the importer limited to reads, even if a statement changes
    // later. The fixed queries below require no functions or attachments.
    const allowed = new Set([
      'sqlite_master',
      'sqlite_schema',
      'col',
      'notes',
      'cards',
      'fields',
      'templates',
      'decks',
    ])
    check(
      !c.sqlite3_set_authorizer(
        db,
        (_arg, action, table) =>
          action === c.SQLITE_SELECT || (action === c.SQLITE_READ && table && allowed.has(table))
            ? c.SQLITE_OK
            : c.SQLITE_DENY,
        0,
      ),
    )
    const deck = readCards(db)
    check(!compared)
    return deck
  } finally {
    db.close()
    if (pointer) wasm.dealloc(pointer)
  }
}
