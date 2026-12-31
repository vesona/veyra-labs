import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * Joins the plug in the drawer's edge to the command block being worked on: the one last sent over with Try it, or else
 * the first one in sight. The plug slides along the edge to the height of that block's bar, so the cable is one straight
 * line across the gap and crosses no text. Says whether it is joined; where to draw goes into --at and --reach.
 * One measure a frame at most, and only while the drawer is open.
 */
export function useCable(drawer: RefObject<HTMLElement | null>, open: boolean) {
  const [joined, setJoined] = useState(false)
  const used = useRef<Element>(null)
  // Noted while the drawer is shut as well: the first Try it is what opens it.
  useEffect(() => {
    const article = drawer.current?.parentElement?.querySelector('.lesson-article')
    const sent = (event: Event) => { used.current = (event.target as Element).closest('.try-it')?.closest('.code') ?? used.current }
    article?.addEventListener('click', sent)
    return () => article?.removeEventListener('click', sent)
  }, [drawer])
  useEffect(() => {
    const box = drawer.current
    const article = box?.parentElement?.querySelector('.lesson-article')
    const port = box?.querySelector<HTMLElement>('.drawer-port')
    if (!open || !box || !article || !port) return
    let joinedTo: Element | null = null
    let frame = 0

    const measure = () => {
      frame = 0
      const edge = box.getBoundingClientRect()
      const low = Math.min(edge.bottom, innerHeight) - 20, high = Math.max(edge.top, 0) + 20
      const middle = (block: Element) => { const bar = block.firstElementChild!.getBoundingClientRect(); return bar.top + bar.height / 2 }
      const inSight = (block: Element | null): block is Element => !!block?.isConnected && middle(block) >= high && middle(block) <= low
      const target = inSight(used.current) ? used.current : [...article.querySelectorAll('.code:has(.try-it)')].find(inSight) ?? null
      // Below a small window the drawer lies under the text, with no edge to plug into.
      const beside = !!target && port.offsetParent !== null && target.getBoundingClientRect().right < edge.left
      if (beside) {
        box.style.setProperty('--at', `${middle(target) - edge.top - box.clientTop - port.offsetHeight / 2}px`)
        box.style.setProperty('--reach', `${port.getBoundingClientRect().left - target.getBoundingClientRect().right}px`)
        // The cable runs out to a block it was not on before.
        if (target !== joinedTo && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          port.firstElementChild!.animate([{ scale: '0 1' }, { scale: '1 1' }], { duration: 220, easing: 'ease-out' })
      } else box.style.removeProperty('--at')
      joinedTo = beside ? target : null
      setJoined(beside)
    }
    const later = () => { frame ||= requestAnimationFrame(measure) }

    // Also when an output is shown and everything below it moves.
    const grown = new ResizeObserver(later)
    grown.observe(article)
    grown.observe(box)
    addEventListener('scroll', later, { passive: true })
    article.addEventListener('click', later)
    // Measured while the drawer still slides out, the cable would be as much too long as the drawer had left to go.
    box.addEventListener('animationend', later)
    return () => {
      cancelAnimationFrame(frame)
      grown.disconnect()
      removeEventListener('scroll', later)
      article.removeEventListener('click', later)
      box.removeEventListener('animationend', later)
    }
  }, [drawer, open])
  return joined
}
