import { useEffect, useState } from 'react'

/** The part being read: the last one whose top has come into the upper third of the window. */
export function useWhere(ids: string[]) {
  const [at, setAt] = useState(0)
  const key = ids.join(' ')
  useEffect(() => {
    const look = () => {
      const tops = key.split(' ').map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity)
      // At the foot of the page the last part counts, however short it is.
      setAt(innerHeight + scrollY >= document.documentElement.scrollHeight - 4 && scrollY > 0 ? tops.length - 1 : Math.max(0, tops.findLastIndex((top) => top < innerHeight / 3)))
    }
    look()
    addEventListener('scroll', look, { passive: true })
    addEventListener('resize', look)
    return () => { removeEventListener('scroll', look); removeEventListener('resize', look) }
  }, [key])
  return at
}
