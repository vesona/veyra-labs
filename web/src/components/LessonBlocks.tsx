import { useState, type ReactNode } from 'react'
import { formatted } from './Debrief'
import { Button, Note, cn } from './ui'

/*
 * The blocks a lesson is made of besides its text: command, output, question, drawing and model. Each comes from here,
 * so they share one width and one spacing and no lesson can differ. The look is in lesson.css.
 */

/** A block of code or output, with its name and what can be done with it in a bar. */
export function Code({ name, actions, children }: { name: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="code">
      <div className="code-bar"><span>{name}</span><span className="flex min-w-0 items-center gap-1">{actions}</span></div>
      {children}
    </div>
  )
}

/** The moment to guess, before what a command does is shown. */
export function Ask({ question, show, onShow }: { question: string; show: string; onShow: () => void }) {
  return (
    <p className="code-ask">
      <span>{question}</span>
      <Button size="sm" variant="secondary" onClick={onShow}>{show}</Button>
    </p>
  )
}

/** A question's hint, shut until it is asked for. */
export function Hint({ text }: { text: string }) {
  const [shown, setShown] = useState(false)
  return shown ? <Note tone="accent" className="appear reading mt-2" role="status">{formatted(text)}</Note>
    : <Button type="button" size="sm" variant="ghost" className="mt-1 -ml-2.5 px-2.5 text-muted" onClick={() => setShown(true)}>Show a hint</Button>
}

/** What a drawing or a model stands in: as wide as a command block, and as far from what is around it. */
export function LessonBlock({ as: Tag = 'div', className, children }: { as?: 'div' | 'figure'; className?: string; children: ReactNode }) {
  return <Tag className={cn('lesson-block', className)}>{children}</Tag>
}
