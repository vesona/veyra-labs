/**
 * Fetches and reads a place's code before it is opened, a piece at a time while the app has nothing else to do. Only
 * the Places page asks, so no other page pays anything, and a computer with no graphics card is left alone.
 */
import { drawing } from './card'

const code: Record<string, (() => Promise<unknown>)[]> = {
  office: [() => import('../pages/NightPage'), () => import('../night/scene')],
  clinic: [() => import('../pages/CasePage')],
  security: [() => import('../pages/SecOpsPage')],
  warehouse: [() => import('../pages/WarehousePage')],
  hall: [() => import('../pages/DataCenterPage')],
  basement: [() => import('../pages/DataCenterPage')],
}

let card: boolean | undefined
/** Asked once: the question makes a throwaway canvas. */
const drawsOnACard = () => (card ??= drawing() === 'card')

const asked = new Set<() => Promise<unknown>>()
const queue: (() => Promise<unknown>)[] = []
let working = false
const next = () => {
  if (working || !queue.length) return
  working = true
  const run = () => {
    // Nothing more while nobody is looking; the next request takes up what is left.
    if (document.hidden) { working = false; return }
    const piece = queue.shift()!
    void piece().catch(() => asked.delete(piece)).finally(() => { working = false; next() })
  }
  if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 4000 })
  else window.setTimeout(run, 500)
}

/** Gets these places ready, the first one named first. */
export function ahead(...ids: string[]) {
  if (document.hidden || !drawsOnACard()) return
  const wanted = ids.flatMap((id) => code[id] ?? []).filter((piece) => !asked.has(piece))
  for (const piece of wanted) asked.add(piece)
  queue.unshift(...wanted)
  next()
}
