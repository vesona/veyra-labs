import type { MouseEvent } from 'react'

/** How long the page may stand still for the next one's sheet. Past this it simply changes. */
const PATIENCE = 450

const still = () => document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Goes to another page and carries the sheet on this one along, so the ticket that was read is seen to be the ticket now
 * worked on. The browser draws it, and nothing waits for it. Without support, or with less motion, the page just changes.
 */
export function carrySheet(go: () => void) {
  const from = document.querySelector('.sheet')
  if (!from || still() || !document.startViewTransition) return go()
  document.startViewTransition(() => new Promise<void>((ready) => {
    let timer = 0
    const watch = new MutationObserver(() => {
      const now = document.querySelector('.sheet')
      if (now && now !== from) done()
    })
    const done = () => {
      watch.disconnect()
      clearTimeout(timer)
      ready()
    }
    timer = window.setTimeout(done, PATIENCE)
    watch.observe(document.body, { childList: true, subtree: true })
    go()
  }))
}

/** For a link that leads to a sheet's workbench. A press that asks for a new tab is left to the browser. */
export function carried(event: MouseEvent, go: () => void) {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return
  event.preventDefault()
  carrySheet(go)
}
