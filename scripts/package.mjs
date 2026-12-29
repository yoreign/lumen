import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import { strict as assert } from 'node:assert'

// Only tracked source and static build files are exported. The workspace cache,
// browser profiles, traces and local dependencies stay outside both archives.
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const built = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative('.', join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
const documents = tracked.filter((n) =>
  /^(README\.md|PLAN\.md|CHECKLIST\.md|THIRD-PARTY\.txt|docs\/|output\/pdf\/lake-feedback\.pdf$)/.test(
    n,
  ),
)
mkdirSync('release', { recursive: true })
function pack(name, paths) {
  const root = name + '/'
  const files = Object.fromEntries(
    paths.map((path) => [root + path, new Uint8Array(readFileSync(path))]),
  )
  const bytes = zipSync(files, { level: 6 })
  const outfile = 'release/' + name + '.zip'
  writeFileSync(outfile, bytes)
  const verify = unzipSync(readFileSync(outfile))
  assert.equal(Object.keys(verify).length, paths.length)
  for (const [name, data] of Object.entries(files)) assert.deepEqual(verify[name], data)
  console.log(
    outfile,
    paths.length + ' files, ' + (bytes.length / 1048576).toFixed(1) + ' MiB, verified',
  )
}
assert(
  built.includes('dist/index.html') &&
    built.includes('dist/sw.js') &&
    built.includes('dist/icon-512.png'),
)
assert(tracked.includes('package-lock.json') && tracked.includes('src/main.tsx'))
pack('Lumen-local', ['serve.mjs', ...documents, ...built])
pack('Lumen-source', tracked)
