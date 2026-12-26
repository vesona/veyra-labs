import { useState, type Dispatch, type SetStateAction } from 'react'

/**
 * State that is still there when you come back to a page: filters, what was open, a search. It is kept for this
 * browser tab only. `initial` is used until something has been set.
 */
export function useRemembered<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const key = `veyralabs.view.${name}`
  const [value, setValue] = useState<T>(() => {
    try {
      const kept = sessionStorage.getItem(key)
      return kept === null ? initial : JSON.parse(kept)
    } catch {
      return initial
    }
  })
  const set: Dispatch<SetStateAction<T>> = (next) => setValue((old) => {
    const now = typeof next === 'function' ? (next as (old: T) => T)(old) : next
    if (now === undefined) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(now))
    return now
  })
  return [value, set]
}
