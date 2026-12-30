/** The title bar of a screen on the phone, with the way back where there is somewhere to go back to. */
import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { BACK } from './feel'
import '../night/phone.css'

export default function PhoneBar({ title, note, back }: { title: string; note?: ReactNode; back?: { to: string; go: () => void } }) {
  const button = useRef<HTMLButtonElement>(null)
  // Escape, Backspace and the controller's B step back one screen, before they put the phone away.
  useEffect(() => {
    if (!back) return
    const press = (e: KeyboardEvent) => {
      if (e.isComposing || (e.key !== 'Escape' && e.key !== 'Backspace') || !button.current?.matches(BACK)) return
      const at = e.target instanceof HTMLElement ? e.target : undefined
      const field = at?.closest('input, textarea, select')
      // In a field Backspace deletes a letter. An open drawer of the chat closes itself.
      if ((field && e.key === 'Backspace') || at?.closest('.pc-drawer')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      // What is typed there is not kept, so the first Escape only leaves the field.
      if (field) at!.blur()
      else back.go()
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [back])
  return (
    <header className="phone-bar">
      {back && <button ref={button} type="button" onClick={back.go} data-steps-back aria-label={`Back to ${back.to}`} className="phone-back"><ChevronLeft size={18} aria-hidden /></button>}
      <h2>{title}</h2>
      {note && <span className="phone-bar-note">{note}</span>}
    </header>
  )
}
