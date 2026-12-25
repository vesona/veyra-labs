/** Settings: the network, how the desktop looks, and what this machine is. */
import { useEffect, useState } from 'react'
import { request } from '../../../lib/api'
import { DeskChoices } from '../../../screens/os/DeskChoices'
import { deskUrl, size, upTime, type Machine } from './machine'
import { OnMachine, Tabs, useCommands } from './parts'
import { plain } from './program'

export function Settings({ attempt, start = 'Network' }: { attempt: string; start?: 'Network' | 'Appearance' | 'About' }) {
  const [tab, setTab] = useState(start)
  return (
    <OnMachine attempt={attempt}>
      {(machine) => (
        <>
          <Tabs tabs={['Network', 'Appearance', 'About'] as const} at={tab} go={setTab} />
          {tab === 'Network' ? <Network attempt={attempt} machine={machine} /> : tab === 'Appearance' ? <div className="lx-scroll"><DeskChoices /></div> : <About machine={machine} />}
        </>
      )}
    </OnMachine>
  )
}

/** A file as it is now, read again when the machine changes. */
function useFile(attempt: string, path: string, machine: Machine) {
  const [text, setText] = useState('')
  useEffect(() => {
    void request<{ text: string | null }>(`${deskUrl(attempt)}/file?path=${path}&admin=false`).then((file) => setText(file.text ?? ''), () => setText(''))
  }, [attempt, path, machine])
  return text
}

function Network({ attempt, machine }: { attempt: string; machine: Machine }) {
  const hosts = useFile(attempt, '/etc/hosts', machine)
  const resolver = useFile(attempt, '/etc/resolv.conf', machine)
  const dns = [...resolver.matchAll(/^nameserver\s+(\S+)/gm)].map((m) => m[1]).join(', ')
  const { network } = machine
  const { act, busy, footer } = useCommands(attempt)
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const lines = hosts.trimEnd() ? hosts.trimEnd().split('\n') : []
  return (
    <>
    <div className="lx-scroll">
      <dl className="os-facts">
        <dt>Interface</dt><dd>{network.interface}</dd>
        <dt>Address</dt><dd>{network.address}</dd>
        <dt>Gateway</dt><dd>{network.gateway}</dd>
        {dns && <><dt>Name server</dt><dd>{dns}</dd></>}
      </dl>
      <h3>Listening ports</h3>
      <table className="lx-table">
        <thead><tr><th scope="col">Port</th><th scope="col">Address</th><th scope="col">Program</th></tr></thead>
        <tbody>{network.listening.map((l) => <tr key={`${l.address}:${l.port}`}><td>{l.port}</td><td>{l.address}</td><td>{l.program}</td></tr>)}</tbody>
      </table>
      {!network.listening.length && <p>None.</p>}
      <h3>Names in /etc/hosts</h3>
      <table className="lx-table" aria-label="Names in /etc/hosts">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i}>
              <td className="whitespace-pre">{line}</td>
              <td>{line.trim() && !line.startsWith('#') && <button type="button" className="os-btn" aria-label={`Remove ${line}`} disabled={busy} onClick={() => void act(`sudo sed -i ${i + 1}d /etc/hosts`)}>Remove</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="lx-form" onSubmit={(e) => { e.preventDefault(); if (!plain(address) || !plain(name)) return; void act(`echo "${address} ${name}" | sudo tee -a /etc/hosts`); setAddress(''); setName('') }}>
        <label>Address <input value={address} data-own-keys spellCheck={false} autoComplete="off" onChange={(e) => setAddress(e.target.value)} /></label>
        <label>Name <input value={name} data-own-keys spellCheck={false} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
        <button type="submit" className="os-btn" disabled={busy || !plain(address) || !plain(name)}>Add</button>
      </form>
    </div>
    {footer}
    </>
  )
}

const About = ({ machine }: { machine: Machine }) => (
  <div className="lx-scroll">
    <dl className="os-facts">
      <dt>Name</dt><dd>{machine.name}</dd>
      <dt>System</dt><dd>{machine.system} (simulated)</dd>
      <dt>Kernel</dt><dd>{machine.kernel}</dd>
      <dt>Running for</dt><dd>{upTime(machine.upSeconds)}</dd>
      <dt>Memory</dt><dd>{size(machine.memoryKib)}</dd>
      <dt>Disk</dt><dd>{size(machine.disks[0].kib)}</dd>
    </dl>
  </div>
)
