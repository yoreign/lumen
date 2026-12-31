import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync, gzipSync } from 'node:zlib'
import { newer, validVersion, packUpdate, unpack } from '../scripts/update-bundle.mjs'
import { build, bundle } from './update-fixtures.mjs'

test('only strict numeric stable versions can upgrade', () => {
  assert.equal(newer('3.10.0', '3.9.123'), true)
  assert.equal(newer('4.0.0', '3.10.0'), true)
  assert.equal(newer('3.10.0', '3.10.0'), false)
  assert.equal(newer('2.999.0', '3.0.0'), false)
  for (const value of [
    null,
    2,
    '',
    'v1.2.3',
    '2.2',
    '3.1.0-preview',
    '1.2.3+build',
    '01.2.3',
    '1.0.0.0',
    '4.0.0/extra',
    '9007199254740993.1.0',
  ]) {
    assert.equal(validVersion(value), false)
    assert.equal(newer(value, '0.0.1'), false)
  }
})
test('packaging round-trips every file in the static build and pins its version', () => {
  const original = build()
  const packed = packUpdate(original, '2.4.0')
  assert.deepEqual(unpack(packed), { version: '2.4.0', build: 'a'.repeat(18), files: original })
  assert.throws(() => packUpdate(original, '2.5.0'))
})
test('errors in the directory, file set, worker manifest or contents fail verification', () => {
  for (const edit of [
    (f) => f.delete('/sw.js'),
    (f) => f.delete('/ocr/eng.bin'),
    (f) => f.delete('/assets/app-' + 'a'.repeat(18) + '.js'),
    (f) => f.set('/appearance.js', Buffer.from('wrong')),
    (f) => f.set('/index.html', Buffer.from('<title>wrong</title>')),
    (f) => f.set('/outside', Buffer.from('unexpected')),
    (f) => f.set('/sw.js', Buffer.from(f.get('/sw.js').toString().replace('const assets', 'broken'))),
  ])
    assert.throws(() => unpack(bundle(undefined, undefined, edit)))
  const raw = gunzipSync(bundle())
  for (const value of [
    raw.subarray(0, -1),
    Buffer.concat([raw, Buffer.from('extra')]),
    Buffer.from(raw.toString().replace('LUMEN-STATIC-1', 'LUMEN-STATIC-2')),
    ...[
      '../invalid',
      '/../outside',
      '//server',
      '/api/updates',
      '/appearance.js',
      '/a\\b',
      '/%2f',
      '/.hidden',
    ].map((path) => Buffer.from(raw.toString().replace('/index.html', path))),
  ])
    assert.throws(() => unpack(gzipSync(value)))
  assert.throws(() => unpack(Buffer.from('not a gzip stream')))
})
