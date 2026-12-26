/** Network tools: ping, name lookup, a port check and the connections of this server. */
import { useState } from 'react'
import { look, type Ran } from './machine'
import { OnMachine, Tabs } from './parts'
import { plain, useOutput } from './program'

const tools = {
  Ping: { field: 'Name or address', command: (to: string) => `ping -c 4 ${to}` },
  'Look up a name': { field: 'Name', command: (to: string) => `dig ${to}` },
  'Check a port': { field: 'Name or address', command: (to: string, port: string) => `nc -zv ${to} ${port}` },
} as const
const views = [...Object.keys(tools) as (keyof typeof tools)[], 'Listening' as const]

export default function NetTools({ attempt }: { attempt: string }) {
  const [tab, setTab] = useState<(typeof views)[number]>('Ping')
  return (
    <OnMachine attempt={attempt}>
      {(machine) => (
        <>
          <Tabs tabs={views} at={tab} go={setTab} />
          {tab === 'Listening' ? <Listening attempt={attempt} machine={machine} /> : <Probe key={tab} attempt={attempt} tool={tab} />}
        </>
      )}
    </OnMachine>
  )
}

function Listening({ attempt, machine }: { attempt: string; machine: Parameters<typeof useOutput>[2] }) {
  const ran = useOutput(attempt, 'sudo ss -tulnp', machine)
  return <pre className="lx-text lx-fill" tabIndex={0} aria-label="Listening ports">{ran && (ran.output + ran.error).trimEnd()}</pre>
}

function Probe({ attempt, tool }: { attempt: string; tool: keyof typeof tools }) {
  const { field, command } = tools[tool]
  const [to, setTo] = useState('')
  const [port, setPort] = useState('')
  const [said, setSaid] = useState<{ command: string; ran?: Ran }>()
  const needsPort = tool === 'Check a port'
  const good = plain(to) && (!needsPort || /^\d{1,5}$/.test(port))
  const run = async () => {
    const line = command(to, port)
    setSaid({ command: line })
    setSaid({ command: line, ran: await look(attempt, line) })
  }
  return (
    <>
      <form className="lx-form" onSubmit={(e) => { e.preventDefault(); if (good) void run() }}>
        <label>{field} <input data-own-keys spellCheck={false} autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {needsPort && <label>Port <input className="lx-short" inputMode="numeric" data-own-keys value={port} onChange={(e) => setPort(e.target.value)} /></label>}
        <button type="submit" className="os-btn os-primary" disabled={!good}>Run</button>
      </form>
      <pre className="lx-text lx-fill" tabIndex={0} aria-label="Result" aria-live="polite">{said?.ran ? (said.ran.output + said.ran.error).trimEnd() || (said.ran.code ? 'No answer.' : 'No result.') : said ? 'Working…' : ''}</pre>
      <p className="os-status">{said ? <>Ran: <code>{said.command}</code></> : 'Buttons here run the same commands as the terminal.'}</p>
    </>
  )
}
