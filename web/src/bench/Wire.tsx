/** "On the wire": who asked whom for what, and how it went. */
import { useState } from 'react'
import { Button } from '../components/ui'
import { field } from '../builder/RouterPage'
import { clockTime, isMachine, resultTone, type Line, type View } from './bench'

// Close together on a phone, so that the result is in sight without scrolling.
const cell = 'px-1.5 first:pl-3 sm:px-3'

export default function Wire({ view, lines, asking, ask }: {
  view: View; lines: Line[]; asking?: { from: string; to: string }; ask: (next?: { from: string; to: string }) => void
}) {
  const [only, setOnly] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const machines = view.nodes.filter((n) => isMachine(n.kind))
  const shown = lines.filter((l) => !only || l.from === only || l.to === only).slice().reverse()
  // A computer asks and a server answers, unless the person says otherwise.
  const asker = machines.find((m) => m.id === from) ?? machines.find((m) => m.kind === 'computer') ?? machines[0]
  const others = machines.filter((m) => m !== asker)
  const asked = others.find((m) => m.id === to) ?? others.find((m) => m.kind !== 'computer') ?? others[0]
  return (
    <section className="panel bench-wire flex min-h-0 flex-col">
      <div className="panel-head items-center">
        <h2 className="font-serif text-lg font-semibold">On the wire <span className="font-sans text-xs font-normal text-muted">Newest first</span></h2>
        <select aria-label="Show what one machine sent or got" value={only} onChange={(e) => setOnly(e.target.value)} className={`${field} w-auto! text-sm`}>
          <option value="">All machines</option>
          {machines.map((m) => <option key={m.id}>{m.id}</option>)}
        </select>
      </div>
      <div className="min-h-20 flex-1 overflow-auto">
        {shown.length === 0 ? <p className="px-4 py-3 text-sm text-muted">Nothing yet. Try <code>ping</code> or <code>curl</code> from one machine to another.</p> : (
          <table className="w-full font-mono text-[0.8125rem]">
            <thead><tr className="text-left">{['Time (UTC)', 'From', 'To', 'What', 'Result'].map((h) => <th key={h} scope="col" className={`label ${cell} py-1.5`}>{h}</th>)}</tr></thead>
            <tbody>{shown.map((l) => (
              <tr key={l.number} className="border-t border-line align-top">
                <td className={`${cell} py-1`}>{clockTime(l.at)}</td><td className={`${cell} py-1`}>{l.from}</td><td className={`${cell} py-1`}>{l.to}</td>
                <td className={`${cell} py-1`}>{l.what}</td><td className={`${cell} py-1 ${resultTone(l.result)}`}>{l.result}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2 text-sm">
        <span className="font-semibold">Keep asking:</span>
        {asking ? <>
          <span>{asking.from} → {asking.to}, every 5 seconds</span>
          <Button variant="secondary" size="sm" onClick={() => ask()}>Stop</Button>
        </> : asker && asked ? <>
          <select aria-label="Who asks" value={asker.id} onChange={(e) => setFrom(e.target.value)} className={`${field} w-auto!`}>{machines.map((m) => <option key={m.id}>{m.id}</option>)}</select>
          <span aria-hidden>→</span>
          <select aria-label="Who is asked" value={asked.id} onChange={(e) => setTo(e.target.value)} className={`${field} w-auto!`}>{others.map((m) => <option key={m.id}>{m.id}</option>)}</select>
          <Button variant="secondary" size="sm" onClick={() => ask({ from: asker.id, to: asked.id })}>Start</Button>
        </> : <span className="text-muted">It needs two machines.</span>}
      </div>
    </section>
  )
}
