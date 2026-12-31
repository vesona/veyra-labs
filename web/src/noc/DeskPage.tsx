import type { ReactNode, Ref } from 'react'
import SectionTabs from '../components/SectionTabs'
import { Title } from '../components/ui'

/** A shift or an incident in progress: the time and what can be done about it in a bar on top, the work under it. */
export default function DeskPage({ time, title, actions, bar, children }:
  { time: string; title: string; actions: ReactNode; /** Takes the keyboard back when a window over the desk closes. */ bar?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl outline-none px-5 pt-4 pb-16 sm:px-8">
      <SectionTabs set="Network" />
      <header ref={bar} tabIndex={-1} className="desk-bar outline-none!">
        <span className="desk-clock"><span className="sr-only">Time </span>{time}</span>
        <Title as="h1" size="lg" className="leading-tight">{title}<span className="block font-sans text-sm font-normal text-muted">Kestrel Freight</span></Title>
        <span className="ml-auto" />
        {actions}
      </header>
      {children}
    </main>
  )
}
