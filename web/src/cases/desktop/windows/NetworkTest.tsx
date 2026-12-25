/** Ping and name lookup from the server, run as the same commands PowerShell runs. */
import { useState } from 'react'
import type { Site } from '../../../site/model'
import { run } from '../../powershell'

const tools = { Ping: 'ping', 'Look up a name': 'nslookup' } as const

export default function NetworkTest({ site }: { site: Site }) {
  const [tool, setTool] = useState<keyof typeof tools>('Ping')
  const [to, setTo] = useState('')
  const [said, setSaid] = useState<{ command: string; out: string[] }>()
  const good = /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(to)
  return (
    <>
      <form className="os-actions" onSubmit={(e) => { e.preventDefault(); if (!good) return; const command = `${tools[tool]} ${to}`; setSaid({ command, out: run(site, command).out }) }}>
        <select aria-label="Test" value={tool} onChange={(e) => { setTool(e.target.value as keyof typeof tools); setSaid(undefined) }}>{Object.keys(tools).map((name) => <option key={name}>{name}</option>)}</select>
        <input aria-label="Name or address" placeholder="Name or address" data-own-keys spellCheck={false} autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} />
        <button type="submit" className="os-btn os-primary" disabled={!good}>Run</button>
      </form>
      <pre aria-label="Result" aria-live="polite" className="whitespace-pre-wrap font-mono text-sm">{said?.out.join('\n').trim()}</pre>
      {said && <p className="text-sm">Ran: <code>{said.command}</code></p>}
    </>
  )
}
