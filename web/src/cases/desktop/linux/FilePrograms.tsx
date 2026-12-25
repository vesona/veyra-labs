/** Files and the text editor. Both can work as the administrator, which is sudo with a switch. */
import { useEffect, useState } from 'react'
import { Editor } from '../Editor'
import { Files, type Place } from '../Files'
import { startsOf } from '../starts'
import { useDrive } from './drive'

/**
 * What the two windows share. It is kept by attempt and by how often it was started over, so closing the desktop loses
 * neither your place nor your typing, and starting over loses both. A desktop that lasts keeps them in this browser too.
 */
export type FileState = { at: string; open?: string; admin: boolean; drafts: Map<string, string> }
const kept = new Map<string, FileState>()
const readers = new Set<() => void>()

const KEPT = 'veyralabs.desk.files.'
/** As it is stored: each draft goes with the text it was typed over, so saving can still warn of a newer file. */
type Stored = Omit<FileState, 'drafts'> & { drafts: [path: string, text: string, over?: string][] }

function fresh(id: string, lasting?: boolean): FileState {
  const start: FileState = { at: '/home/student', admin: false, drafts: new Map() }
  if (!lasting) return start
  try {
    const { drafts, ...where } = JSON.parse(localStorage.getItem(KEPT + id) ?? '') as Stored
    for (const [path, text, over] of drafts) {
      start.drafts.set(path, text)
      if (over !== undefined) startsOf(start.drafts).set(path, over)
    }
    return { ...start, ...where }
  } catch { return start }
}

function store(id: string) {
  const { drafts, ...where } = kept.get(id)!
  const stored: Stored = { ...where, drafts: [...drafts].map(([path, text]) => [path, text, startsOf(drafts).get(path)]) }
  localStorage.setItem(KEPT + id, JSON.stringify(stored))
}

/** Changes where Files is, or what the editor has open, from outside their windows too. */
export function showFiles(id: string, lasting: boolean | undefined, to: Partial<FileState>) {
  kept.set(id, { ...kept.get(id) ?? fresh(id, lasting), ...to })
  if (lasting) store(id)
  readers.forEach((read) => read())
}

function useFiles(id: string, lasting?: boolean) {
  const state = kept.get(id) ?? fresh(id, lasting)
  kept.set(id, state)
  const [, redraw] = useState(0)
  useEffect(() => {
    const read = () => redraw((n) => n + 1)
    readers.add(read)
    return () => { readers.delete(read) }
  }, [])
  const keep = () => { if (lasting) store(id) }
  const set = (to: Partial<FileState>) => showFiles(id, lasting, to)
  return [state, set, keep] as const
}

const places: Place[] = [
  ['Home', '/home/student', 'folder'],
  ['Computer', '/', 'files'],
  ['Settings files', '/etc', 'folder'],
  ['Logs', '/var/log', 'log'],
  ['Programs', '/usr/local/bin', 'folder'],
  ['Temporary', '/tmp', 'folder'],
]

const Admin = ({ on, set }: { on: boolean; set: (on: boolean) => void }) => (
  <label className={on ? 'lx-admin lx-admin-on' : 'lx-admin'}>
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
    {on ? 'Working as administrator (sudo)' : 'Work as administrator'}
  </label>
)

type Props = { attempt: string; kept: string; lasting?: boolean }

export function FilesProgram({ attempt, kept, lasting }: Props) {
  const [state, set] = useFiles(kept, lasting)
  const drive = useDrive(attempt, state.admin)
  if (!drive) return <p role="status">Reading the files…</p>
  return (
    <div className="lx-app">
      <Files drive={drive} places={places} at={state.at} go={(at) => set({ at })} open={(open) => set({ open })} />
      <Admin on={state.admin} set={(admin) => set({ admin })} />
    </div>
  )
}

export function EditorProgram({ attempt, kept, lasting }: Props) {
  const [state, set, keep] = useFiles(kept, lasting)
  const drive = useDrive(attempt, state.admin)
  if (!drive) return <p role="status">Reading the files…</p>
  return (
    <div className="lx-app">
      <Editor key={state.open} drive={drive} path={state.open} drafts={state.drafts} drafted={keep} />
      {state.open && <Admin on={state.admin} set={(admin) => set({ admin })} />}
    </div>
  )
}
