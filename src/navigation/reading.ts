import { useLayoutEffect, useState } from 'react'
import { trial } from '../edition'
import type { Book } from '../types'

const key = 'lumen-reading-book'

// A tab keeps its own book while open. New visits can pick up the last
// one, without saving a quotation, a preview, or a second reading position.
function previousBook() {
  try {
    return trial ? '' : localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export function useReadingBook(books: Book[]) {
  const [id, setId] = useState(previousBook)
  const book = id ? books.find((b) => b.id === id) : undefined
  function remember(next: string) {
    setId(next)
    if (trial) return
    try {
      if (next) localStorage.setItem(key, next)
      else if (localStorage.getItem(key) === id) localStorage.removeItem(key)
    } catch {
      // In-memory navigation still works when browser preferences are blocked.
    }
  }
  useLayoutEffect(() => {
    if (id && !book) remember('')
  }, [id, book])
  return { book, remember }
}
