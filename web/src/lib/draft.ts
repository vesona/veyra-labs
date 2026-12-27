import { useEffect, useState } from 'react'

/** Text being written, kept in this browser until the server holds the same words, so leaving the page loses nothing. */
export function useDraft(key: string, saved = ''): [string, (text: string) => void] {
  const [typed, setTyped] = useState(() => localStorage.getItem(key))
  useEffect(() => {
    if (typed !== saved) return
    localStorage.removeItem(key)
    setTyped(null)
  }, [key, typed, saved])
  const type = (text: string) => {
    localStorage.setItem(key, text)
    setTyped(text)
  }
  return [typed ?? saved, type]
}
