import { useApi } from '../lib/api'
import VmLimitsForm from './VmLimitsForm'
import { Alert, Section } from './ui'

type Status = { memoryKeepMb: number; diskKeepMb: number }

/** How much of this computer an automatic VM must leave alone. */
export default function VmLimitsSection() {
  const { data, error, reload } = useApi<Status>('/api/provision')
  if (!data) return <Section title="Automatic VM limits"><Alert>{error}</Alert></Section>

  return (
    <Section title="Automatic VM limits">
      <p className="max-w-[68ch]">
        What must stay free once a new VM is running and its disk is full. The larger of each pair applies, and creating a VM that would go past one asks you first. On this computer that is{' '}
        {(data.memoryKeepMb / 1024).toFixed(1)} GB of memory and {(data.diskKeepMb / 1024).toFixed(0)} GB of disk.
      </p>
      <div className="mt-4"><VmLimitsForm onSaved={reload} /></div>
    </Section>
  )
}
