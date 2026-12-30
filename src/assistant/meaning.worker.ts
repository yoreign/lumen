import { readModel } from './vectors'
import { compareTo } from './meaning'
export type Message = { bytes: ArrayBuffer; source: string } | { passages: string[]; last: boolean }
export type Response = { positions: number[] } | { next: true }
let search: ReturnType<typeof compareTo>
self.onmessage = ({ data }: MessageEvent<Message>) => {
  if ('bytes' in data) search = compareTo(readModel(data.bytes), data.source)
  else {
    for (const passage of data.passages) search.add(passage)
    if (data.last) {
      self.postMessage({ positions: search.positions() } satisfies Response)
      return
    }
  }
  self.postMessage({ next: true } satisfies Response)
}
