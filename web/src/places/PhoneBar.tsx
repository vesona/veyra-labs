/** The title bar of a screen on the phone, with the way back where there is somewhere to go back to. */
import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { BACK, elsewhere } from './feel'
import '../night/phone.css'

export default function PhoneBar({ title, note, back }: { title: string; note?: ReactNode; back?: { to: string; go: () => void } }) {
  const button = useRef<HTMLButtonElement>(null)
  // Escape, Backspace and the controller's B step back one screen, before they put the phone away.
  useEffect(() => {
    if (!back) return
    const press = (e: KeyboardEvent) => {
      if ((e.key !== 'Escape' && e.key !== 'Backspace') || !button.current?.matches(BACK)) return
      // Not while something is typed, or while the focus is outside the room, as in the lab partner's panel.
      if (elsewhere(e.target) || (e.target instanceof Element && e.target.closest('input, select'))) return
      e.preventDefault()
      e.stopImmediatePropagation()
      back.go()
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
