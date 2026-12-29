import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { relative, resolve } from 'node:path'

// Isolated loopback server for release rehearsals.
export async function serve(path, port = '0') {
  const child = spawn(
    process.execPath,
    ['serve.mjs', '--port', port, '--dir', relative(process.cwd(), resolve(path))],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  for await (const line of createInterface({ input: child.stdout })) {
    const address = line.match(/^Lumen is ready at (http:\/\/127\.0\.0\.1:\d+\/)$/)
    if (!address) continue
    return {
      origin: address[1],
      async stop() {
        if (child.exitCode !== null || child.signalCode) return
        const stopped = once(child, 'exit')
        child.kill('SIGTERM')
        await stopped
      },
    }
  }
  throw Error('Lumen did not start from ' + path)
}
