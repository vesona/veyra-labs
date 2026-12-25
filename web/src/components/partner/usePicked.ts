import { useEffect, useRef, useState, type RefObject } from 'react'
import { onTerminalSelection, pickedText, type Picked } from '../../lib/labContext'

/** What is selected on the page or in a terminal and can be asked about, once it has settled. */
export function usePicked(own: RefObject<HTMLElement | null>) {
  const [picked, setPicked] = useState<Picked | null>(null)
  // A selection already asked about is not offered again while it stays selected.
  const asked = useRef('')
  useEffect(() => {
    let timer = 0
    const look = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        // Clicking into the partner collapses the page's selection; keep what was picked.
        if (own.current?.contains(document.activeElement)) return
        const next = pickedText()
        if (!next) asked.current = ''
        setPicked(next && next.text !== asked.current && next.text.length > 2 && next.text.length <= 2000 ? next : null)
      }, 250)
    }
    document.addEventListener('selectionchange', look)
    const stop = onTerminalSelection(look)
    const hide = () => setPicked((p) => p && { ...p, x: -1 })
    window.addEventListener('scroll', hide, { passive: true, capture: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', look)
      window.removeEventListener('scroll', hide, { capture: true })
      stop()
    }
  }, [own])

  /** The selected words, which are then not offered again. */
  const take = () => {
    if (!picked) return undefined
    asked.current = picked.text
    setPicked(null)
    return picked.text
  }
  const forget = () => setPicked(null)
  return { picked, take, forget }
}
