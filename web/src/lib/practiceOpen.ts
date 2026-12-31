import { useState } from 'react'

const KEY = 'veyralabs.practice'

/** Whether the practice drawer beside a lesson is open. It stays as it was left, in every lesson and the next time too. */
export function usePracticeOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) === 'open')
  return [open, (next) => {
    localStorage.setItem(KEY, next ? 'open' : 'closed')
    setOpen(next)
  }]
}
