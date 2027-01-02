import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../lib/api'
import VmLimitsForm from './VmLimitsForm'
import { PowerButton, type Vm } from './VmSwitch'
import { Button, Modal } from './ui'

type Models = { local: boolean; models: { name: string; instances: string[] }[] }

/** The ways out of a warning about memory or disk: change the limit here, or free what the app knows is in use. */
export default function VmRoom({ memory, disk, onChanged }: { memory: boolean; disk: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const vms = useApi<Vm[]>('/api/vms')
  const models = useApi<Models>('/api/ai/models')
  const running = memory ? (vms.data ?? []).filter((v) => v.running) : []
  const loaded = memory && models.data?.local ? models.data.models.filter((m) => m.instances.length) : []

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>Change limit</Button>
        {disk && <Link className="link" to="/settings/storage">See what takes room</Link>}
      </div>
      {running.map((vm) => (
        <p key={vm.id} className="flex flex-wrap items-center gap-2">
          <span>{vm.name} is on and uses memory.</span>
          <PowerButton vm={vm} onDone={() => { vms.reload(); onChanged() }} />
        </p>
      ))}
      {loaded.length > 0 && (
        <p>
          The AI model {loaded.map((m) => m.name).join(' and ')} is loaded and uses memory.{' '}
          <Link className="link" to="/settings#models">Unload it</Link>.
        </p>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Change the limit"
        description="What must stay free once a new VM is running and its disk is full. The larger of each pair applies.">
        <VmLimitsForm onSaved={() => { setOpen(false); onChanged() }} />
      </Modal>
    </div>
  )
}
