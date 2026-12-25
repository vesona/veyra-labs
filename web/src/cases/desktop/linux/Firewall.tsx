/** The firewall: the rules in force now, as nft lists them, and the file that is loaded at startup. */
import { useState } from 'react'
import type { Machine } from './machine'
import { OnMachine, Tabs, useCommands } from './parts'
import { plain, useOutput } from './program'
import { chainsOf, type Chain } from './ruleset'

const SAVED = '/etc/nftables.conf'
const traffic: Record<string, string> = { input: 'Incoming', output: 'Outgoing', forward: 'Passing through' }
const save = `echo 'flush ruleset' | sudo tee ${SAVED} >/dev/null; sudo nft list ruleset | sudo tee -a ${SAVED} >/dev/null`

export default function Firewall({ attempt }: { attempt: string }) {
  return <OnMachine attempt={attempt}>{(machine) => machine.system.startsWith('Rocky') ? <Firewalld attempt={attempt} machine={machine} /> : <Nftables attempt={attempt} machine={machine} />}</OnMachine>
}

function Firewalld({ attempt, machine }: { attempt: string; machine: Machine }) {
  const zone = useOutput(attempt, 'sudo firewall-cmd --list-all', machine)
  return (
    <>
      <pre className="lx-text lx-fill" tabIndex={0} aria-label="Active zone">{zone && (zone.output + zone.error).trimEnd()}</pre>
      <p className="os-status">This server uses firewalld. Change it with firewall-cmd in the terminal.</p>
    </>
  )
}

function Nftables({ attempt, machine }: { attempt: string; machine: Machine }) {
  const { act, ask, busy, footer, last } = useCommands(attempt)
  const [tab, setTab] = useState<'Rules now' | 'Saved for startup'>('Rules now')
  const rules = useOutput(attempt, 'sudo nft -a list ruleset', machine, last)
  const saved = useOutput(attempt, tab === 'Rules now' ? '' : `cat ${SAVED}`, machine, last)
  const chains = chainsOf(rules?.output ?? '')
  const unit = machine.units.find((u) => u.name === 'nftables.service')
  return (
    <>
      <Tabs tabs={['Rules now', 'Saved for startup'] as const} at={tab} go={setTab} />
      {tab === 'Rules now' ? (
        <>
          <div className="lx-scroll">
            {rules && !chains.length && <p>{rules.error.trim() || 'No rules are loaded. All traffic is let through.'}</p>}
            {chains.map((c) => (
              <section key={`${c.family} ${c.table} ${c.name}`} aria-label={`Chain ${c.name}`}>
                <h3>{c.table} · {c.name}{c.hook && <small>{traffic[c.hook] ?? c.hook}. {c.policy === 'drop' ? 'Blocks' : 'Allows'} what no rule matches.</small>}</h3>
                <ol className="lx-rules">
                  {c.rules.map((r) => (
                    <li key={r.handle}><code>{r.text}</code>
                      <button type="button" className="os-btn" disabled={busy} onClick={() => ask({ title: 'Delete this rule?', text: r.text, button: 'Delete', command: `sudo nft delete rule ${c.family} ${c.table} ${c.name} handle ${r.handle}` })}>Delete</button>
                    </li>
                  ))}
                </ol>
                {!c.rules.length && <p>No rules.</p>}
              </section>
            ))}
          </div>
          {!!chains.length && <NewRule chains={chains} busy={busy} add={act} />}
          <p className="os-status">Changes here are lost at restart unless they are saved.</p>
        </>
      ) : (
        <pre className="lx-text lx-fill" tabIndex={0} aria-label={SAVED}>{saved && (saved.output + saved.error).trimEnd()}</pre>
      )}
      <div className="lx-actions">
        <span>{unit ? `Loaded at startup: ${unit.enabled === 'enabled' ? 'yes' : 'no'}` : ''}</span>
        <button type="button" className="os-btn" disabled={busy} onClick={() => void act(`sudo systemctl ${unit?.enabled === 'enabled' ? 'disable' : 'enable'} nftables`)}>{unit?.enabled === 'enabled' ? 'Don’t load at startup' : 'Load at startup'}</button>
        <button type="button" className="os-btn" disabled={busy} onClick={() => ask({ title: 'Load the saved rules?', text: 'The rules in force now are replaced by the saved file.', button: 'Load', command: `sudo nft -f ${SAVED}` })}>Load saved rules</button>
        <button type="button" className="os-btn" disabled={busy || !chains.length} onClick={() => ask({ title: 'Save the rules?', text: `${SAVED} is replaced by the rules in force now.`, button: 'Save', command: save })}>Save for startup</button>
      </div>
      {footer}
    </>
  )
}

function NewRule({ chains, busy, add }: { chains: Chain[]; busy: boolean; add: (command: string) => Promise<void> }) {
  const [at, setAt] = useState(0)
  const [verdict, setVerdict] = useState('accept')
  const [protocol, setProtocol] = useState('tcp')
  const [port, setPort] = useState('')
  const [from, setFrom] = useState('')
  const [first, setFirst] = useState(false)
  const chain = chains[Math.min(at, chains.length - 1)]
  const good = /^\d{1,5}$/.test(port) && +port > 0 && +port < 65536 && (!from || plain(from))
  return (
    <form className="lx-form" aria-label="New rule" onSubmit={(e) => {
      e.preventDefault()
      if (!good) return
      void add(`sudo nft ${first ? 'insert' : 'add'} rule ${chain.family} ${chain.table} ${chain.name} ${from ? `ip saddr ${from} ` : ''}${protocol} dport ${port} ${verdict}`)
      setPort('')
    }}>
      <select aria-label="Allow or block" value={verdict} onChange={(e) => setVerdict(e.target.value)}><option value="accept">Allow</option><option value="drop">Block</option></select>
      <select aria-label="Protocol" value={protocol} onChange={(e) => setProtocol(e.target.value)}><option value="tcp">TCP</option><option value="udp">UDP</option></select>
      <label>port <input className="lx-short" inputMode="numeric" data-own-keys value={port} onChange={(e) => setPort(e.target.value)} /></label>
      <label>from <input className="lx-mid" placeholder="anywhere" data-own-keys spellCheck={false} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      {chains.length > 1 && <select aria-label="Chain" value={at} onChange={(e) => setAt(+e.target.value)}>{chains.map((c, i) => <option key={i} value={i}>{c.table} · {c.name}</option>)}</select>}
      <select aria-label="Position" value={first ? 'first' : 'last'} onChange={(e) => setFirst(e.target.value === 'first')}><option value="last">at the end</option><option value="first">at the top</option></select>
      <button type="submit" className="os-btn" disabled={busy || !good}>Add rule</button>
    </form>
  )
}
