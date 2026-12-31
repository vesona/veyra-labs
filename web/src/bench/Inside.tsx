/** A machine pulled out of the rack: what runs on it, what it has said and what changed. It is read while it runs. */
import { useEffect, useRef, useState } from 'react'
import { TextButton, Title } from '../components/ui'
import { request } from '../lib/api'
import { clockTime, KINDS, resultTone, type BenchNode, type Inside as Seen, type Line, type View } from './bench'

const gb = (kib: number) => (kib / 1048576).toFixed(kib < 10485760 ? 1 : 0)
const up = (seconds: number) => seconds < 3600 ? `${Math.floor(seconds / 60)} minutes` : `${Math.floor(seconds / 3600)} hours`

export default function Inside({ view, node, lines }: { view: View; node: BenchNode; lines: Line[] }) {
  const [seen, setSeen] = useState<Seen>()
  const [unit, setUnit] = useState<string>()
  const [log, setLog] = useState('')
  const journal = useRef<HTMLPreElement>(null)

  useEffect(() => {
    let gone = false
    const look = () => {
      request<Seen>(`/api/bench/machines/${node.id}`).then((next) => { if (!gone) setSeen(next) }, () => {})
      if (unit) request<{ text: string }>(`/api/bench/machines/${node.id}/log?unit=${encodeURIComponent(unit)}`).then((next) => { if (!gone) setLog(next.text) }, () => {})
    }
    look()
    const every = setInterval(look, 2000)
    return () => { gone = true; clearInterval(every) }
  }, [node.id, unit, view.epoch])
  useEffect(() => { const box = journal.current; if (box) box.scrollTop = box.scrollHeight }, [seen?.desk.journal.length, log, unit])

  if (!seen) return <section className="panel p-4 text-muted">Looking inside…</section>
  const { desk } = seen
  const rank = (active: string) => active === 'failed' ? 0 : active === 'active' ? 1 : 2
  const units = desk.units.filter((u) => u.name.endsWith('.service') || u.name.endsWith('.timer')).sort((a, b) => rank(a.active) - rank(b.active) || a.name.localeCompare(b.name))
  const card = view.cables.find((c) => c.a.node === node.id || c.b.node === node.id)
  const far = card && (card.a.node === node.id ? card.b : card.a)
  const recent = lines.filter((l) => l.from === node.id || l.to === node.id).slice(-4).reverse()
  const ports = [...new Map(desk.network.listening.map((l) => [l.port, l])).values()].sort((a, b) => a.port - b.port)

  return (
    <section aria-label={`Inside ${node.id}`} className="panel flex min-h-0 flex-col gap-3 overflow-auto p-3">
      <Title size="lg">{node.id} <span className="font-sans text-sm font-normal text-muted">{KINDS[node.kind].name}, up {up(desk.upSeconds)}</span></Title>
      <div className="grid gap-3 xl:grid-cols-2">
        <Box title="Services" aside="press one for its log">
          <ul className="max-h-56 overflow-auto">
            {units.map((u) => {
              const name = u.name.replace(/\.service$/, ''), failed = u.active === 'failed', on = u.active === 'active'
              return <li key={u.name}>
                <button type="button" aria-pressed={unit === u.name} onClick={() => { setLog(''); setUnit(unit === u.name ? undefined : u.name) }}
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-0.5 text-left hover:bg-sunk aria-pressed:bg-sunk">
                  <span className={`bench-light is-${failed ? 'bad' : on ? 'good' : 'off'}`} aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
                  <span className="text-muted">{failed ? 'failed' : on ? 'running' : 'off'}</span>
                </button>
              </li>
            })}
          </ul>
        </Box>
        <Box title="Network" aside={desk.network.address ? `${desk.network.address.split('/')[0]}${far ? ` on ${far.node}${far.node.startsWith('switch') ? `, port ${far.port}` : ''}` : ', no cable'}` : 'no address'}>
          <ul className="flex flex-wrap gap-3 px-3">
            {ports.length === 0 && <li className="text-muted">No port is open.</li>}
            {ports.map((p) => <li key={p.port} className="text-center"><span className="bench-jack is-taken mx-auto block" aria-hidden /><span className="block font-mono font-semibold">{p.port}</span><span className="text-xs text-muted">{p.program}</span></li>)}
          </ul>
          <ul className="mt-2 px-3">
            {recent.map((l) => <li key={l.number} className="flex justify-between gap-2">
              <span>{l.from === node.id ? `To ${l.to}` : `From ${l.from}`}, {l.what}</span>
              <span className={`whitespace-nowrap ${resultTone(l.result)}`}>{l.result}, {clockTime(l.at)}</span>
            </li>)}
          </ul>
        </Box>
        <Box title="Disks">
          {desk.disks.filter((d) => d.kib > 0 && !/^\/(dev|run)/.test(d.folder)).map((d) => <div key={d.folder} className="flex items-center gap-3 px-3 py-0.5">
            <span className="min-w-16 flex-1 truncate font-semibold">{d.folder}</span>
            <span className="bench-bar" aria-hidden><span style={{ width: `${d.usedKib * 100 / d.kib}%` }} /></span>
            <span className="text-muted tabular-nums">{gb(d.usedKib)} of {gb(d.kib)} GB</span>
          </div>)}
        </Box>
        <Box title={seen.since ? 'Changed since your mark' : 'Changed files'} aside={seen.since ? seen.changed.length : undefined}>
          {!seen.since ? <p className="px-3 text-muted">Mark a moment, and the files you change after it are listed here.</p>
            : seen.changed.length === 0 ? <p className="px-3 text-muted">No file is different from “{seen.since}”.</p>
              : <ul className="max-h-40 overflow-auto px-3 font-mono text-[0.8125rem]">
                {seen.changed.map((c) => <li key={c.path} className="flex justify-between gap-3"><span className="min-w-0 break-all">{c.path}</span><span className="text-muted">{c.change}</span></li>)}
              </ul>}
        </Box>
      </div>
      <Box title={unit ? `Log of ${unit.replace(/\.service$/, '')}` : 'Journal'} aside={unit ? <TextButton onClick={() => setUnit(undefined)}>Show the whole journal</TextButton> : 'newest last'}>
        <pre ref={journal} tabIndex={0} className="max-h-64 overflow-auto px-3 font-mono text-[0.8125rem] whitespace-pre-wrap">{unit ? log || 'Nothing is logged.' : desk.journal.slice(-60).join('\n') || 'Nothing is logged yet.'}</pre>
      </Box>
    </section>
  )
}

function Box({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border border-line">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3 py-1">
        <h3 className="font-serif font-semibold">{title}</h3>
        <span className="text-xs text-muted">{aside}</span>
      </div>
      <div className="py-1.5 text-sm">{children}</div>
    </section>
  )
}
