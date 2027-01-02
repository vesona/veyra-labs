import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, cn } from './ui'

/** The clipboard can be refused, or missing when the app is opened over plain http from another computer. */
async function write(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = Object.assign(document.createElement('textarea'), { value: text })
    // Beside the button that was pressed, so a dialog's focus trap does not take the selection away.
    const host = document.activeElement?.parentElement ?? document.body
    field.style.cssText = 'position:fixed;opacity:0'
    host.append(field)
    field.select()
    const done = document.execCommand('copy')
    field.remove()
    return done
  }
}

/** Copies something and shows that it did, since the clipboard itself gives no sign. `what` names it. */
export default function CopyButton({ text, what = 'command', label }: { text: string; what?: string; /** Says Copy beside its mark. */ label?: boolean | string }) {
  const [state, setState] = useState<'copied' | 'failed'>()
  useEffect(() => {
    if (!state) return
    const timer = setTimeout(() => setState(undefined), 1800)
    return () => clearTimeout(timer)
  }, [state])

  const copy = () => void write(text).then((done) => setState(done ? 'copied' : 'failed'))
  return (
    <Button type="button" size="sm" variant="ghost" className={cn('shrink-0', label ? 'px-2' : 'h-6 px-1')} aria-label={`Copy ${what}`} title={`Copy ${what}`} onClick={copy}>
      {state === 'copied' ? <><Check size={14} strokeWidth={3} aria-hidden className="pop text-good" /><span className="text-good">Copied</span></>
        : state === 'failed' ? <span className="text-bad">Could not copy</span>
        : <><Copy size={14} aria-hidden />{label === true ? 'Copy' : label}</>}
      <span role="status" className="sr-only">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : ''}</span>
    </Button>
  )
}
