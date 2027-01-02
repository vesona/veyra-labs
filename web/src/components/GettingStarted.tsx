import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useApi, type Lab } from '../lib/api'
import type { ListedJob } from '../lib/jobList'
import type { LessonSummary } from '../lib/lessons'
import { usePrefs } from '../lib/prefs'
import { Block, IconButton, cn } from './ui'
import PrivacyLink from './PrivacyLink'

export const WELCOME_KEY = 'veyralabs.welcome-dismissed'

/** A place to look round first, for each system. */
const rooms: Record<string, { title: string; detail: string; to: string }> = {
  linux: { title: 'Look round Wren House at night', detail: 'A small company where the broken servers are yours to fix.', to: '/night' },
  windows: { title: 'Look round the clinic', detail: 'A small office with a Windows server, and people who need it to work.', to: '/places#clinic' },
  rocky: { title: 'Look round the server room under Wren House', detail: 'A few Rocky Linux servers, each with something to put right.', to: '/places#basement' },
}
const walked = /^\/(night|case|datacenter|basement)/

/** First-run checklist, the same for every system. Each tick reflects the real state, not a button press. */
export default function GettingStarted({ solved, jobs, lessons }: { solved: boolean; jobs: ListedJob[]; lessons?: LessonSummary[] }) {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(WELCOME_KEY) === 'yes')
  const ai = useApi<{ connected: boolean; message: string }>('/api/ai/status')
  const labs = useApi<Lab[]>('/api/labs')
  const { system, tabPlaces } = usePrefs().prefs
  // The same first step the page above suggests: the first lesson, then a first problem.
  const first = lessons?.[0], room = rooms[system]
  const visited = jobs.some((j) => j.os === system && walked.test(j.to) && (j.begun || j.done))
    || (system === 'linux' && Object.keys(localStorage).some((k) => k.startsWith('veyralabs.night.')))

  const steps = [
    ...first ? [{ done: first.completed || solved, title: `Read “${first.title}”`, detail: 'The first lesson. Answer its questions at the end.', to: `/learn/${first.id}` }] : [],
    { done: solved || jobs.some((j) => j.os === system && j.done), title: 'Solve your first problem', detail: 'On a pretend server inside the app. Nothing real can break.', to: '/problems' },
    ...tabPlaces && room ? [{ done: visited, ...room }] : [],
    {
      done: ai.data?.connected ?? false, title: 'Connect an AI on your computer (optional)',
      detail: ai.data ? (ai.data.connected ? ai.data.message : 'An AI that runs on this computer, using the free app LM Studio. Everything important works without it.') : 'Checking…', to: '/settings',
    },
    { done: !!labs.data?.length, title: 'Add a real lab VM (optional)', detail: 'A virtual machine (VM) is a computer running inside your computer. For later, when you want a real one.', to: '/settings' },
  ]
  if (dismissed || !labs.data || steps.every((s) => s.done)) return null

  return (
    <Block label="Getting started" title={<>Getting started <span className="ml-1 font-sans text-sm font-normal text-muted">{steps.filter((s) => s.done).length} of {steps.length}</span></>}
      aside={<IconButton label="Hide getting started" title="Hide this list. Settings can bring it back."
        onClick={() => { localStorage.setItem(WELCOME_KEY, 'yes'); setDismissed(true) }}><X size={16} /></IconButton>}>
      <ol>
        {steps.map((step, i) => (
          <li key={step.title}>
            <Link to={step.to} className="group grid grid-cols-[1.75rem_minmax(0,1fr)] items-baseline gap-2 py-2 hover:bg-sunk">
              <span className={cn('font-serif text-lg', step.done ? 'text-good' : 'text-muted')}>
                {step.done ? <><Check size={17} strokeWidth={3} aria-hidden className="inline" /><span className="sr-only">Done: </span></> : `${i + 1}.`}
              </span>
              <span>
                <span className={cn('block font-semibold group-hover:underline', step.done && 'text-muted line-through')}>{step.title}</span>
                <span className="block text-sm text-muted">{step.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <PrivacyLink about="storage" className="mt-2">Your work stays on this computer.</PrivacyLink>
    </Block>
  )
}
