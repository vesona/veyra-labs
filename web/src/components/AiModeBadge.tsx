import { useEffect } from 'react'
import { useApi } from '../lib/api'
import { useAiReady } from '../lib/models'
import { Badge } from './ui'

type Mode = { badge: string; locked: boolean; why: string }

/**
 * Says whether the AI may help with this RHCSA attempt, and how far. The server decides and enforces it; this only shows
 * it, and asks again while the learner works, as a command in the terminal can unlock it.
 */
export default function AiModeBadge({ attemptId, always, onlyLocked }: { attemptId: string; always?: boolean; onlyLocked?: boolean }) {
  const { data, reload } = useApi<Mode>(`/api/attempts/${attemptId}/ai-mode`)
  useEffect(() => {
    const timer = setInterval(reload, 4000)
    return () => clearInterval(timer)
  }, [reload])
  // With no AI set up there is nothing to unlock. An exam or a retry still says that it is worked without help.
  const { ready } = useAiReady()
  if (!ready && !data?.badge.match(/Exam|Retry/)) return null
  // Other problems keep the lab partner as it is, so they have nothing to announce.
  if (!data || (!always && data.badge === 'AI: Concept') || (onlyLocked && !data.locked)) return null
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm" role="status">
      <Badge className={data.locked ? 'border-warn/60 text-warn' : 'border-line text-muted'}>{data.badge}</Badge>
      {data.why && <span className="text-muted">{data.why}</span>}
    </span>
  )
}
