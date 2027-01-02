import { Loader2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { post, request, useApi } from '../lib/api'
import { Hint } from './disclosure'
import ConfirmButton from './ConfirmButton'
import FolderButtons from './FolderButtons'
import { useAiReady } from '../lib/models'
import { ModelNeeded } from './ModelPicker'
import PrivacyLink from './PrivacyLink'
import VmRoom from './VmRoom'
import { size, type VmDisk } from './VmSnapshots'
import { PowerButton, VmNetwork, VmStateMark, type Vm } from './VmSwitch'
import { Alert, Badge, Button, Field, Modal, Note, Section, Toggle } from './ui'

type Status = {
  enabled: boolean; folder: string; imageReady: boolean; imageMb: number
  freeMb: number; totalMb: number; freePercent: number; diskFreeMb: number; diskFreePercent: number
  memoryKeepMb: number; diskKeepMb: number; blocker: string; limitWarning: string
  modelBlocker: string; memoryShort: boolean; diskShort: boolean; hasKey: boolean
  presets: { id: string; title: string; about: string; memoryMb: number; cpus: number; diskGb: number; warning: string }[]
}
type Created = {
  labId: string; labName: string; warning: string; folder: string
  plan: { summary: string; memoryMb: number; cpus: number; diskGb: number; packages: string[]; users: string[]; folders: string[] }
}

const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`

// The choice that is not a preset: the learner's own words, which the AI model sizes.
const OWN = 'own'

/** Whether the new VM is on, as VMware says it now, with the way to change that. */
function CreatedState({ id }: { id: string }) {
  const vms = useApi<Vm[]>('/api/vms')
  const disk = useApi<VmDisk[]>('/api/vms/files').data?.find((d) => d.id === id)
  const vm = vms.data?.find((v) => v.id === id)
  if (!vm) return null
  return (
    <div className="my-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <VmStateMark vm={vm} />
      <span>{vm.running ? 'It runs in the background, without a VMware window.' : 'Start it to use it.'}</span>
      <PowerButton vm={vm} onDone={vms.reload} />
      <div className="basis-full">
        <VmNetwork vm={vm} />
        {vm.baseline && <p>A snapshot named <code>{disk?.snapshots.find((s) => s.kind === 'baseline')?.name ?? 'veyralab-baseline'}</code> was made. Restore goes back to it.</p>}
        {disk && <p>The VM and its snapshot take {size(disk.bytes)} now.</p>}
      </div>
    </div>
  )
}

/** Makes a new lab VM from a ready choice, or from a description the AI model sizes. */
export default function AutoVmSection({ onCreated }: { onCreated: () => void }) {
  const status = useApi<Status>('/api/provision')
  const ai = useAiReady()
  const [description, setDescription] = useState('')
  const [created, setCreated] = useState<Created>()
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [warning, setWarning] = useState('')
  const [choice, setChoice] = useState('practice')
  const data = status.data
  if (!data) return <Section title="Automatic VMs"><Alert>{status.error}</Alert></Section>
  // Of the choice that is picked. A description of the learner's own has no size yet.
  const chosen = data.presets.find((p) => p.id === choice)
  const limitWarning = chosen?.warning ?? data.limitWarning

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name)
    setFailure('')
    try {
      await action()
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy('')
      status.reload()
    }
  }
  const save = (enabled: boolean) => run('save', async () => {
    status.setData(await request<Status>('/api/provision', 'PUT', { enabled }))
  })
  const build = (overrideLimits: boolean) => {
    setWarning('')
    setCreated(undefined)
    void run('create', async () => {
      const response = await fetch('/api/provision/vms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(choice === OWN ? { description } : { preset: choice }), confirmed: true, overrideLimits }),
      }).catch(() => {
        throw new Error('Veyra Labs stopped answering while making the VM. Check that it is running, then look for the VM in the list.')
      })
      const result = await response.json().catch(() => null)
      // 428: it would go past a limit of the learner's, which only they can allow.
      if (response.status === 428) return setWarning(result.error)
      if (!response.ok || !result) throw new Error(result?.error ?? 'The VM was not confirmed as made. Check the list of VMs before you try again.')
      setCreated(result as Created)
      setDescription('')
      onCreated()
    })
  }
  const create = (event: FormEvent) => {
    event.preventDefault()
    if (limitWarning) setWarning(limitWarning)
    else build(false)
  }

  return (
    <Section id="automatic" title="Automatic VMs" aside={<>
      <p>{gb(data.freeMb)} of {gb(data.totalMb)} memory free ({data.freePercent}%)</p>
      <p>{gb(data.diskFreeMb)} free on the VM drive ({data.diskFreePercent}%)</p>
    </>}>
      <Toggle label="Let Veyra Labs create lab VMs" checked={data.enabled} onChange={(on) => void save(on)}
        help={`Pick a ready choice, or describe your own and the AI model sizes it. Either way it is a small VMware VM. You are asked first before a VM goes past your limit of ${gb(data.memoryKeepMb)} of memory and ${gb(data.diskKeepMb)} of disk kept free.`} />
      {data.enabled && (
        <div className="appear mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{data.folder ? <>New VMs go in <code className="break-all">{data.folder}</code></> : 'No folder for new VMs is set.'}</span>
            {data.folder && <FolderButtons what="vms" path={data.folder} name="the folder for new VMs" />}
            <Link className="link" to="/settings/advanced#folders">Change folders</Link>
          </div>
          {!data.imageReady && (
            <div>
              <p className="text-muted">
                New VMs start from Ubuntu's official server image, about {data.imageMb} MB from cloud-images.ubuntu.com. It is downloaded once.
              </p>
              <div className="mt-2">
                {busy === 'image' ? (
                  <p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={14} className="animate-spin" /> Downloading.</p>
                ) : (
                  <ConfirmButton size="sm" title="Download Ubuntu's image?" confirm={`Download ${data.imageMb} MB`}
                    description={`About ${data.imageMb} MB from cloud-images.ubuntu.com. It is saved once, in the images folder inside Veyra Labs' data folder.`}
                    action={async () => { void run('image', async () => { await post('/api/provision/image') }) }}>
                    Download the image
                  </ConfirmButton>
                )}
              </div>
            </div>
          )}
          <form onSubmit={create} className="space-y-2">
            <fieldset>
              <legend className="text-sm font-semibold">What should the VM be for?</legend>
              <div className="mt-1 divide-y divide-line border-y border-line">
                {[...data.presets, { id: OWN, title: 'Something else', about: 'Describe it, and the AI model sizes it.', memoryMb: 0, cpus: 0, diskGb: 0, warning: '' }].map((preset, n) => (
                  <label key={preset.id} className="flex cursor-pointer items-start gap-3 py-2">
                    <input type="radio" name="vm-choice" className="mt-1.5" checked={choice === preset.id} onChange={() => setChoice(preset.id)} />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-2">
                        <b>{preset.title}</b>{n === 0 && <Badge>Recommended</Badge>}
                      </span>
                      <span className="block text-sm text-muted">
                        {preset.about}{preset.memoryMb > 0 && ` ${gb(preset.memoryMb)} memory, ${preset.cpus} processor${preset.cpus === 1 ? '' : 's'}, ${preset.diskGb} GB disk.`}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {choice === OWN && (
              <>
                <Field>Describe the VM
                  <textarea required maxLength={1000} rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
                    placeholder="A small web server behind a reverse proxy, to practice troubleshooting nginx" />
                </Field>
                {data.modelBlocker && <Note tone="warn" className="text-sm">{data.modelBlocker}</Note>}
              </>
            )}
            {choice === OWN && <ModelNeeded />}
            {data.blocker && (
              <Note as="div" tone="warn" className="text-sm">
                <p>{data.hasKey ? data.blocker : 'The VM needs the lab key, which is how Veyra Labs signs in to it.'}</p>
                {!data.hasKey && (
                  <Button type="button" size="sm" variant="secondary" className="mt-2"
                    onClick={() => void run('key', async () => { await post('/api/system/ssh-key') })}>Create the key</Button>
                )}
              </Note>
            )}
            {limitWarning && (
              <Note as="div" tone="warn" className="text-sm">
                <p>{limitWarning}</p>
                <VmRoom memory={data.memoryShort} disk={data.diskShort} onChanged={status.reload} />
              </Note>
            )}
            <p className="text-sm text-muted">
              The app also takes one snapshot of the new VM, the baseline, so Restore can put it back. The VM takes about 4 GB at first (an estimate).
              {' '}With the snapshot it can grow to about {chosen ? `${chosen.diskGb + 4} GB` : 'its disk size plus 4 GB'} at most.
            </p>
            <Button type="submit" disabled={!!busy || !!data.blocker || (choice === OWN && (!ai.ready || !!data.modelBlocker))}>
              {busy === 'create' && <Loader2 size={16} className="animate-spin" />} Create VM
            </Button>
            <PrivacyLink about="vms">The app keeps full administrator rights in the VM, so use it for practice only.</PrivacyLink>
            <Hint about="the network it uses">The VM uses NAT while Ubuntu installs its packages. It then moves to Host-only, is registered and gets a snapshot.</Hint>
          </form>
        </div>
      )}
      <Modal open={!!warning} onClose={() => setWarning('')} title="This VM would go past your limit" description={warning}>
        <p className="text-sm text-muted">
          {data.memoryShort && 'The computer may get slower if memory runs short. '}
          {data.diskShort && 'The drive may run short of space as the VM fills its disk. '}
          The VM is still kept small.
        </p>
        <div className="text-sm"><VmRoom memory={data.memoryShort} disk={data.diskShort} onChanged={() => { setWarning(''); status.reload() }} /></div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setWarning('')}>Cancel</Button>
          <Button variant="danger" onClick={() => build(true)}>Create it anyway</Button>
        </div>
      </Modal>
      <div className="mt-3 space-y-2">
        <Alert>{failure}</Alert>
        {created && (
          <Note as="div" role="status" tone="good" className="appear">
            <p><b>{created.labName}</b> was created: {created.plan.cpus} CPU, {gb(created.plan.memoryMb)} memory, {created.plan.diskGb} GB disk.</p>
            <CreatedState id={created.labId} />
            <p className="text-muted">{created.plan.summary}</p>
            {created.plan.packages.length > 0 && <p className="text-sm text-muted">Installed: {created.plan.packages.join(', ')}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span>Its folder is <code className="break-all">{created.folder}</code></span>
              <FolderButtons what={created.labId} path={created.folder} name={`the folder of ${created.labName}`} />
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
              <Link className="link" to="/problems">Open a problem on it</Link>
              <Link className="link" to="/settings#labs">Show it in the VM list</Link>
            </p>
          </Note>
        )}
        <Alert>{created?.warning}</Alert>
      </div>
    </Section>
  )
}
