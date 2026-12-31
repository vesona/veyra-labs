import { asked } from './hintsAsked'
import { here } from '../lib/screen'
import PhoneBar from './PhoneBar'
import PhoneShell, { type PhoneTab } from './PhoneShell'
import { Words } from './Help'
import { keyName, keyOf, padUse, walkNames, roomKeys } from './feel'
import { usePrefs } from '../lib/prefs'
import { Inbox, PartnerScreen, useUnread, type Message } from './Inbox'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SoundControls, ViewControls } from './SoundLevels'
import type { Levels } from './sound'
import { CloseX, Title } from '../components/ui'

export { Notice, type Message } from './Inbox'

/**
 * The job phone, the same in every place: what was asked, hints one at a time, a check of the work, what people send
 * while you work, and the sound where the room has it here. H asks for a hint, C checks, P or Escape puts it away.
 */
export function Phone({ title, ticket = true, task, hints: offered, messages, check, sound, close, people, first = 'ticket', answer, from }: {
  title: string; task: string; hints: string[]; messages: Message[]; check: () => ReactNode; sound?: (next: Levels) => void; close: () => void; people?: ReactNode; first?: PhoneTab
  /** Set while somebody is ringing: P then answers instead of putting the phone away. */
  answer?: () => void
  /** False where the phone stands for the whole place and the title is not the name of a ticket. */
  ticket?: boolean
  /** The conversation to open at, from a notification or a ringing call. */
  from?: string
}) {
  const { prefs } = usePrefs()
  const hints = prefs.placeHints === false ? [] : offered
  const [app, setApp] = useState<PhoneTab>(from ? 'messages' : first)
  const unread = useUnread(messages)
  useEffect(() => {
    here.job = ticket ? title : ''
    return () => { here.job = '' }
  }, [title, ticket])
  const kept = offered.join('\n')
  const [given, setGiven] = useState(() => asked.get(kept) ?? 0)
  useEffect(() => { if (hints.length) asked.set(kept, given) }, [kept, given, hints.length])
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const key = keyOf(e)
      if (key === 'p') (answer ?? close)()
      else if (key === 'h') { setApp('ticket'); setGiven((n) => Math.min(hints.length, n + 1)) }
      else if (key === 'c') { setApp('ticket'); setChecked(true) }
    }
    return roomKeys(press)
  }, [close, answer, hints.length])

  const [up, setUp] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setUp(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  // A new hint, or the result of a check, is brought up under the title bar rather than left behind the buttons.
  const newest = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const at = newest.current
    if (at && (given || checked)) at.closest('.phone-page')?.scrollTo({ top: at.offsetTop - 56, behavior: prefs.reduceMotion ? 'instant' : 'smooth' })
  }, [given, checked]) // eslint-disable-line react-hooks/exhaustive-deps

  const task_ = (
    <>
      <PhoneBar title="Ticket" />
      <div className="phone-block">
        <h3 className="hud-title">{title}</h3>
        <p>{task}</p>
      </div>
      <Words text={`${title} ${task} ${hints.slice(0, given).join(' ')}`} />
      {given > 0 && !checked && <div ref={newest} />}
      {given > 0 && <ol aria-label="Hints" className="flex flex-col gap-2">{hints.slice(0, given).map((h, i) => <li key={h} className="phone-card phone-in"><strong className="text-accent">Hint {i + 1}.</strong> {h}</li>)}</ol>}
      {checked && <div ref={newest} className="flex-none">{check()}</div>}
      <div className="phone-actions">
        {given < hints.length && <button type="button" onClick={() => setGiven(given + 1)} className="phone-button">Hint {given + 1} of {hints.length} <kbd>{keyName('h')}</kbd></button>}
        <button type="button" onClick={() => setChecked(true)} className="phone-button phone-primary">Check my fix <kbd>{keyName('c')}</kbd></button>
      </div>
    </>
  )
  const pages: Partial<Record<PhoneTab, ReactNode>> = {
    ticket: task_,
    messages: <Inbox messages={messages} from={from} shown={app === 'messages'} />,
    partner: <PartnerScreen shown={app === 'partner'} />,
    ...(people ? { call: <><PhoneBar title="Call" />{people}</> } : {}),
    ...(sound ? {
      music: <><PhoneBar title="Music and sound" /><div className="phone-block"><SoundControls change={sound} /></div></>,
      settings: <><PhoneBar title="Settings" /><div className="phone-block"><ViewControls /></div></>,
    } : {}),
  }
  return (
    <>
      {/* The room stays in view; a click beside the phone puts it away. */}
      <div aria-hidden className="absolute inset-0 z-20" onClick={close} />
      <PhoneShell up={up} className="phone-over" title="On call" pages={pages} unread={unread.all > 0} app={app} setApp={setApp} put={{ key: keyName('p'), away: close }} still={prefs.reduceMotion} />
    </>
  )
}

const keys = (): [string, string][] => [[walkNames(), 'Walk'], [keyName('shift'), 'Run, held while walking'], ['Mouse', 'Look (click first)'], [keyName('e'), 'Read, use or talk to what you look at'], ['1 to 4', 'Say something, while talking'], [keyName('p'), 'Work phone'], ['Shift ← →', 'Move the phone, while it is up'], ...(padUse.now ? [] : [[keyName('l'), 'Larger or smaller phone, while it is up'] as [string, string]]), [keyName('h'), 'A hint, on the phone'], [keyName('c'), 'Check your fix, on the phone'], ['Tab', 'Notebook'], [keyName('m'), 'Music on or off'], ['?', 'These keys'], ['Esc', 'Put down what you hold, free the mouse']]

export function KeyHelp({ close }: { close: () => void }) {
  return (
    <section aria-label="Keys" className="absolute top-1/2 left-1/2 w-[min(26rem,92%)] -translate-x-1/2 -translate-y-1/2 border border-line bg-surface p-5">
      <CloseX close={close} className="absolute top-2 right-2" />
      <Title className="mb-3">Keys</Title>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">{keys().map(([key, does]) => <div key={key} className="contents"><dt><kbd>{key}</kbd></dt><dd>{does}</dd></div>)}</dl>
    </section>
  )
}
