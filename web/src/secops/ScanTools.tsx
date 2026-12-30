/** What is worked by hand in "The scan report": the list of findings and the copier's settings. */
import { useState } from 'react'
import { Button, cn } from '../components/ui'
import { findings, scansArrive, sendScan, type Scan } from './scan'

type Props = { scan: Scan; change: (next: (s: Scan) => Scan) => void }
const colors = { Critical: 'text-bad', High: 'text-bad', Medium: 'text-warn', Low: 'text-muted' }

export function Findings({ scan, change, again }: Props & { again: () => void }) {
  const [chosen, setChosen] = useState(findings[0].id)
  const [busy, setBusy] = useState(false)
  const f = findings.find((x) => x.id === chosen)!, mark = scan.marks[chosen], gone = !scan.report[chosen]
  const state = (id: string) => (!scan.report[id] ? 'Gone' : scan.marks[id]?.as === 'false' ? 'False alarm' : scan.marks[id] ? 'Accepted' : findings.find((x) => x.id === id)!.severity === 'Low' ? 'For information' : 'Open')
  const put = (as?: 'false' | 'accepted', until?: string) => change((s) => {
    const { [chosen]: _, ...marks } = s.marks
    return { ...s, marks: as ? { ...marks, [chosen]: { as, until } } : marks }
  })
  return (
    <div className="fill flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm">{busy ? 'Scanning…' : scan.scans ? 'This is what the last scan saw.' : 'This is what this morning’s scan saw.'}</p>
        <Button size="sm" disabled={busy} onClick={() => { setBusy(true); setTimeout(() => { again(); setBusy(false) }, 1200) }}>Scan again</Button>
      </div>
      <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[1.1fr_1fr]">
        <ul aria-label="Findings" className="min-h-0 overflow-y-auto" data-lenis-prevent>{findings.map((x) => (
          <li key={x.id}>
            <button type="button" aria-pressed={x.id === chosen} onClick={() => setChosen(x.id)} className={cn('w-full cursor-pointer border-b border-line px-2 py-2 text-left', x.id === chosen && 'bg-sunk')}>
              <span className="block font-semibold">{x.name}</span>
              <span className="flex justify-between gap-2 text-sm"><span><span className={colors[x.severity]}>{x.severity}</span> · {x.machine}</span><span className={!scan.report[x.id] ? 'text-good' : 'text-muted'}>{state(x.id)}</span></span>
            </button>
          </li>))}</ul>
        <section aria-label="The finding" className="flex min-h-0 flex-col gap-2 overflow-y-auto text-sm" data-lenis-prevent>
          <h2 className="font-serif text-xl font-semibold">{f.name}</h2>
          <p className="text-muted">{f.machine} · {f.severity}{f.score && ` · ${f.score}`}</p>
          <p><b>What the scanner saw.</b> {f.saw}</p>
          <p><b>What it says.</b> {f.says}</p>
          {gone ? <p className="text-good">The last scan did not find this any more.</p> : (
            <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
              <p>Fix it on the machine and scan again. If it cannot be fixed, write down why:</p>
              <label className="flex items-center gap-2"><input type="radio" name="mark" checked={!mark} onChange={() => put()} />It is still open</label>
              <label className="flex items-center gap-2"><input type="radio" name="mark" checked={mark?.as === 'false'} onChange={() => put('false')} />It is a false alarm: this machine does not have the problem</label>
              <label className="flex items-center gap-2"><input type="radio" name="mark" checked={mark?.as === 'accepted'} onChange={() => put('accepted', mark?.until)} />It is real, and has to wait</label>
              {mark?.as === 'accepted' && <label className="flex items-center gap-2 pl-6">Look at it again on <input type="date" min="2026-03-10" value={mark.until ?? ''} onChange={(e) => put('accepted', e.target.value)} /></label>}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export function CopierPanel({ scan, change }: Props) {
  const [password, setPassword] = useState(''), [said, setSaid] = useState('')
  const { copier } = scan
  const save = () => {
    // Only whether it was changed is kept, never the password itself.
    if (password.length < 10) return setSaid('Use at least 10 characters.')
    if (/^(admin|password)/i.test(password)) return setSaid('That is one of the first a stranger tries. Choose another.')
    change((s) => ({ ...s, copier: { ...s.copier, factory: false } }))
    setPassword(''); setSaid('The new password is set.')
  }
  return (
    <>
      <label className="flex items-center justify-between gap-3">Scan to a shared folder with
        <select value={copier.smb} onChange={(e) => change((s) => ({ ...s, copier: { ...s.copier, smb: Number(e.target.value) as 1 | 3, sent: false } }))}>
          <option value={1}>SMB 1</option>
          <option value={3}>SMB 2 or 3</option>
        </select>
      </label>
      <p className="text-sm text-muted">Folder: \\STO-FS01\Scans</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" onClick={() => change(sendScan)}>Scan a test page</Button>
        {copier.sent && <p role="status" className={scansArrive(scan) ? 'text-good' : 'text-bad'}>{scansArrive(scan) ? 'The page is in the shared folder.' : 'The page did not arrive. The server refused the connection.'}</p>}
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
        <label className="flex flex-col gap-1">New administrator password
          <input type="password" autoComplete="off" value={password} onChange={(e) => { setPassword(e.target.value); setSaid('') }} />
        </label>
        <Button size="sm" onClick={save}>Set</Button>
      </div>
      <p role="status" className="text-sm">{said || (copier.factory ? 'The factory password still works.' : 'The factory password no longer works.')} Do not type a password you use anywhere else.</p>
    </>
  )
}
