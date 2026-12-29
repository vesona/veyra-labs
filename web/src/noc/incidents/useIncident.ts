/** The incident being worked on, kept in the browser. */
import { useEffect, useState } from 'react'
import type { Run } from './engine'
import { INCIDENTS } from './index'

const KEY = 'veyralabs.noc.incident.v1'
function stored(): Run | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Run | null
    return saved?.version === 1 && INCIDENTS.some((i) => i.id === saved.incident) ? saved : undefined
  } catch { return undefined }
}

export function useIncident() {
  const [run, setRun] = useState(stored)
  useEffect(() => { if (run) localStorage.setItem(KEY, JSON.stringify(run)) }, [run])
  const leave = () => { localStorage.removeItem(KEY); setRun(undefined) }
  return { run, setRun, leave }
}

