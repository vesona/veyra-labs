import { useEffect } from 'react'
import { useApi } from '../lib/api'
import { Badge } from './ui'

type Mode = { badge: string; locked: boolean; why: string }

/**
 * Says whether the AI may help with this RHCSA attempt, and how far. The server decides and enforces it; this only shows
 * it, and asks again while the learner works, as a command in the terminal can unlock it.
 */
export default function AiModeBadge({ attemptId, always }: { attemptId: string; always?: boolean }) {
  const { data, reload } = useApi<Mode>(`/api/attempts/${attemptId}/ai-mode`)
  useEffect(() => {
    const timer = setInterval(reload, 4000)
    return () => clearInterval(timer)
  }, [reload])
  // Other problems keep the lab partner as it is, so they have nothing to announce.
  if (!data || (!always && data.badge === 'AI: Concept')) return null
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm" role="status">
      <Badge className={data.locked ? 'border-warn/60 text-warn' : 'border-line text-muted'}>{data.badge}</Badge>
      {data.why && <span className="text-muted">{data.why}</span>}
    </span>
  )
}
