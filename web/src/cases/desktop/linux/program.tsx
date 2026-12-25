/**
 * What a program on the desktop is built from, beside the buttons in parts.tsx. A program's code is fetched when its
 * window first opens, and it reads the machine only while its window can be seen.
 */
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react'
import { useShown } from '../../../screens/os/kit'
import { look, type Machine, type Ran } from './machine'

/** A window's contents, loaded on first use: `const Firewall = program(() => import('./Firewall'))`. */
export function program<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const Body = lazy(load) as unknown as ComponentType<P>
  return (props: P) => <Suspense fallback={<p role="status">Opening…</p>}><Body {...props} /></Suspense>
}

/** Changes whenever something on the machine does, as far as a window that shows a command's output can care. */
const stateOf = (m: Machine) => [m.fileStamp, m.journal.length, m.journal.at(-1), ...m.units.map((u) => u.active + u.enabled), m.processes.length].join()

/**
 * What a command that only reads prints now. It runs again when the machine changes, when `after` does (the last
 * button pressed), and not at all while the window is minimised. No command, no answer.
 */
export function useOutput(attempt: string, command: string, machine: Machine, after?: unknown): Ran | undefined {
  const shown = useShown()
  const [read, setRead] = useState<{ command: string; ran: Ran }>()
  const state = stateOf(machine)
  useEffect(() => {
    if (!shown || !command) return
    let late = false
    void look(attempt, command).then((ran) => { if (!late) setRead({ command, ran }) })
    return () => { late = true }
  }, [attempt, command, state, after, shown])
  return read?.command === command ? read.ran : undefined
}

/** A word typed into a box, safe to put in a command: names, addresses and ports only. */
export const plain = (text: string) => /^[A-Za-z0-9._:/-]+$/.test(text) && !text.startsWith('-')
