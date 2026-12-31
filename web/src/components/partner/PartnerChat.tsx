import {
  ActionBarPrimitive, AssistantRuntimeProvider, ComposerPrimitive, MessagePrimitive, ThreadPrimitive, useExternalStoreRuntime,
  type AppendMessage, type ThreadMessageLike,
} from '@assistant-ui/react'
import { ArrowDown, ArrowUp, BookOpen, Check, Copy, RotateCcw, SlidersHorizontal, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { reach, request, useApi, words } from '../../lib/api'
import { readTerminal } from '../../lib/labContext'
import { asksAboutScreen, hasPicture, screenPicture, screenText } from '../../lib/screen'
import { useAiReady, useModels } from '../../lib/models'
import { ModelNeeded } from '../ModelPicker'
import SettingsButton from '../SettingsButton'
import { formatted } from '../Debrief'
import { Hint } from '../disclosure'
import { AiWaiting } from '../Working'
import { Alert, Button } from '../ui'
import { usePrefs } from '../../lib/prefs'
import { askSettings, mayBeSetting } from '../../lib/settings'
import { useSettingChanges } from '../../lib/useSettingChanges'
import SettingChanges from '../SettingChanges'
import type { Explain } from './LabPartner'
import './partner.css'
import { clear, count, put, turn, update, useConversations, type Include, type Msg, type Sent, type Usage } from './conversation'
import { tokenLine, tokensShort } from '../../lib/tokens'
import ThinkingSelect from './ThinkingSelect'

type Context = { server: string; local: boolean; phase: 'none' | 'open' | 'finished'; title: string; ticket: string; hypothesis: string; hints: string[] }

const convert = (m: Msg): ThreadMessageLike => ({
  id: m.id,
  role: m.role,
  content: [{ type: 'text', text: m.text }],
  ...(m.role === 'assistant' ? { status: m.running ? { type: 'running' } : { type: 'complete', reason: 'stop' } } : {}),
})

// Models that turned a picture down, until the page is loaded again.
const refused = new Set<string>()

/** The conversation itself, built on assistant-ui. One is kept per problem, and one for everywhere else. */
export default function PartnerChat({ attemptId, lessonId, page, open, explain, picked, onExplained, onExplainPicked }: {
  attemptId: string | null; lessonId: string | null; page: string; open: boolean; explain: Explain | null; picked: string
  onExplained: () => void; onExplainPicked: () => void
}) {
  // One conversation per problem and per lesson, and one for everywhere else.
  const key = attemptId ?? (lessonId ? `lesson:${lessonId}` : 'general')
  const { threads, include, allowed, running, spent } = useConversations()
  const setInclude = (include: Include) => put({ include })
  const setAllowed = (allowed: string) => put({ allowed })
  const [context, setContext] = useState<Context>()
  const [terminal, setTerminal] = useState('')
  const [failure, setFailure] = useState('')
  const messages = threads[key] ?? []
  const records = include.records ?? true
  const { prefs, set } = usePrefs()
  const ai = useAiReady()
  const model = useModels()?.current
  // Which of the two drawers under the top strip is open.
  const [drawer, setDrawer] = useState<'reading' | 'options'>()
  const { propose } = useSettingChanges()
  // Text put in the box from the screen. A message holding any of it is never read as a wish to change a setting.
  const fromScreen = useRef<string[]>([])
  // Short answers used to be kept by this panel alone.
  useEffect(() => {
    if (include.succinct === undefined) return
    if (include.succinct) set({ aiSuccinct: true })
    setInclude({ ticket: include.ticket, hypothesis: include.hypothesis, terminal: include.terminal, records: include.records })
  }, [include.succinct]) // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => {
    setTerminal(readTerminal())
    void request<Context>(`/api/helper/context${attemptId ? `?attemptId=${attemptId}` : ''}`).then(setContext, () => setContext(undefined))
  }
  useEffect(() => { setFailure(''); if (open) refresh() }, [attemptId, open]) // eslint-disable-line react-hooks/exhaustive-deps
  // A loaded model that has been idle takes a moment to wake, so wake it while the question is being typed.
  useEffect(() => { if (open) void request('/api/ai/warm', 'POST').catch(() => {}) }, [open])

  const remote = !!context && !context.local
  const screenAllowed = !remote || allowed === context!.server

  const send = async (question: string, mode: 'ask' | 'stuck' | 'screen' = 'ask', earlier = messages) => {
    if (mode === 'ask' && asksAboutScreen(question)) mode = 'screen'
    if (turn.stop) return
    if (!ai.ready) { setFailure(ai.reason); return }
    const abort = (turn.stop = new AbortController())
    const thread = key
    const reply = crypto.randomUUID()
    const asked = crypto.randomUUID()
    setFailure('')
    put({ running: thread })
    update(thread, () => [...earlier, { id: asked, role: 'user', text: question, mode },
      { id: reply, role: 'assistant', text: '', running: true }])
    let answer = ''
    // The model given a picture without knowing that it takes one.
    let tried = ''
    try {
      // Only a line the learner wrote now, and nothing else, goes to the model that chooses settings.
      // An answer to "which do you mean?" is read with the line it answers, both typed by the learner.
      const before = messages.at(-1)?.wish
      const wish = before ? `${before}. ${question}` : question
      if (mode === 'ask' && earlier === messages && wish.length <= 200 && !question.includes('\n')
        && (before || mayBeSetting(question)) && !fromScreen.current.some((t) => question.includes(t))) {
        const plan = await askSettings(wish, abort.signal).catch(() => null)
        abort.signal.throwIfAborted()
        if (plan?.changes.length) {
          const settings = await propose(plan)
          answer = plan.changes.map((c) => `${c.name}: ${c.fromText} to ${c.toText}${settings.state[c.id] === 'done' ? '' : ' (waiting for your yes)'}.`).join('\n')
          update(thread, (list) => list.map((m) => (m.id === reply ? { ...m, text: answer, settings } : m)))
          return
        }
        if (plan?.reply) {
          answer = plan.reply
          update(thread, (list) => list.map((m) => (m.id === reply ? { ...m, text: answer, wish } : m)))
          return
        }
      }
      const lines = include.terminal && screenAllowed ? readTerminal() : ''
      setTerminal(lines)
      let sent: Sent | undefined
      if (mode === 'screen') {
        if (!screenAllowed) throw new Error('Your AI server is not on this computer. Allow sending screen text to it first, under Reading.')
        sent = { text: screenText(), picture: '', note: '' }
        if (hasPicture()) {
          const can = await request<{ model: string; known: boolean; vision: boolean }>('/api/ai/capabilities').catch(() => null)
          if (can && ((can.known && !can.vision) || refused.has(can.model))) sent.note = 'The loaded model cannot read pictures, so it only gets the words.'
          else {
            sent.picture = await screenPicture()
            if (!sent.picture) sent.note = 'No picture of the view could be made, so it only gets the words.'
            else if (!can?.known) { tried = can?.model ?? ''; sent.note = 'Your AI server does not say whether this model reads pictures. One was sent, so check the answer against what you see.' }
          }
        }
        const shown = sent
        update(thread, (list) => list.map((m) => (m.id === asked ? { ...m, sent: shown } : m)))
      }
      const response = await reach('/api/helper/chat', {
        method: 'POST', signal: abort.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: mode === 'screen' ? 'ask' : mode, screen: sent?.text, picture: sent?.picture || undefined, question, attemptId, lessonId, page, terminal: lines, ticket: include.ticket, hypothesis: include.hypothesis, records, succinct: prefs.aiSuccinct, keep: prefs.aiHistory,
          appearance: `theme ${prefs.theme}, accent ${prefs.accent}, text size ${prefs.textSize}, pointer ${prefs.pointer}, scrolling ${prefs.scrolling}, motion ${prefs.reduceMotion ? 'reduced' : 'full'}`,
          allowRemote: remote && screenAllowed,
          questions: [...document.querySelectorAll<HTMLElement>('[data-open-question]')].map((q) => q.dataset.openQuestion),
          history: earlier.map((m) => ({ role: m.role, content: m.text })),
          turn: reply,
        }),
      })
      const used = decodeURIComponent(response.headers.get('X-Partner-Used') ?? '').split('\n').filter(Boolean)
      const leftOut = Number(response.headers.get('X-Partner-Left-Out') ?? 0)
      update(thread, (list) => list.map((m) => (m.id === reply ? { ...m, used, leftOut } : m)))
      for await (const piece of words(response)) {
        answer += piece
        const text = answer
        update(thread, (list) => list.map((m) => (m.id === reply ? { ...m, text } : m)))
      }
    } catch (e) {
      if (!abort.signal.aborted && tried && !answer) {
        // The next press sends the words alone, so a model without eyes does not fail every time.
        refused.add(tried)
        setFailure(`Your AI server did not take the question with its picture. Ask again to send the words only. It said: ${(e as Error).message}`)
      } else if (!abort.signal.aborted) setFailure((e as Error).message)
    } finally {
      // A partial answer stays; with no answer at all, the conversation is as it was, so answering again never loses
      // the earlier answer. A new question goes back to the box.
      update(thread, (list) => answer ? list.map((m) => (m.id === reply ? { ...m, running: false } : m)) : messages)
      if (!answer && !abort.signal.aborted && mode === 'ask' && earlier === messages) runtime.thread.composer.setText(question)
      turn.stop = undefined
      put({ running: '' })
      // A stopped answer is left to the count in Settings: its numbers may not have arrived yet.
      if (!abort.signal.aborted) {
        void request<{ turn: Usage | null }>(`/api/ai/usage?turn=${reply}`)
          .then(({ turn: used }) => used && count(thread, reply, used), () => {})
      }
      refresh()
    }
  }

  // Clear takes the chat away here, and the words typed about a problem out of its timeline.
  const forget = async () => {
    setFailure('')
    fromScreen.current = []
    clear(key)
    if (attemptId) await request('/api/helper/forget', 'POST', { attemptId }).catch((e: Error) => setFailure(e.message))
  }

  const runtime = useExternalStoreRuntime<Msg>({
    messages,
    convertMessage: convert,
    isRunning: running === key,
    isSendDisabled: !!running || !ai.ready,
    onNew: async (message: AppendMessage) => {
      const text = message.content.map((part) => (part.type === 'text' ? part.text : '')).join('').trim()
      if (text) await send(text)
    },
    onCancel: async () => turn.stop?.abort(),
    onReload: async () => {
      const last = messages.findLastIndex((m) => m.role === 'user')
      const asked = messages[last]
      if (asked) await send(asked.text, asked.mode === 'stuck' || asked.mode === 'screen' ? asked.mode : 'ask', messages.slice(0, last))
    },
  })

  const input = useRef<HTMLTextAreaElement>(null)
  // Highlighted text goes into the box, after anything already typed. Nothing is sent until the learner sends it.
  useEffect(() => {
    if (!explain) return
    onExplained()
    fromScreen.current.push(...explain.text.split('\n').map((line) => line.trim()).filter((line) => line.length > 2))
    const typed = runtime.thread.composer.getState().text.trimEnd()
    runtime.thread.composer.setText(`${typed ? `${typed}\n` : ''}${explain.text}\n`.slice(0, 2000))
    // Not cancelled on rerun: clearing the request above reruns this at once.
    setTimeout(() => {
      const box = input.current
      if (!box) return
      box.focus({ preventScroll: true })
      box.setSelectionRange(box.value.length, box.value.length)
      box.scrollTop = box.scrollHeight
    }, 320)
  }, [explain]) // eslint-disable-line react-hooks/exhaustive-deps

  // Put the keyboard in the box once the panel has arrived.
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      // In a desktop window it takes the keyboard only if the window already has it, as the terminal does.
      const frame = input.current?.closest('[data-window]')
      if (!frame || frame.contains(document.activeElement)) input.current?.focus({ preventScroll: true })
    }, 300)
    return () => clearTimeout(timer)
  }, [open])

  const inProblem = context && context.phase !== 'none'
  const reading = [
    lessonId && 'this lesson',
    inProblem && include.ticket && 'the ticket',
    inProblem && include.hypothesis && context.hypothesis && 'your hypothesis',
    include.terminal && screenAllowed && terminal && `the last ${terminal.split('\n').length} terminal lines`,
    records && screenAllowed && 'app records as needed',
    screenAllowed && hasPicture() && 'a picture of the view when you ask what is on your screen',
  ].filter(Boolean)
  const needsHypothesis = context?.phase === 'open' && !context.hypothesis
  // The newest answer says how many earlier messages did not go with its question.
  const leftOut = messages.findLast((m) => m.role === 'assistant')?.leftOut ?? 0
  const toggle = (which: 'reading' | 'options') => setDrawer(drawer === which ? undefined : which)
  // Escape closes the open drawer first, also from the button that opened it.
  const shut = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || !drawer) return
    e.stopPropagation()
    setDrawer(undefined)
  }
  const stuck = () => void send('I’m stuck.', 'stuck')
  const lookAtScreen = () => void send('What’s on my screen?', 'screen')

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="pc-strip partner-row" onKeyDown={shut} style={{ '--row': 1 } as React.CSSProperties}>
        <p className="pc-model" title={ai.ready ? model : ai.reason}>
          <span className="pc-dot" data-ready={ai.ready || undefined} aria-hidden />
          <span className="truncate">{ai.ready ? model || 'AI model' : 'No model ready'}</span>
        </p>
        <div className="flex gap-1">
          <button type="button" className="pc-tool" aria-expanded={drawer === 'reading'} onClick={() => toggle('reading')}
            title={reading.length ? `Reading ${reading.join(', ')}` : 'Reading only what you type'}>
            <BookOpen size={14} aria-hidden /> What it reads
          </button>
          <button type="button" className="pc-tool" aria-expanded={drawer === 'options'} onClick={() => toggle('options')}>
            <SlidersHorizontal size={14} aria-hidden /> Options
          </button>
        </div>
      </div>
      {drawer === 'reading' && (
        <div className="pc-drawer" onKeyDown={shut}>
          <p className="font-semibold">{reading.length ? `Reading ${reading.join(', ')}` : 'Reading only what you type'}</p>
          {inProblem && (
            <>
              <Switch label="Ticket and hints you have seen" on={include.ticket} set={(ticket) => setInclude({ ...include, ticket })}
                preview={[context.ticket, ...context.hints].join('\n')} />
              <Switch label="Your hypothesis" on={include.hypothesis} set={(hypothesis) => setInclude({ ...include, hypothesis })}
                preview={context.hypothesis || 'Not written yet.'} />
            </>
          )}
          <Switch label="Terminal, last 40 lines" on={include.terminal} set={(on) => { setInclude({ ...include, terminal: on }); setTerminal(readTerminal()) }}
            preview={terminal || 'No terminal open.'} />
          <label className="flex items-start gap-2 font-semibold"><input type="checkbox" className="mt-0.5 shrink-0" checked={records} onChange={(e) => setInclude({ ...include, records: e.target.checked })} />Your progress, problems, VMs, activity and settings</label>
          <p className="text-muted">Only what a question is about is looked up, and each answer lists it. API keys are never read.</p>
          <p className="text-muted">
            Sent to {context?.server ?? 'your AI server'} only when you ask. Things that look like passwords or keys are blanked first, but check before sending.
            {context?.phase === 'open' && ' The answer to this problem is not included.'}
          </p>
        </div>
      )}
      {drawer === 'options' && (
        <div className="pc-drawer" onKeyDown={shut}>
          <div className="flex items-center">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={prefs.aiSuccinct} onChange={(e) => set({ aiSuccinct: e.target.checked })} />
              Short answers
            </label>
            <Hint about="short answers">Brief, to-the-point answers that use fewer tokens.</Hint>
          </div>
          <Thinking model={model ?? ''} />
          {spent?.[key] && <p className="text-muted">{tokenLine('This chat', spent[key], spent[key].answers)}</p>}
          {messages.length > 0 && !running && (
            <div><Button size="sm" variant="secondary" onClick={() => { setDrawer(undefined); void forget() }}>Clear this chat</Button></div>
          )}
          <SettingsButton to="/settings/all#lab-partner-and-ai" what="the lab partner" />
        </div>
      )}
      {remote && (
        <label className="pc-allow">
          <input type="checkbox" className="mt-0.5 shrink-0" checked={screenAllowed} onChange={(e) => setAllowed(e.target.checked ? context.server : '')} />
          <span>Your AI server is not on this computer. Allow sending terminal text, app records and what is on your screen to {context.server}.</span>
        </label>
      )}

      <ThreadPrimitive.Root className="pc partner-row" style={{ '--row': 2 } as React.CSSProperties}>
        <ThreadPrimitive.Viewport className="pc-scroll">
          {messages.length === 0 && (
            <div className="pc-start">
              <h3>Ask about what is in front of you</h3>
              <p>{context?.phase === 'open' ? 'I help you think it through, and leave finding the cause to you.' : 'Highlight a command, an error or a log line and choose Ask about this.'}</p>
              <button type="button" disabled={!!running || !ai.ready} onClick={lookAtScreen}>What’s on my screen?</button>
              <button type="button" disabled={!!running || needsHypothesis || !ai.ready} onClick={stuck}>I’m stuck</button>
              {needsHypothesis && <p>Save a hypothesis first to say you are stuck.</p>}
            </div>
          )}
          <ThreadPrimitive.Messages>
            {({ message }) => {
              const at = messages.findIndex((m) => m.id === message.id)
              const found = messages[at]
              return (
                <>
                  {/* The question and answer at the end are not earlier messages of themselves. */}
                  {leftOut > 0 && at === leftOut && <p className="pc-cut">Messages above are no longer sent</p>}
                  {message.role === 'user' ? <Asked sent={found?.sent} />
                    : !found?.settings ? <Answered used={found?.used} />
                    : (
                      <div className="pc-answer appear" aria-live="polite">
                        <div className="pc-head"><p>Partner</p></div>
                        <div className="pc-text">
                          <SettingChanges proposal={found.settings} onChange={(settings) => update(key, (list) => list.map((m) => (m.id === found.id ? { ...m, settings } : m)))} />
                        </div>
                      </div>
                    )}
                </>
              )
            }}
          </ThreadPrimitive.Messages>
          <ThreadPrimitive.ScrollToBottom aria-label="Newest" className="sticky bottom-0 ml-auto grid h-8 w-8 cursor-pointer place-items-center border border-rule bg-surface disabled:invisible">
            <ArrowDown size={16} aria-hidden />
          </ThreadPrimitive.ScrollToBottom>
        </ThreadPrimitive.Viewport>

        <div className="pc-foot">
          <Alert>{failure}</Alert>
          {picked && (
            <div className="appear mb-2 flex items-center gap-2 text-sm">
              <code className="min-w-0 flex-1 truncate bg-sunk px-2 py-1">{picked}</code>
              <Button size="sm" variant="secondary" onClick={onExplainPicked}>Add to message</Button>
            </div>
          )}
          <div className="mb-2 empty:hidden"><ModelNeeded placement="above" /></div>
          <ComposerPrimitive.Root className="pc-box">
            <ComposerPrimitive.Input ref={input} rows={1} maxRows={6} maxLength={2000} autoFocus={false} placeholder="Ask your lab partner" aria-label="Ask your lab partner" />
            <div className="pc-actions">
              {messages.length > 0 && (
                <>
                  <button type="button" className="pc-tool" disabled={!!running || needsHypothesis || !ai.ready} title={needsHypothesis ? 'Save a hypothesis first' : undefined} onClick={stuck}>I’m stuck</button>
                  <button type="button" className="pc-tool" disabled={!!running || !ai.ready} title="What’s on my screen?" onClick={lookAtScreen}>My screen</button>
                </>
              )}
              {prefs.aiSuccinct && <span className="text-xs text-muted">Short answers</span>}
              <span className="ml-auto" />
              {running === key ? (
                <ComposerPrimitive.Cancel asChild><Button size="sm" variant="secondary" aria-label="Stop" title="Stop"><Square size={13} aria-hidden /></Button></ComposerPrimitive.Cancel>
              ) : (
                <ComposerPrimitive.Send asChild><Button size="sm" aria-label="Send" title="Send (Enter)"><ArrowUp size={16} aria-hidden /></Button></ComposerPrimitive.Send>
              )}
            </div>
          </ComposerPrimitive.Root>
          <p className="pc-note">
            <span>AI answers can be wrong.</span>
            {spent?.[key] && <span title={tokenLine('This chat', spent[key], spent[key].answers)}>{tokensShort(spent[key], spent[key].answers)}</span>}
          </p>
        </div>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  )
}

/** The same choice as in Settings, saved as soon as it is made. */
function Thinking({ model }: { model: string }) {
  const saved = useApi<{ thinking: string }>('/api/ai/settings')
  const [failure, setFailure] = useState('')
  if (!saved.data) return null
  const choose = async (thinking: string) => {
    setFailure('')
    try {
      await request('/api/settings/apply', 'POST', { changes: { aiThinking: thinking }, confirmed: false })
      saved.setData({ ...saved.data!, thinking })
    } catch (e) {
      setFailure((e as Error).message)
    }
  }
  return (
    <>
      <ThinkingSelect id="partner-thinking" key={model} model={model} value={saved.data.thinking} onChange={(v) => void choose(v)} />
      <Alert>{failure}</Alert>
    </>
  )
}

function Switch({ label, on, set, preview }: { label: string; on: boolean; set: (on: boolean) => void; preview: string }) {
  return (
    <div>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />{label}</label>
      {on && <pre className="mt-1 max-h-20 overflow-auto bg-sunk p-2 font-mono text-xs whitespace-pre-wrap">{preview}</pre>}
    </div>
  )
}

function Asked({ sent }: { sent?: Sent }) {
  return (
    <MessagePrimitive.Root className="pc-asked appear">
      <p className="sr-only">You</p>
      <p className="whitespace-pre-wrap"><MessagePrimitive.Parts>{({ part }) => (part.type === 'text' ? part.text : null)}</MessagePrimitive.Parts></p>
      {sent && (
        <details className="mt-1 text-sm text-muted">
          <summary className="cursor-pointer">Sent with it: {sent.text.split('\n').length} lines from your screen{sent.picture && ' and a picture'}</summary>
          <pre tabIndex={0} className="mt-1 max-h-32 overflow-auto bg-sunk p-2 font-mono text-xs whitespace-pre-wrap">{sent.text || 'No words on the screen.'}</pre>
        </details>
      )}
      {sent?.picture && <img src={sent.picture} alt="The picture of the view that was sent" className="mt-1 w-40 border border-line" />}
      {sent?.note && <p className="text-sm text-muted">{sent.note}</p>}
    </MessagePrimitive.Root>
  )
}

function Answered({ used }: { used?: string[] }) {
  return (
    <MessagePrimitive.Root className="pc-answer appear" aria-live="polite">
      <div className="pc-head">
        <p>Partner</p>
        <ActionBarPrimitive.Root hideWhenRunning className="flex">
          <ActionBarPrimitive.Copy className="pc-icon group/copy" aria-label="Copy answer" title="Copy answer">
            <Copy size={14} aria-hidden className="group-data-[copied]/copy:hidden" /><Check size={14} aria-hidden className="pop hidden group-data-[copied]/copy:block" />
          </ActionBarPrimitive.Copy>
          <ActionBarPrimitive.Reload className="pc-icon disabled:hidden" aria-label="Answer again" title="Answer again">
            <RotateCcw size={14} aria-hidden />
          </ActionBarPrimitive.Reload>
        </ActionBarPrimitive.Root>
      </div>
      <div className="pc-text reading-face whitespace-pre-wrap">
        <MessagePrimitive.Parts>
          {({ part }) => part.type !== 'text' ? null : part.text ? formatted(part.text)
            : <AiWaiting size={18}>Thinking…</AiWaiting>}
        </MessagePrimitive.Parts>
      </div>
      {!!used?.length && (
        <details className="pc-used">
          <summary>Looked up {used.length === 1 ? '1 thing' : `${used.length} things`}</summary>
          <p>{used.join(' · ')}</p>
        </details>
      )}
    </MessagePrimitive.Root>
  )
}
