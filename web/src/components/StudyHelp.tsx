import { Fragment, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { askPartner, type Study } from '../lib/labContext'
import { useAiReady } from '../lib/models'
import { saidIn, typedIn, type LessonView } from '../lib/lessons'
import { listsOf, wordsOf } from '../lib/prose'
import { formatted } from './Debrief'
import { Article } from './Prose'
import { Button, Modal, cn } from './ui'

/*
 * What helps after answering, and after reading: the lab partner explaining an answer or summing up a round, and a
 * lesson's recap. Each is one quiet button. Those that need a model are there only when one is ready.
 */

/**
 * Sends `text` to the lab partner, which is given the app's own answer and explanation. Under each question it is a
 * `quiet` underlined line, as there are several; after a round it is one button.
 */
export function AskStudy({ text, study, label, quiet, className }: { text: string; study: Study; label: string; quiet?: boolean; className?: string }) {
  const { ready } = useAiReady()
  if (!ready) return null
  // The question's code marks would show as they are in the chat.
  const ask = () => askPartner(text.replaceAll('`', ''), study)
  return quiet
    ? <button type="button" className={cn('link block text-sm', className)} onClick={ask}>{label}</button>
    : <Button type="button" variant="ghost" className={className} onClick={ask}>{label}</Button>
}

/** The lesson in short, from its own text: what each part teaches and the commands it used. No model is needed. */
export function Recap({ lesson, className }: { lesson: LessonView; className?: string }) {
  const [open, setOpen] = useState(false)
  const { state } = useLocation()
  const { ready } = useAiReady()
  return (
    <>
      <Button type="button" size="sm" variant="ghost" className={className} onClick={() => setOpen(true)}>Recap</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Recap" description={lesson.title} wide>
        <ol>
          {lesson.parts.map((part, i) => {
            const words = wordsOf(saidIn(part))
            // The lists that close a part sum it up. A part without them is summed up by its commands.
            const lists = listsOf([...(part.list ?? []), ...(part.then ?? [])])
            const steps = lists.length ? [] : [...typedIn(part), ...(part.walk ?? []).filter((s) => !s.where)]
            return (
              <li key={part.title} className="border-t border-line py-3">
                <Link to={`#part-${i + 1}`} replace state={state} className="link font-semibold" onClick={() => setOpen(false)}>{i + 1}. {part.title}</Link>
                {words.length > 0 && <p className="mt-1 text-sm text-muted">{words.join(', ')}</p>}
                {lists.length > 0 && <Article text={lists} />}
                {steps.length > 0 && (
                  <dl className="mt-2 grid items-baseline gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                    {steps.map((step, n) => (
                      <Fragment key={n}>
                        {/* What wraps is set in, so that it does not read as the next command. */}
                        <dt className="font-mono text-sm break-words whitespace-pre-wrap">
                          {step.command.split('\n').map((line, at) => <span key={at} className="block pl-4 -indent-4">{line}</span>)}
                        </dt>
                        <dd className="text-sm max-sm:mb-2">{formatted(step.note)}</dd>
                      </Fragment>
                    ))}
                  </dl>
                )}
              </li>
            )
          })}
        </ol>
        {ready && (
          <Button type="button" variant="secondary" className="mt-3" onClick={() => { setOpen(false); askPartner(`Sum up the lesson “${lesson.title}” for me.`, { kind: 'recap' }) }}>
            Ask the lab partner to sum it up
          </Button>
        )}
      </Modal>
    </>
  )
}
