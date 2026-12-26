/** Disks: how full each one is, what takes up the room in a folder, large files, and deleted files still held open. */
import { useState } from 'react'
import { size, type Machine } from './machine'
import { Meter, OnMachine, Tabs, useCommands } from './parts'
import { useOutput } from './program'

const views = ['Disks', 'Folders', 'Large files', 'Deleted, still open'] as const
/** A path as one word of a command. The terminal is there for a name with a quote in it. */
const word = (path: string) => `'${path}'`
const up = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'
const UNITS = 'KMGT'
/** "4.0K" and the like as a number, to sort by. */
const bytes = (text: string) => parseFloat(text) * 1024 ** (UNITS.indexOf(text.at(-1)!) + 1)

export default function Disks({ attempt }: { attempt: string }) {
  const [tab, setTab] = useState<(typeof views)[number]>('Disks')
  const [folder, setFolder] = useState('/')
  return (
    <OnMachine attempt={attempt}>
      {(machine) => (
        <>
          <Tabs tabs={views} at={tab} go={setTab} />
          {tab === 'Disks' ? <Filesystems attempt={attempt} machine={machine} open={(to) => { setFolder(to); setTab('Folders') }} />
            : tab === 'Folders' ? <Folders attempt={attempt} machine={machine} at={folder} go={setFolder} />
              : tab === 'Large files' ? <Large attempt={attempt} machine={machine} />
                : <Held attempt={attempt} machine={machine} />}
        </>
      )}
    </OnMachine>
  )
}

type Props = { attempt: string; machine: Machine }

function Filesystems({ attempt, machine, open }: Props & { open: (folder: string) => void }) {
  const inodes = useOutput(attempt, 'df -i', machine)
  return (
    <div className="lx-scroll">
      {machine.disks.map((d) => (
        <div key={d.folder} className="lx-disk">
          <Meter label={d.folder} part={d.usedKib / d.kib} text={`${size(d.usedKib)} of ${size(d.kib)} · ${d.device}`} />
          <button type="button" className="os-btn" onClick={() => open(d.folder)}>See what is in {d.folder}</button>
        </div>
      ))}
      <h3>File slots (inodes)</h3>
      <pre className="lx-text" tabIndex={0}>{inodes?.output.trimEnd()}</pre>
    </div>
  )
}

/** Delete and empty, asked first. */
function FileActions({ path, busy, ask }: { path: string; busy: boolean; ask: ReturnType<typeof useCommands>['ask'] }) {
  return (
    <>
      <button type="button" className="os-btn" disabled={busy || !path} onClick={() => ask({ title: 'Empty this file?', text: 'What is in it is gone for good. The file stays.', button: 'Empty', command: `sudo truncate -s 0 ${word(path)}` })}>Empty</button>
      <button type="button" className="os-btn" disabled={busy || !path} onClick={() => ask({ title: 'Delete this file?', text: 'It is gone for good. There is no bin on a server.', button: 'Delete', command: `sudo rm ${word(path)}` })}>Delete</button>
    </>
  )
}

function Folders({ attempt, machine, at, go }: Props & { at: string; go: (folder: string) => void }) {
  const { ask, busy, footer, last } = useCommands(attempt)
  const [chosen, setChosen] = useState('')
  const folders = useOutput(attempt, `sudo du -x -h --max-depth=1 ${word(at)}`, machine, last)
  const files = useOutput(attempt, `sudo ls -lAh ${word(at)}`, machine, last)
  const base = at === '/' ? '' : at
  const rows = [
    ...(folders?.output ?? '').split('\n').map((l) => /^(\S+)\s+(.*)$/.exec(l)).filter((m) => m && m[2] !== at).map((m) => ({ size: m![1], path: m![2], folder: true })),
    ...(files?.output ?? '').split('\n').map((l) => /^-\S+\s+\d+\s+\S+\s+\S+\s+(\S+)\s+\S+\s+\S+\s+\S+\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ size: m![1], path: `${base}/${m![2]}`, folder: false })),
  ].sort((a, b) => bytes(b.size) - bytes(a.size))
  const file = rows.some((r) => !r.folder && r.path === chosen) ? chosen : ''
  return (
    <>
      <div className="os-toolbar">
        <button type="button" className="os-btn" disabled={at === '/'} onClick={() => go(up(at))}>Up</button>
        <code>{at}</code>
      </div>
      <div className="os-rows">
        <table>
          <thead><tr><th scope="col">Name</th><th scope="col">Size</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.path} aria-selected={r.path === chosen}>
                <td><button type="button" aria-pressed={r.path === chosen} onClick={() => r.folder ? go(r.path) : setChosen(r.path)}>{r.path.slice(base.length + 1)}{r.folder ? '/' : ''}</button></td>
                <td>{r.size}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {folders && files && !rows.length && <p>{folders.error.trim() || 'Nothing is in this folder.'}</p>}
      </div>
      <div className="lx-actions">
        <span>{file || 'Choose a file, or open a folder.'}</span>
        <FileActions path={file} busy={busy} ask={ask} />
      </div>
      {footer}
    </>
  )
}

function Large({ attempt, machine }: Props) {
  const { ask, busy, footer, last } = useCommands(attempt)
  const [over, setOver] = useState('10M')
  const [chosen, setChosen] = useState('')
  const found = useOutput(attempt, `sudo find / -type f -size +${over} 2>/dev/null | xargs -r sudo ls -lh`, machine, last)
  const rows = (found?.output ?? '').split('\n').map((l) => /^-\S+\s+\d+\s+(\S+)\s+\S+\s+(\S+)\s+\S+\s+\S+\s+\S+\s+(.*)$/.exec(l)).filter(Boolean)
    .map((m) => ({ owner: m![1], size: m![2], path: m![3] })).sort((a, b) => bytes(b.size) - bytes(a.size))
  const file = rows.some((r) => r.path === chosen) ? chosen : ''
  return (
    <>
      <div className="os-toolbar">
        <label>Larger than <select value={over} onChange={(e) => setOver(e.target.value)}>{['100k', '1M', '10M', '100M', '1G'].map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <div className="os-rows">
        <table>
          <thead><tr><th scope="col">File</th><th scope="col">Size</th><th scope="col">Owner</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.path} aria-selected={r.path === chosen} onClick={() => setChosen(r.path)}>
                <td><button type="button" aria-pressed={r.path === chosen} onClick={() => setChosen(r.path)}>{r.path}</button></td><td>{r.size}</td><td>{r.owner}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {found && !rows.length && <p>No file is that large.</p>}
      </div>
      <div className="lx-actions">
        <span>{file || 'Choose a file.'}</span>
        <FileActions path={file} busy={busy} ask={ask} />
      </div>
      {footer}
    </>
  )
}

function Held({ attempt, machine }: Props) {
  const held = useOutput(attempt, 'sudo lsof +L1', machine)
  return (
    <>
      <pre className="lx-text lx-fill" tabIndex={0} aria-label="Deleted files still open">{held && (held.output.trimEnd() || 'No program is holding a deleted file open.')}</pre>
      <p className="os-status">A deleted file takes up room until the program that has it open lets go.</p>
    </>
  )
}
