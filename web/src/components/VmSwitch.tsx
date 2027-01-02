import { Server } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useOverlayHost } from '../lib/overlayHost'
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { post, request, useApi } from '../lib/api'
import ConfirmButton from './ConfirmButton'
import { Alert, Button, Modal, cn } from './ui'

export type Vm = { id: string; name: string; running: boolean; openProblems: number; problem: string; shutsDownAt: string | null; found: boolean; baseline: boolean; networks: string[] | null }

const wantsNotice = () => typeof Notification !== 'undefined' && Notification.permission === 'granted' && localStorage.getItem('veyralabs.notify') === 'on'

/** Start or Shut down, whichever the VM's state calls for. Both say what will happen and ask first. */
export function PowerButton({ vm, size = 'sm', onDone }: { vm: Vm; size?: 'sm' | 'md'; onDone: () => void }) {
  const idle = useApi<{ enabled: boolean; minutes: number }>('/api/vms/idle').data
  const act = (verb: 'start' | 'shutdown') => async () => {
    await post(`/api/vms/${vm.id}/${verb}`, { confirmed: true })
    onDone()
  }
  const holding = vm.openProblems === 0 ? ''
    : ` ${vm.openProblems} open problem${vm.openProblems === 1 ? ' is' : 's are'} on it: files are kept, but running programs and open terminals end.`
  const startText = 'The VM is powered on in the background and uses this computer\'s memory while it is on.'
    + (idle?.enabled ? ` If nothing uses it for ${idle.minutes} minutes, Veyra Labs shuts it down. You can change that in Settings, Advanced, Idle VMs.` : '')
  return vm.running ? (
    <ConfirmButton size={size} title={`Shut down ${vm.name}?`} confirm="Shut down"
      description={`The VM is powered off.${holding}`} action={act('shutdown')}>
      Shut down
    </ConfirmButton>
  ) : (
    <ConfirmButton size={size} title={`Start ${vm.name}?`} confirm="Start"
      description={startText} action={act('start')}>
      Start
    </ConfirmButton>
  )
}

const networks: Record<string, { name: string; who: string; warn?: boolean }> = {
  hostonly: { name: 'Host-only', who: 'Only this computer and other host-only VMs reach it.' },
  nat: { name: 'NAT', who: 'It can reach the internet through this computer. Other devices cannot reach in unless you forward a port.' },
  bridged: { name: 'Bridged', warn: true, who: 'It is on your home or office network, where other devices can reach it. Change it in VMware: VM, Settings, Network Adapter, Host-only.' },
  custom: { name: 'Custom', who: 'It uses a virtual network of your own. Who can reach it depends on how that network is set up in VMware.' },
  off: { name: 'Not connected', who: 'This adapter starts unplugged.' },
}

/** The network each adapter of a VM is set to now, and who can reach it. */
export function VmNetwork({ vm }: { vm: Vm }) {
  if (!vm.found) return null
  if (!vm.networks) return <p className="text-sm text-warn">Its network setting could not be read.</p>
  if (!vm.networks.length) return <p className="text-sm text-muted">It has no network adapter.</p>
  return (
    <>
      {vm.networks.map((kind, n) => {
        const network = networks[kind] ?? networks.custom
        return (
          <p key={n} className={cn('text-sm', network.warn ? 'border-l-4 border-l-warn pl-2' : 'text-muted')}>
            <b className={cn(network.warn && 'text-warn')}>{vm.networks!.length > 1 ? `Adapter ${n + 1}: ` : 'Network: '}{network.name}.</b> {network.who}
          </p>
        )
      })}
    </>
  )
}

/** On, off or gone, with its square. */
export function VmStateMark({ vm }: { vm: Vm }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn('h-2 w-2 border', !vm.found ? 'border-warn' : vm.running ? 'border-good bg-good' : 'border-rule')} />
      {!vm.found ? 'Not found' : vm.running ? 'On' : 'Off'}
    </span>
  )
}

/** How many lab VMs are on, on every page, and a way into each one for free experimenting. */
export default function VmSwitch() {
  const host = useOverlayHost()
  const [vms, setVms] = useState<Vm[]>([])
  const [open, setOpen] = useState(false)

  const reload = useCallback(() => {
    // In a background tab it only looks when it may have to say something.
    if (!document.hidden || wantsNotice()) request<Vm[]>('/api/vms').then(setVms, () => {})
  }, [])
  useEffect(() => {
    reload()
    const timer = setInterval(reload, open ? 3000 : 15000)
    return () => clearInterval(timer)
  }, [reload, open])

  // A link in one of its questions goes to another page, and the list should not stay over it.
  const { pathname, hash } = useLocation()
  useEffect(() => setOpen(false), [pathname, hash])

  const closing = vms.filter((v) => v.running && v.shutsDownAt)
  const closingIds = closing.map((v) => v.id).join()
  useEffect(() => {
    if (closingIds && document.hidden && wantsNotice())
      new Notification('An idle VM is about to shut down', { body: 'Open Veyra Labs to keep it on.', tag: 'veyralabs.idle' })
  }, [closingIds])

  if (!vms.length) return null
  const running = vms.filter((v) => v.running).length
  const label = running === 0 ? 'No VMs on' : `${running} active VM${running === 1 ? '' : 's'}`

  const warning = closing.length > 0 && (
    <div role="alert" className="desk-notice appear fixed bottom-4 left-4 z-50 w-[min(24rem,calc(100vw-2rem))] border border-l-4 border-rule border-l-warn bg-surface p-4">
      {closing.map((vm) => (
        <div key={vm.id} className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-sm"><b>{vm.name}</b> is idle and shuts down at {new Date(vm.shutsDownAt!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>
          <Button size="sm" variant="secondary" onClick={() => void post(`/api/vms/${vm.id}/keep`).then(reload, () => {})}>Keep on</Button>
        </div>
      ))}
    </div>
  )

  return (
    <>
      <button type="button" onClick={() => { reload(); setOpen(true) }}
        className={cn('flex h-11 cursor-pointer items-center gap-2 text-[0.9rem] font-semibold whitespace-nowrap sm:h-(--masthead) sm:text-base', running ? 'text-ink' : 'text-muted hover:text-ink')}>
        <Server size={16} aria-hidden className={cn(running && 'text-good')} />
        {label}
      </button>

      {warning && createPortal(warning, host ?? document.body)}

      <Modal open={open} onClose={() => setOpen(false)} title="Lab VMs" description="Experiment freely on a VM, outside any problem.">
        <ul className="divide-y divide-line border-y border-line">
          {vms.map((vm) => (
            <li key={vm.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-semibold break-words">{vm.name}</p>
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <VmStateMark vm={vm} />{vm.openProblems > 0 && ` · ${vm.openProblems} open problem${vm.openProblems === 1 ? '' : 's'}`}
                </p>
                <VmNetwork vm={vm} />
                <Alert>{vm.problem}</Alert>
              </div>
              <div className="flex flex-wrap gap-2">
                {vm.found ? (
                  <>
                    {vm.running && <Button asChild size="sm"><Link to={`/sandbox/${vm.id}`} onClick={() => setOpen(false)}>Experiment</Link></Button>}
                    <PowerButton vm={vm} onDone={reload} />
                  </>
                ) : <Link className="link text-sm" to="/settings#labs" onClick={() => setOpen(false)}>Its file is gone</Link>}
              </div>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}
