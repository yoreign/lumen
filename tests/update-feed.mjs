// Preloaded ONLY by the disposable server in update-journey.mjs. The actual
// launcher does not have a configuration option for alternative update URLs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const { name, version, digest } = JSON.parse(readFileSync('test-release.json', 'utf8'))
const url = 'https://github.com/yoreign/lumen/releases/download/v' + version + '/' + name
const bytes = readFileSync(name)

globalThis.fetch = async (target, options) => {
  assert.equal(options?.credentials, 'omit')
  assert.equal(options?.redirect, 'manual')
  assert.equal(options?.body, undefined)
  if (target === 'https://api.github.com/repos/yoreign/lumen/releases/latest') {
    console.log('Fixture release check')
    return Response.json({
      draft: false,
      prerelease: false,
      tag_name: 'v' + version,
      assets: [{ name, size: bytes.length, state: 'uploaded', digest, browser_download_url: url }],
    })
  }
  assert.equal(target, url)
  console.log('Fixture download')
  return new Response(bytes)
}
