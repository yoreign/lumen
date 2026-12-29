const MiB = 1024 * 1024
export function fileSize(size: number) {
  if (size < 1024) return size + ' B'
  if (size < MiB) return Math.ceil(size / 1024) + ' KiB'
  if (size >= 1024 * MiB) return Math.ceil((size / (1024 * MiB)) * 10) / 10 + ' GiB'
  return Math.ceil((size / MiB) * 10) / 10 + ' MiB'
}

// A size match narrows the comparison. Only a full byte match establishes
// identity, including when two editions share a title, name and cover.
export async function sameFile(a: Blob, b: Blob, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted()
  if (a.size !== b.size) return false
  async function compare(start: number, end: number) {
    signal.throwIfAborted()
    const [left, right] = await Promise.all([
      a.slice(start, end).arrayBuffer(),
      b.slice(start, end).arrayBuffer(),
    ])
    signal.throwIfAborted()
    if (left.byteLength !== end - start || right.byteLength !== end - start)
      throw new Error('A file changed while Lumen was checking it. Choose it again.')
    const x = new Uint8Array(left)
    const y = new Uint8Array(right)
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
    return true
  }
  // PDFs often share a long prefix and differ only near the end. Compare
  // the edges first, then read every remaining byte in bounded pieces.
  const head = Math.min(16384, a.size)
  const tail = Math.max(head, a.size - 16384)
  if (!(await compare(0, head))) return false
  if (tail < a.size && !(await compare(tail, a.size))) return false
  for (let start = head; start < tail; start += MiB)
    if (!(await compare(start, Math.min(tail, start + MiB)))) return false
  return true
}
