/**
 * What is aimed at changes all the time while the view turns. Held by a page, each change drew the whole page again;
 * held here, only the few things that show it are drawn.
 */
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { here } from '../lib/screen'

export type Aim<T> = { get: () => T | undefined; set: (next: T | undefined) => void; listen: (hear: () => void) => () => void }

export function aimStore<T>(): Aim<T> {
  let value: T | undefined
  here.looked = ''
  const heard = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return
      value = next
      // Remembered for the lab partner, as raising the phone takes the eyes off the thing.
      const seen = next as { name?: string; id?: string; label?: { name: string } } | undefined
      here.looked = seen?.name ?? seen?.label?.name ?? seen?.id ?? here.looked
      heard.forEach((hear) => hear())
    },
    listen: (hear) => {
      heard.add(hear)
      return () => void heard.delete(hear)
    },
  }
}
export const useAim = <T,>() => useState(() => aimStore<T>())[0]
export const useAimed = <T,>(aim: Aim<T>) => useSyncExternalStore(aim.listen, aim.get)
/** What it shows is all that is drawn again when the aim changes. */
export const Aimed = <T,>({ at, children }: { at: Aim<T>; children: (aimed: T | undefined) => ReactNode }) => children(useAimed(at))
