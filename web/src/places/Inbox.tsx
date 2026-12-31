/** The messages of a job, the same conversations whether they are read on the phone or on the computer. */
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { ChevronRight } from 'lucide-react'
import PhoneBar from './PhoneBar'

const PartnerChat = lazy(() => import('../components/partner/PartnerChat'))

/** One thing on the phone, oldest first: from somebody, or with `mine` the player's own words to them. */
export type Message = { from: string; text: string; mine?: boolean; note?: string; replies?: { text: string; pick: () => void }[] }

/** A new message: who and how it starts. It goes by itself, and opening it shows the conversation. */
export function Notice({ from, text, open }: { from: string; text: string; open: () => void }) {
  const [gone, setGone] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setGone(true), 8000)
    return () => clearTimeout(timer)
  }, [])
  return gone ? null : (
    <button type="button" role="status" onClick={open} className="[body:has([data-slow-notice])_&]:bottom-16 night-hud appear absolute right-4 bottom-4 z-10 max-w-80 cursor-pointer border-l-3 border-accent bg-surface/95 px-3 py-2 text-left text-sm">
      <strong className="block">{from}</strong><span className="line-clamp-1">{text}</span>
    </button>
  )
}

/** One conversation: everything said both ways. An answer to the player shows after a moment, as if typed. */
function Thread({ who, lines, back }: { who: string; lines: Message[]; back: () => void }) {
  const [shown, setShown] = useState(lines.length)
  useEffect(() => {
    if (shown >= lines.length) return
    const timer = setTimeout(() => setShown(shown + 1), lines[shown].mine ? 0 : 1200)
    return () => clearTimeout(timer)
  }, [shown, lines])
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [shown])
  return (
    <>
      <PhoneBar title={who} back={{ to: 'messages', go: back }} />
      <ul aria-label={`Conversation with ${who}`} className="flex flex-col gap-2.5">{lines.slice(0, shown).map((m, i) => (
        <li key={i} className={m.mine ? 'phone-say phone-say-mine' : 'phone-say'}>
          {m.note && <span className="block text-xs text-muted">{m.note}</span>}{m.mine && <span className="sr-only">You: </span>}{m.text}
          {m.replies?.map((r) => <button key={r.text} type="button" onClick={r.pick} className="phone-button mt-2 w-full">{r.text}</button>)}
        </li>
      ))}</ul>
      {shown < lines.length && <p className="text-muted">{who} is typing…</p>}
      <div ref={end} />
    </>
  )
}

// How many of each person's messages have been read, kept while the tab is open and shared by every screen.
const KEY = 'veyralabs.places.read'
let read: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, number> } catch { return {} } })()
const watching = new Set<() => void>()
const watch = (tell: () => void) => { watching.add(tell); return () => { watching.delete(tell) } }
const mark = (who: string, count: number) => {
  if (read[who] === count) return
  read = { ...read, [who]: count }
  sessionStorage.setItem(KEY, JSON.stringify(read))
  for (const tell of watching) tell()
}

/** How many messages from one person, or from everybody, have not been read. */
export function useUnread(messages: Message[]) {
  const seen = useSyncExternalStore(watch, () => read)
  const count = (who: string) => messages.filter((m) => m.from === who && !m.mine).length
  const of = (who: string) => Math.max(0, count(who) - (seen[who] ?? 0))
  return { of, all: [...new Set(messages.map((m) => m.from))].reduce((sum, who) => sum + of(who), 0) }
}

/**
 * The lab partner's app on the phone, marked as the AI helper so that nobody takes it for a person in the story. The
 * computers have it as an app of their own too (screens/os/Shell.tsx). The chat loads when first looked at.
 */
export function PartnerScreen({ attemptId = null, shown }: { attemptId?: string | null; shown: boolean }) {
  const [opened, setOpened] = useState(shown)
  if (shown && !opened) setOpened(true)
  return (
    <div data-own-keys className="flex min-h-0 grow flex-col gap-2">
      <PhoneBar title="Lab partner" note="AI helper" />
      <div className="phone-chat">
        {opened && (
          <Suspense fallback={<p className="p-3 text-muted">Loading…</p>}>
            <PartnerChat attemptId={attemptId} lessonId={null} page="main" open={shown} explain={null} picked="" onExplained={() => {}} onExplainPicked={() => {}} />
          </Suspense>
        )}
      </div>
    </div>
  )
}

/** The list of conversations with the people of the job, newest first, and the one that is open. */
export function Inbox({ messages, from, shown = true }: { messages: Message[]; from?: string; shown?: boolean }) {
  const [who, setWho] = useState(from)
  useEffect(() => { if (from) setWho(from) }, [from])
  const unread = useUnread(messages)
  const count = messages.filter((m) => m.from === who && !m.mine).length
  useEffect(() => { if (shown && who) mark(who, count) }, [shown, who, count])
  const list = () => setWho(undefined)
  if (who) return <Thread who={who} lines={messages.filter((m) => m.from === who)} back={list} />
  // Newest conversation first.
  const threads = [...new Set([...messages].reverse().map((m) => m.from))]
  const row = (name: string, preview: string, fresh: number) => (
    <li key={name}><button type="button" onClick={() => setWho(name)} className="phone-row">
      <span aria-hidden className="phone-face">{name[0].toUpperCase()}</span>
      <span className="min-w-0 grow">
        <strong className="block">{name}</strong>
        <span className="line-clamp-2 text-muted">{preview}</span>
      </span>
      {fresh > 0 && <span className="shrink-0 rounded-full bg-accent px-1.5 text-xs whitespace-nowrap text-on-accent">{fresh} new</span>}
      <ChevronRight size={16} aria-hidden className="shrink-0 text-muted" />
    </button></li>
  )
  return (
    <>
      <PhoneBar title="Messages" />
      <ul className="phone-list">
        {threads.map((t) => {
          const last = messages.findLast((m) => m.from === t)!
          return row(t, `${last.mine ? 'You: ' : ''}${last.text}`, unread.of(t))
        })}
      </ul>
      {threads.length === 0 && <p className="text-muted">No messages from anyone yet.</p>}
    </>
  )
}
