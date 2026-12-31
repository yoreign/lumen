import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const release = JSON.parse(readFileSync('package.json', 'utf8')).version
function offlineAssets(): Plugin {
  return {
    name: 'lumen-offline',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { name: 'lumen-version', content: release }, injectTo: 'head' }]
    },
    writeBundle(output) {
      const root = output.dir!
      const paths = readdirSync(root, { recursive: true, withFileTypes: true })
        .filter((file) => file.isFile())
        .map((file) => join(file.parentPath, file.name).slice(root.length).replaceAll('\\', '/'))
        .filter((path) => path !== '/sw.js' && !path.endsWith('.map'))
        .sort()
      const template = readFileSync('scripts/offline-worker.js', 'utf8')
      const version = createHash('sha256').update(template)
      const digests: Record<string, string> = {}
      for (const path of paths) {
        const content = readFileSync(join(root, path))
        version.update(path).update(content)
        digests[path] = createHash('sha256').update(content).digest('base64')
      }
      writeFileSync(
        join(root, 'sw.js'),
        template
          .replace('__STATIC_PATHS__', JSON.stringify(paths))
          .replace('__ASSET_DIGESTS__', JSON.stringify(digests))
          .replace('__RELEASE__', JSON.stringify(release))
          .replace('__VERSION__', JSON.stringify(version.digest('hex').slice(0, 18))),
      )
    },
  }
}
export default defineConfig({
  define: {
    'import.meta.env.LUMEN_VERSION': JSON.stringify(release),
  },
  // Cache the rendering runtime independently when only study features change.
  // Keep the shell and first keyboard handlers in the initial app bundle.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-runtime', test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [react(), offlineAssets()],
})
