import { useApi } from '../lib/api'
import VmLimitsForm, { limitsText } from './VmLimitsForm'
import { Alert, Section } from './ui'

type Status = { memoryKeepMb: number; diskKeepMb: number }

/** How much of this computer an automatic VM must leave alone. */
export default function VmLimitsSection() {
  const { data, error, reload } = useApi<Status>('/api/provision')
  if (!data) return <Section id="limits" title="Automatic VM limits"><Alert>{error}</Alert></Section>

  return (
    <Section id="limits" title="Automatic VM limits">
      <p className="max-w-[68ch]">
        {limitsText} If creating a VM, or starting practice machines, would go past a limit, you are asked first. On this computer the limits are{' '}
        {(data.memoryKeepMb / 1024).toFixed(1)} GB of memory and {(data.diskKeepMb / 1024).toFixed(1)} GB of disk space.
      </p>
      <div className="mt-4"><VmLimitsForm onSaved={reload} /></div>
    </Section>
  )
}
