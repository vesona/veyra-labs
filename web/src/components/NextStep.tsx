import { Link } from 'react-router'
import { useApi, type Dashboard, type Exercise, type PathStep } from '../lib/api'
import { Button, Difficulty } from './ui'

export const stepLink = (step: PathStep) =>
  step.kind === 'lesson' ? `/learn/${step.id}` : step.kind === 'review' ? '/problems?view=questions' : step.kind === 'exam' ? '/#mock-exams' : `/problems?start=${step.id}`
export const stepAction = (step: PathStep) => step.kind === 'lesson' ? 'Read the lesson' : step.kind === 'review' ? 'Answer them' : step.kind === 'exam' ? 'See the mock exams' : step.id.startsWith('rhcsa-') ? 'Take this task' : 'Take this ticket'

/**
 * Work leads and reading stands beside it. The path names a lesson and a problem that uses it: once somebody has done
 * a problem, the next one goes first and its lesson is the button after it. A first-day beginner reads first, a problem
 * that needs a VM may not be playable, and the RHCSA plan has an order of its own, so those stay as they are.
 */
export function leading(path: Dashboard['path'] | undefined, practiced: boolean) {
  const step = path?.step, instead = path?.instead ?? undefined
  const both = step?.kind === 'lesson' && instead?.kind === 'problem'
  const swap = both && practiced && !instead.needs && !instead.id.startsWith('rhcsa-')
  return swap ? { step: instead, instead: step, both } : { step, instead, both }
}

/** Under a result: the one thing to do next, so a finished problem is never a dead end. */
export default function NextStepAfter({ current }: { current: string }) {
  const { data } = useApi<Dashboard>('/api/dashboard')
  const { step, instead } = leading(data?.path, true)
  // The problem just worked on has its own buttons to run it again.
  if (!step || (step.kind === 'problem' && step.id === current)) return null
  return (
    <section aria-label="Next step" className="note mt-6 [--note:var(--accent)]">
      <p className="label text-accent">Next step</p>
      <p className="mt-1 font-serif text-lg leading-snug font-semibold">{step.title}</p>
      <p className="mb-2 text-sm text-muted">{step.why}</p>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button asChild size="sm"><Link to={stepLink(step)}>{stepAction(step)}</Link></Button>
        {step.kind === 'problem' && instead?.kind === 'lesson' && <Link to={stepLink(instead)} className="link text-sm">Read the lesson first</Link>}
      </span>
    </section>
  )
}

export function StepDetails({ exercise }: { exercise: Exercise }) {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 text-sm text-muted">
      <span>{exercise.category}</span><Difficulty level={exercise.difficulty} />
    </p>
  )
}
