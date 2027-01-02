import {
  ActionBarPrimitive, AssistantRuntimeProvider, ComposerPrimitive, MessagePrimitive, ThreadPrimitive, useExternalStoreRuntime,
  type AppendMessage, type ThreadMessageLike,
} from '@assistant-ui/react'
import { ArrowDown, ArrowUp, BookOpen, Check, Cloud, Copy, ImagePlus, MessageCircleQuestion, MonitorSmartphone, Plus, RotateCcw, Square, Trash2, X, Zap } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { reach, request, useApi, words } from '../../lib/api'
import { readTerminal, type Study } from '../../lib/labContext'
import { asksAboutScreen, hasPicture, readPicture, screenPicture, screenText } from '../../lib/screen'
import { shortModelName, useAiReady, useModels } from '../../lib/models'
import AiModeBadge from '../AiModeBadge'
import ModelPicker from '../ModelPicker'
import { formatted } from '../Debrief'
import { AiWaiting } from '../Working'
import { Menu } from '../NavMenu'
import { Alert, Button, CloseX } from '../ui'
import { usePrefs } from '../../lib/prefs'
import { askSettings, mayBeSetting } from '../../lib/settings'
import { useSettingChanges } from '../../lib/useSettingChanges'
import SettingChanges from '../SettingChanges'
import type { Explain } from './LabPartner'
import './partner.css'
import { Link } from 'react-router'
import { sharingWith, useSharing } from '../../lib/aiSharing'
import { SharingQuestion, SharingSwitch } from '../AiSharing'
import { clear, count, put, turn, update, useConversations, type Include, type Msg, type Sent, type Usage } from './conversation'
import { tokenLine } from '../../lib/tokens'
import ThinkingSelect from './ThinkingSelect'

type Context = { server: string; local: boolean; phase: 'none' | 'open' | 'finished'; title: string; ticket: string; hypothesis: string; hints: string[]; guessFirst: boolean }

const convert = (m: Msg): ThreadMessageLike => ({
  id: m.id,
  role: m.role,
  content: [{ type: 'text', text: m.text }],
  ...(m.role === 'assistant' ? { status: m.running ? { type: 'running' } : { type: 'complete', reason: 'stop' } } : {}),
})

// Models that turned a picture down, until the page is loaded again.
const refused = new Set<string>()

type Reads = { model: string; known: boolean; vision: boolean }
const capabilities = () => request<Reads>('/api/ai/capabilities').catch(() => null)
// A server that does not say, as Unsloth does not, gets to try once.
const cannotRead = (can: Reads) => (can.known && !can.vision) || refused.has(can.model)

/** The conversation itself, built on assistant-ui. One is kept per problem, and one for everywhere else. */
export default function PartnerChat({ attemptId, lessonId, page, open, explain, picked, onExplained, onExplainPicked, headerSlot }: {
  attemptId: string | null; lessonId: string | null; page: string; open: boolean; explain: Explain | null; picked: string
  onExplained: () => void; onExplainPicked: () => void
  /** Where Clear goes, in the title bar, away from Close and Send. Without one it sits above the chat. */
  headerSlot?: HTMLElement | null
}) {
  // One conversation per problem and per lesson, and one for everywhere else.
  const key = attemptId ?? (lessonId ? `lesson:${lessonId}` : 'general')
  const { threads, include, running, spent } = useConversations()
  const setInclude = (include: Include) => put({ include })
  const [context, setContext] = useState<Context>()
  const [terminal, setTerminal] = useState('')
  const [failure, setFailure] = useState('')
  const messages = threads[key] ?? []
  const records = include.records ?? true
  const { prefs, set } = usePrefs()
  const ai = useAiReady()
  const models = useModels()
  const model = models?.current
  // Whether the list of what goes with a question is open above the box.
  const [showReading, setShowReading] = useState(false)
  const { propose } = useSettingChanges()
  // Text put in the box from the screen. A message holding any of it is never read as a wish to change a setting.
  const fromScreen = useRef<string[]>([])
  // A picture pasted or chosen, waiting in the box for its question.
  const [picture, setPicture] = useState('')
  const chooser = useRef<HTMLInputElement>(null)
  useEffect(() => setPicture(''), [key])
  const addPicture = async (file: Blob) => {
    setFailure('')
    try {
      setPicture(await readPicture(file))
      const can = await capabilities()
      if (can && cannotRead(can)) setFailure('The loaded model cannot read pictures. Load one that can, or remove the picture.')
    } catch (e) {
      setFailure((e as Error).message)
    }
  }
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
  const sharing = useSharing(context?.server)
  const screenAllowed = !remote || sharing === true
  // A first question to a server elsewhere waits here until the learner has said what may go with it.
  const [held, setHeld] = useState<{ question: string; mode: 'ask' | 'stuck' | 'screen'; earlier: Msg[]; added: string; study?: Study }>()
  useEffect(() => setHeld(undefined), [key])

  const send = async (question: string, mode: 'ask' | 'stuck' | 'screen' = 'ask', earlier = messages, added = '', study?: Study) => {
    if (mode === 'ask' && !added && !study && asksAboutScreen(question)) mode = 'screen'
    // Read from the store, as an answer given a moment ago is not in this render yet.
    const screenAllowed = !remote || sharingWith(context!.server) === true
    // A picture they added goes with the questions after it too, until the chat is cleared.
    const carried = added || (mode === 'ask' && !study && screenAllowed ? earlier.findLast((m) => m.sent?.added)?.sent?.picture : '') || ''
    if (turn.stop) return
    if (!ai.ready) { setFailure(ai.reason); return }
    if (remote && sharingWith(context!.server) === undefined) {
      setHeld({ question, mode, earlier, added, study })
      // The typed words stay in the box meanwhile.
      if (mode === 'ask' && !study && earlier === messages) setTimeout(() => { runtime.thread.composer.setText(question); if (added) setPicture(added) })
      return
    }
    setHeld(undefined)
    const abort = (turn.stop = new AbortController())
    const thread = key
    const reply = crypto.randomUUID()
    const asked = crypto.randomUUID()
    setFailure('')
    put({ running: thread })
    update(thread, () => [...earlier, { id: asked, role: 'user', text: question, mode, study },
      { id: reply, role: 'assistant', text: '', running: true }])
    let answer = ''
    // The model given a picture without knowing that it takes one.
    let tried = ''
    try {
      // Only a line the learner wrote now, and nothing else, goes to the model that chooses settings.
      // An answer to "which do you mean?" is read with the line it answers, both typed by the learner.
      const before = messages.at(-1)?.wish
      const wish = before ? `${before}. ${question}` : question
      if (mode === 'ask' && !carried && !study && earlier === messages && wish.length <= 200 && !question.includes('\n')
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
        if (!screenAllowed) throw new Error('You chose not to send your screen to this AI. The cloud button by the model name changes that.')
        sent = { text: screenText(), picture: '', note: '' }
        if (hasPicture()) {
          const can = await capabilities()
          if (can && cannotRead(can)) sent.note = 'The loaded model cannot read pictures, so it only gets the words.'
          else {
            sent.picture = await screenPicture()
            if (!sent.picture) sent.note = 'No picture of the view could be made, so it only gets the words.'
            else if (!can?.known) { tried = can?.model ?? ''; sent.note = 'Your AI server does not say whether this model reads pictures. One was sent, so check the answer against what you see.' }
          }
        }
        const shown = sent
        update(thread, (list) => list.map((m) => (m.id === asked ? { ...m, sent: shown } : m)))
      } else if (carried) {
        if (!screenAllowed) throw new Error('You chose not to send pictures to this AI. The cloud button by the model name changes that.')
        const can = await capabilities()
        if (can && cannotRead(can)) {
          // One just added stays in the box. An older one is left behind, so that the chat goes on.
          if (added) throw new Error('The loaded model cannot read pictures. Load one that can, or remove the picture.')
        } else {
          if (!can?.known) tried = can?.model ?? ''
          sent = { text: '', picture: carried, note: '', added: true }
          if (added) {
            const note = can?.known ? '' : 'Your AI server does not say whether this model reads pictures, so check the answer against it. '
            const shown = { ...sent, note: `${note}The picture goes with your next questions too, until you clear the chat.` }
            update(thread, (list) => list.map((m) => (m.id === asked ? { ...m, sent: shown } : m)))
          }
        }
      }
      const response = await reach('/api/helper/chat', {
        method: 'POST', signal: abort.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: mode === 'screen' ? 'ask' : mode, screen: sent?.added ? undefined : sent?.text, picture: sent?.picture || undefined, added: sent?.added, question, attemptId, lessonId, page, terminal: lines, ticket: include.ticket, hypothesis: include.hypothesis, records, succinct: prefs.aiSuccinct, keep: prefs.aiHistory,
          appearance: `theme ${prefs.theme}, accent ${prefs.accent}, text size ${prefs.textSize}, pointer ${prefs.pointer}, scrolling ${prefs.scrolling}, motion ${prefs.reduceMotion ? 'reduced' : 'full'}`,
          allowServer: remote && screenAllowed ? context!.server : undefined,
          study,
          questions: [...document.querySelectorAll<HTMLElement>('[data-open-question]')].map((q) => q.dataset.openQuestion),
          versions: [...document.querySelectorAll<HTMLElement>('[data-goal-version]')].map((g) => g.dataset.goalVersion),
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
        if (added) setPicture('')
        setFailure(`Your AI server did not take the question with its picture. Ask again to send the words only. It said: ${(e as Error).message}`)
      } else if (!abort.signal.aborted) setFailure((e as Error).message)
    } finally {
      // A partial answer stays; with no answer at all, the conversation is as it was, so answering again never loses
      // the earlier answer. A new question goes back to the box.
      update(thread, (list) => answer ? list.map((m) => (m.id === reply ? { ...m, running: false } : m)) : messages)
      if (!answer && !abort.signal.aborted && mode === 'ask' && !study && earlier === messages) {
        runtime.thread.composer.setText(question)
        if (added && !refused.has(tried)) setPicture(added)
      }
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
    setPicture('')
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
      if (!text) return
      const added = picture
      setPicture('')
      await send(text, 'ask', messages, added)
    },
    onCancel: async () => turn.stop?.abort(),
    onReload: async () => {
      const last = messages.findLastIndex((m) => m.role === 'user')
      const asked = messages[last]
      if (asked) await send(asked.text, asked.mode === 'stuck' || asked.mode === 'screen' ? asked.mode : 'ask', messages.slice(0, last), asked.sent?.added ? asked.sent.picture : '', asked.study)
    },
  })

  const input = useRef<HTMLTextAreaElement>(null)
  // A chat that was cleared, or one not begun, is read from the top.
  const scroller = useRef<HTMLDivElement>(null)
  const empty = messages.length === 0
  useEffect(() => { if (empty) scroller.current?.scrollTo(0, 0) }, [empty, key])
  // Highlighted text goes into the box, after anything already typed. Nothing is sent until the learner sends it.
  useEffect(() => {
    if (!explain) return
    onExplained()
    if (explain.study) {
      if (turn.stop) setFailure('Wait for this answer to finish, then press it again.')
      else void send(explain.text, 'ask', messages, '', explain.study)
      return
    }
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

  const thinking = useApi<{ thinking: string }>('/api/ai/settings')
  const level = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High' }[thinking.data?.thinking ?? '']
  const inProblem = context && context.phase !== 'none'
  const reading = [
    lessonId && 'this lesson',
    inProblem && include.ticket && 'the ticket',
    inProblem && include.hypothesis && context.hypothesis && 'your hypothesis',
    include.terminal && screenAllowed && terminal && `the last ${terminal.split('\n').length} terminal lines`,
    records && screenAllowed && 'app records as needed',
    screenAllowed && (picture || messages.some((m) => m.sent?.added)) && 'the picture you added',
    screenAllowed && hasPicture() && 'a picture of the view when you ask what is on your screen',
  ].filter(Boolean)
  // As the server has it: only a problem that asks for writing holds this back.
  const needsHypothesis = !!context?.guessFirst
  // The newest answer says how many earlier messages did not go with its question.
  const leftOut = messages.findLast((m) => m.role === 'assistant')?.leftOut ?? 0
  const sendHeld = () => {
    if (!held) return
    let { question, added } = held
    // A new question, not one being answered again. An empty chat is a new list on every render, so count instead.
    const fresh = held.earlier.length === messages.length
    // Words changed in the box while the question stood are the ones that go.
    if (held.mode === 'ask' && !held.study && fresh) {
      question = runtime.thread.composer.getState().text.trim() || question
      added = picture
      runtime.thread.composer.setText('')
      setPicture('')
    }
    void send(question, held.mode, fresh ? messages : held.earlier, added, held.study)
  }
  const shut = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    setShowReading(false)
  }
  const stuck = () => void send('I’m stuck.', 'stuck')
  const lookAtScreen = () => void send('What’s on my screen?', 'screen')

  const clearChat = (
    <Button type="button" size="sm" variant="secondary" className="pc-clear" disabled={!messages.length || !!running} title="Remove this chat"
      onClick={() => { setShowReading(false); void forget() }}>
      <Trash2 size={14} aria-hidden /> Clear chat
    </Button>
  )
  const current = model ? shortModelName(models?.models.find((m) => m.key === model)?.name ?? model) : ''
  const spentHere = spent?.[key]

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      {headerSlot ? createPortal(clearChat, headerSlot) : <div className="px-3 pt-2">{clearChat}</div>}
      <ThreadPrimitive.Root className="pc partner-row" style={{ '--row': 1 } as React.CSSProperties}>
        {/* An empty chat is read from the top. A conversation follows its newest words. */}
        <ThreadPrimitive.Viewport ref={scroller} className="pc-scroll" autoScroll={messages.length > 0}>
          {messages.length === 0 && (
            <div className="pc-start">
              <h3>Ask about what is in front of you</h3>
              <p>{context?.phase === 'open' ? 'I help you think it through, and leave finding the cause to you.' : 'Highlight a command, an error or a log line and choose Ask about this.'}</p>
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

        {showReading && (
          <div className="pc-drawer" onKeyDown={shut}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{reading.length ? `Reading ${reading.join(', ')}` : 'Reading only what you type'}</p>
              <CloseX close={() => setShowReading(false)} label="Close what it reads" title="Close (Esc)" className="-mt-1 -mr-1" />
            </div>
            {remote && (
              <div>
                <SharingSwitch server={context.server} />
                <p className="mt-1 text-muted">This AI is not on this computer. <Link to="/settings/privacy#ai" className="link">Privacy and data</Link></p>
              </div>
            )}
            {inProblem && (
              <>
                <Switch label="Ticket and hints you have seen" on={include.ticket} set={(ticket) => setInclude({ ...include, ticket })}
                  preview={[context.ticket, ...context.hints].join('\n')} />
                <Switch label="Your hypothesis" on={include.hypothesis} set={(hypothesis) => setInclude({ ...include, hypothesis })}
                  preview={context.hypothesis || 'Not written yet.'} />
              </>
            )}
            {/* Without the yes, neither of these goes to a server elsewhere, so there is nothing to switch. */}
            {screenAllowed && <>
              <Switch label="Terminal, last 40 lines" on={include.terminal} set={(on) => { setInclude({ ...include, terminal: on }); setTerminal(readTerminal()) }}
                preview={terminal || 'No terminal open.'} />
              <label className="flex items-start gap-2 font-semibold"><input type="checkbox" className="mt-0.5 shrink-0" checked={records} onChange={(e) => setInclude({ ...include, records: e.target.checked })} />Your progress, problems, VMs, activity and settings</label>
              <p className="text-muted">Only what a question is about is looked up, and each answer lists it. API keys are never read.</p>
            </>}
            <p className="text-muted">
              Sent to {context?.server ?? 'your AI server'} only when you ask. Things that look like passwords or keys are blanked first, but check before sending.
              {context?.phase === 'open' && ' The answer to this problem is not included.'}
            </p>
          </div>
        )}
        {held && remote && sharing === undefined && <SharingQuestion server={context.server} onAnswer={sendHeld} className="pc-allow" />}

        <div className="pc-foot">
          {/* Why the AI may not help here, when it may not. */}
          {attemptId && <div className="pc-mode"><AiModeBadge attemptId={attemptId} onlyLocked /></div>}
          <Alert>{failure}</Alert>
          {picked && (
            <div className="appear mb-2 flex items-center gap-2 text-sm">
              <code className="min-w-0 flex-1 truncate bg-sunk px-2 py-1">{picked}</code>
              <Button size="sm" variant="secondary" onClick={onExplainPicked}>Add to message</Button>
            </div>
          )}
          {!ai.ready && <p role="status" className="mb-2 text-sm text-warn">{ai.reason}</p>}
          {messages.length === 0 && (
            <div className="pc-asks" role="group" aria-label="Send right away">
              <Row icon={<MessageCircleQuestion size={15} aria-hidden />} disabled={!!running || needsHypothesis || !ai.ready} onClick={stuck}>I’m stuck</Row>
              <Row icon={<MonitorSmartphone size={15} aria-hidden />} disabled={!!running || !ai.ready} onClick={lookAtScreen}>What’s on my screen?</Row>
              {needsHypothesis && <p>Save a hypothesis first to say you are stuck.</p>}
            </div>
          )}
          <ComposerPrimitive.Root className="pc-box">
            {picture && (
              <div className="pc-picture">
                <img src={picture} alt="The picture to be sent with your question" />
                <button type="button" className="pc-icon" aria-label="Remove the picture" title="Remove the picture" onClick={() => { setPicture(''); setFailure('') }}><X size={16} aria-hidden /></button>
              </div>
            )}
            <ComposerPrimitive.Input ref={input} rows={1} maxRows={6} maxLength={2000} autoFocus={false} placeholder={picture ? 'Ask about the picture' : 'Ask your lab partner'} aria-label="Ask your lab partner"
              addAttachmentOnPaste={false} onPaste={(e) => {
                const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
                // Words copied with a picture, as from a web page, are pasted as words.
                if (!file || e.clipboardData.getData('text/plain')) return
                e.preventDefault()
                void addPicture(file)
              }} />
            <div className="pc-actions">
              <div onKeyDown={(e) => { if (e.key === 'Escape' && e.currentTarget.querySelector(':popover-open')) e.stopPropagation() }}>
                <Menu name="More" label={<Plus size={16} aria-hidden />} arrow={false} className="pc-more" panelClass="pc-menu">
                  {(close) => (
                    <>
                      <Row icon={<MessageCircleQuestion size={15} aria-hidden />} disabled={!!running || needsHypothesis || !ai.ready}
                        onClick={() => { close(); stuck() }} state={needsHypothesis ? 'save a hypothesis first' : undefined}>I’m stuck</Row>
                      <Row icon={<MonitorSmartphone size={15} aria-hidden />} disabled={!!running || !ai.ready} onClick={() => { close(); lookAtScreen() }}>What’s on my screen?</Row>
                      <Row icon={<Zap size={15} aria-hidden />} pressed={prefs.aiSuccinct} title="Brief answers that use fewer tokens"
                        onClick={() => set({ aiSuccinct: !prefs.aiSuccinct })} state={prefs.aiSuccinct ? 'On' : 'Off'}>Short answers</Row>
                      <Row icon={<ImagePlus size={15} aria-hidden />} onClick={() => { close(); chooser.current?.click() }}>Add a picture</Row>
                      <Row icon={<BookOpen size={15} aria-hidden />} onClick={() => { close(); setShowReading(true) }}
                        state={reading.length ? undefined : 'only what you type'}>What it reads</Row>
                      {/* In the RHCSA track, how far the AI may help here. */}
                      {attemptId ? <div className="pc-help"><AiModeBadge attemptId={attemptId} /></div>
                        : lessonId?.startsWith('rhcsa') && <p className="pc-help">Help here: explains ideas, not your graded work.</p>}
                    </>
                  )}
                </Menu>
              </div>
              <ModelPicker placement="above" text={current && `${current}${level ? ` · Thinking ${level.toLowerCase()}` : ''}`} settings="/settings/all#lab-partner-and-ai">
                <Thinking saved={thinking} model={model ?? ''} />
                <p className="mt-2 text-xs text-muted">{spentHere ? tokenLine('This chat', spentHere, spentHere.answers) : 'No token numbers for this chat.'}</p>
              </ModelPicker>
              {remote && (
                <button type="button" className="pc-icon pc-online" aria-label="Your AI is not on this computer. See what is sent" title="Your AI is not on this computer. See what is sent"
                  aria-expanded={showReading} onClick={() => setShowReading(!showReading)}><Cloud size={16} aria-hidden /></button>
              )}
              {running === key ? (
                <ComposerPrimitive.Cancel asChild><Button size="sm" variant="secondary" aria-label="Stop" title="Stop"><Square size={13} aria-hidden /></Button></ComposerPrimitive.Cancel>
              ) : (
                <ComposerPrimitive.Send asChild><Button size="sm" aria-label="Send" title="Send (Enter)"><ArrowUp size={16} aria-hidden /></Button></ComposerPrimitive.Send>
              )}
            </div>
          </ComposerPrimitive.Root>
          <input ref={chooser} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Picture to add"
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void addPicture(file) }} />
          <p className="pc-note">AI answers can be wrong.</p>
        </div>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  )
}

/** One line that does something or says how something is set: a suggestion above the box, or a row of the "+" menu. */
function Row({ icon, state, pressed, children, ...button }: {
  icon: ReactNode; state?: string; pressed?: boolean; children: ReactNode; disabled?: boolean; title?: string; onClick: () => void
}) {
  return (
    <button type="button" className="pc-row" aria-pressed={pressed} {...button}>
      {icon}<span>{children}</span>{state && <small>{state}</small>}
    </button>
  )
}

/** The same choice as in Settings, saved as soon as it is made. */
function Thinking({ saved, model }: { saved: ReturnType<typeof useApi<{ thinking: string }>>; model: string }) {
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
      {sent && !sent.added && (
        <details className="mt-1 text-sm text-muted">
          <summary className="cursor-pointer">Sent with it: {sent.text.split('\n').length} lines from your screen{sent.picture && ' and a picture'}</summary>
          <pre tabIndex={0} className="mt-1 max-h-32 overflow-auto bg-sunk p-2 font-mono text-xs whitespace-pre-wrap">{sent.text || 'No words on the screen.'}</pre>
        </details>
      )}
      {sent?.picture && <img src={sent.picture} alt={sent.added ? 'The picture you added' : 'The picture of the view that was sent'} className="mt-1 w-40 border border-line" />}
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
