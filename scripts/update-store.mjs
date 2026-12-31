import { randomUUID } from 'node:crypto'
import {
  openSync,
  closeSync,
  fsyncSync,
  lstatSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { digest, maxDownload, newer, unpack } from './update-bundle.mjs'

// Two slots beside (never inside) dist. A failed write or a corrupt file
// leaves the running version and the original installation available.
const slots = ['.lumen-update-v1-a', '.lumen-update-v1-b']
const signature = 'LUMEN-CACHE-1 '
const headerSize = signature.length + 65

function readPackage(path) {
  const info = lstatSync(path)
  if (!info.isFile() || info.size <= headerSize || info.size > headerSize + maxDownload)
    throw Error('Invalid update cache')
  const bytes = readFileSync(path)
  const data = bytes.subarray(headerSize)
  if (bytes.toString('latin1', 0, headerSize) !== signature + digest(data) + '\n')
    throw Error('Damaged update cache')
  return data
}

export function installed(root, base) {
  let current = base
  let recovered = false
  for (const slot of slots) {
    try {
      const candidate = unpack(readPackage(join(root, slot)))
      if (newer(candidate.version, current.version)) current = { ...candidate, slot }
    } catch (error) {
      if (error.code !== 'ENOENT') recovered = true
    }
  }
  return { ...current, recovered }
}

export function persist(root, active, data, hash) {
  const slot = active.slot === slots[0] ? slots[1] : slots[0]
  const dest = join(root, slot)
  const previous = lstatSync(dest, { throwIfNoEntry: false })
  if (previous && !previous.isFile()) throw Error('Invalid update destination')
  const temp = dest + '.' + randomUUID() + '.tmp'
  const bytes = Buffer.concat([Buffer.from(signature + hash + '\n'), data])
  const fd = openSync(temp, 'wx', 0o600)
  let renamed = false
  try {
    try {
      writeFileSync(fd, bytes)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    if (!data.equals(readPackage(temp))) throw Error('Could not verify the saved update')
    renameSync(temp, dest)
    renamed = true
    return slot
  } finally {
    if (!renamed) {
      try {
        unlinkSync(temp)
      } catch {
        /* Unreferenced temporary files are ignored on startup. */
      }
    }
  }
}
