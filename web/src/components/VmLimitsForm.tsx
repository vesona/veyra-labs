import { useEffect, useState, type FormEvent } from 'react'
import { request, useApi } from '../lib/api'
import { Alert, Button, Done, Field } from './ui'

type Limits = { memoryKeepGb: number; memoryKeepPercent: number; diskKeepGb: number; diskKeepPercent: number }
type Status = { enabled: boolean; folder: string; limits: Limits }

const fields: { key: keyof Limits; label: string; min: number; max: number }[] = [
  { key: 'memoryKeepGb', label: 'Memory, at least (GB)', min: 1, max: 256 },
  { key: 'memoryKeepPercent', label: 'Memory, or this share (%)', min: 0, max: 90 },
  { key: 'diskKeepGb', label: 'Disk, at least (GB)', min: 5, max: 10000 },
  { key: 'diskKeepPercent', label: 'Disk, or this share (%)', min: 0, max: 90 },
]

/** What the four numbers mean, said the same wherever they can be changed. */
export const limitsText = 'What must stay free while a VM runs, even with its disk full. The larger of each pair applies.'

/** The four numbers of what a new VM must leave free, in Settings and wherever a warning names them. */
export default function VmLimitsForm({ onSaved }: { onSaved?: () => void }) {
  const status = useApi<Status>('/api/provision')
  const [form, setForm] = useState<Limits>()
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => setForm(status.data?.limits), [status.data])
  const data = status.data
  if (!data || !form) return <Alert>{status.error}</Alert>

  const save = async (event: FormEvent) => {
    event.preventDefault()
    // Shown in a dialog that can belong to another form, which must not be sent too.
    event.stopPropagation()
    setFailure('')
    setNotice('')
    try {
      status.setData(await request<Status>('/api/provision', 'PUT', { enabled: data.enabled, folder: data.folder, limits: form }))
      setNotice('Saved.')
      onSaved?.()
    } catch (e) {
      setFailure((e as Error).message)
    }
  }

  return (
    <>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <Field key={field.key}>{field.label}
            <input type="number" required min={field.min} max={field.max} value={form[field.key]}
              onChange={(e) => setForm({ ...form, [field.key]: Number(e.target.value) })} />
          </Field>
        ))}
        <Button type="submit" className="justify-self-start">Save limits</Button>
      </form>
      <div className="mt-3 space-y-2">
        <Alert>{failure}</Alert>
        <Done>{notice}</Done>
      </div>
    </>
  )
}
