import { useEffect, type ReactNode } from 'react'
import { cn } from './ui'

const star = 'M0-10C1-3.2 3.2-1 10 0C3.2 1 1 3.2 0 10C-1 3.2-3.2 1-10 0C-3.2-1-1-3.2 0-10Z'
const Star = ({ className }: { className: string }) => (
  <svg viewBox="-10 -10 20 20" fill="currentColor" aria-hidden className={cn('absolute', className)}><path d={star} /></svg>
)

/**
 * Work in progress: a star that turns and breathes, with a smaller one twinkling beside it. Still when motion is
 * reduced. Each star is a picture of its own, so the graphics card turns it and the page is not drawn again.
 */
export default function Working({ size = 16, label }: { size?: number; label?: string }) {
  return (
    <span style={{ width: size, height: size }} className="relative inline-block shrink-0 align-[-0.15em]"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <Star className="working-star bottom-[4%] left-0 h-[83%] w-[83%]" />
      <Star className="working-spark top-[2%] right-[2%] h-[38%] w-[38%]" />
    </span>
  )
}

/**
 * Shown while a model prepares an answer, until its first words arrive. The words are read out once, wherever it stands:
 * a screen reader does not notice text that changes inside a button.
 */
export function AiWaiting({ children, size = 16, className }: { children: ReactNode; size?: number; className?: string }) {
  const said = typeof children === 'string' ? children : ''
  useEffect(() => {
    const region = document.getElementById('ai-waiting')
    if (!region || !said) return
    region.textContent = said
    return () => { region.textContent = '' }
  }, [said])
  return <span className={cn('inline-flex items-center gap-2', className)}><span className="flex text-accent [button_&]:text-current"><Working size={size} /></span>{children}</span>
}
