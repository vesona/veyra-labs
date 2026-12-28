import { Loader2 } from 'lucide-react'
import { installUpdate, useInstall } from '../lib/install'
import type { NewRelease } from '../lib/updates'
import { Alert, Button } from './ui'

/** The button that installs a newer release here, when this copy can. The download link stays for when it cannot. */
export default function UpdateNow({ release }: { release: NewRelease }) {
  const { state, failure } = useInstall()
  if (!state?.available) return null
  const busy = state.stage !== 'idle' && state.stage !== 'failed'
  return (
    <div className="my-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button size="sm" disabled={busy} onClick={() => void installUpdate(release.version)}>
          {busy && <Loader2 size={14} className="animate-spin" />} Update now
        </Button>
        <span className="text-muted" role="status">
          {state.stage === 'downloading' ? `Downloading, ${state.percent}%.`
            : state.stage === 'checking' ? 'Checking the download.'
              : state.stage === 'restarting' ? 'Restarting. This page reloads by itself.'
                : 'Veyra Labs restarts. Your progress is kept.'}
        </span>
      </div>
      <Alert>{failure || state.message}</Alert>
    </div>
  )
}
