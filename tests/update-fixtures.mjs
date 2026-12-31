// Small complete builds for the updater tests. These never use a real release.
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { required } from '../scripts/update-bundle.mjs'

export function build(version = '2.4.0', id = 'a'.repeat(18)) {
  const files = new Map(required.map((name) => [name, Buffer.from('fixture: ' + name)]))
  const script = '/assets/app-' + id + '.js'
  files.set(
    '/index.html',
    Buffer.from(
      '<meta name="lumen-version" content="' + version + '"><script src="' + script + '"></script>',
    ),
  )
  files.set(script, Buffer.from('document.title = "Example ' + version + '"'))
  const paths = JSON.stringify([...files.keys()])
  const hashes = JSON.stringify(
    Object.fromEntries(
      [...files].map(([name, data]) => [name, createHash('sha256').update(data).digest('base64')]),
    ),
  )
  files.set(
    '/sw.js',
    Buffer.from(
      'const assets = ' +
        paths +
        '\nconst expected = ' +
        hashes +
        "\nconst cacheName = 'lumen-static-' + \"" +
        id +
        '"\n',
    ),
  )
  return files
}

export function bundle(version, id, edit) {
  const files = build(version, id)
  edit?.(files)
  const header =
    ['LUMEN-STATIC-1', ...[...files].map(([name, value]) => name + ' ' + value.length)].join('\n') +
    '\n\n'
  return gzipSync(Buffer.concat([Buffer.from(header), ...files.values()]))
}
