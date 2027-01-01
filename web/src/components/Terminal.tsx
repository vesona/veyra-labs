import { HubConnectionBuilder, LogLevel, type HubConnection } from '@microsoft/signalr'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { Terminal as Xterm } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { ChevronDown, ChevronUp, RotateCcw, Search, X } from 'lucide-react'
import { useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { registerTerminal, terminalSelectionChanged } from '../lib/labContext'
import { usePrefs } from '../lib/prefs'
import { terminalScheme } from '../lib/terminal'
import { MachineColours, TextScale } from '../screens/scale'
import { Hint } from './disclosure'
import { TouchKeys } from './TouchKeys'
import { fingers } from '../places/touch'
import { Button, cn } from './ui'
import SettingsButton from './SettingsButton'

/** Text for the command line, and which time it was asked for. */
export type Typed = { text: string; at: number }

type Status = 'connecting' | 'connected' | 'closed' | 'error'

/** Ctrl+E and Ctrl+U, as the shell knows them. */
const END_OF_LINE = '\x05', CLEAR_LINE = '\x15'
const MONO = "'JetBrains Mono Variable', ui-monospace, monospace"

/** A live shell for one attempt. The server decides which machine that is, and `host` is what a simulated one calls itself
    where it stands, such as web-01. */
export default function Terminal({ attemptId, host: name = 'veyra-sim', colours: chosen, short, aside, quiet, typed }: { /** It leaves the keyboard where it is when it opens. */ quiet?: boolean; /** Put on the command line, for the learner to run. A new `at` puts it there again. */ typed?: Typed; /** Shown at the start of its bar. */ aside?: ReactNode; attemptId: string; host?: string; colours?: ReturnType<typeof terminalScheme>; /** The list of keys sits behind a help button, for a narrow window. */ short?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<Status>('connecting')
  // What the server says the terminal is on: its name, and whether it is simulated or real.
  const [on, setOn] = useState<{ name: string; what: string }>()
  const [message, setMessage] = useState('')
  const [session, setSession] = useState(0)
  const { prefs, theme } = usePrefs()
  // A computer in a 3D place has colours of its own, which give way to a choice made in Settings.
  const machine = useContext(MachineColours)
  const set = terminalScheme(prefs.terminalColours, theme, prefs.customTheme)
  const scheme = chosen ?? (machine && prefs.terminalColours === 'theme' ? { ...set, bar: 'border-white/10 text-[#a3adc0]', theme: { ...set.theme, ...machine } } : set)
  const { terminalBlink, terminalCursor, terminalFontSize, terminalLineHeight, terminalScrollback, reduceMotion } = prefs
  const xterm = useRef<Xterm>(null)
  const fitter = useRef<FitAddon>(null)
  // A computer in a 3D place has its own text size.
  const scale = useContext(TextScale)
  const scaled = useRef(scale)
  const search = useRef<SearchAddon>(null)
  // Only while it can be seen. A hidden one has no size to measure: the fit would make it a few columns wide, and the line
  // with the prompt stays cut short when it is shown again.
  const refit = () => {
    if (host.current?.clientWidth) fitter.current?.fit()
  }
  const frame = useRef<HTMLDivElement>(null)
  // Set by the Ctrl button of a tablet or phone, for the next letter typed.
  const [ctrl, setCtrl] = useState(false)
  const ctrlNext = useRef(false)
  useEffect(() => { ctrlNext.current = ctrl }, [ctrl])
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [missing, setMissing] = useState(false)
  // Looks upwards first, as the line wanted has usually scrolled past.
  const find = (text: string, down = false, incremental = false) => {
    const found = text ? (down ? search.current?.findNext(text, { incremental }) : search.current?.findPrevious(text, { incremental })) : undefined
    if (!text) xterm.current?.clearSelection()
    setMissing(found === false)
  }
  // A match left selected would make Ctrl+C copy instead of interrupt.
  const closeFind = () => {
    setFinding(false)
    setMissing(false)
    xterm.current?.clearSelection()
    xterm.current?.focus()
  }
  const colours = useRef(scheme.theme)
  // Colours change in place, so a new theme never drops the session.
  useEffect(() => {
    colours.current = scheme.theme
    if (xterm.current) xterm.current.options.theme = { ...scheme.theme, overviewRulerBorder: scheme.theme.background }
  }, [scheme.theme])

  // The size changes in place too.
  useEffect(() => {
    scaled.current = scale
    if (!xterm.current) return
    xterm.current.options.fontSize = Math.round(terminalFontSize * scale)
    refit()
  }, [scale, terminalFontSize])

  // These change in place too: a new setting must never start the shell over.
  useEffect(() => {
    const term = xterm.current
    if (!term) return
    term.options.cursorBlink = terminalBlink && !reduceMotion
    term.options.cursorStyle = terminalCursor
    term.options.lineHeight = terminalLineHeight
    term.options.scrollback = terminalScrollback
    refit()
  }, [terminalBlink, reduceMotion, terminalCursor, terminalLineHeight, terminalScrollback])

  useEffect(() => {
    const term = new Xterm({
      allowTransparency: true,
      cursorBlink: terminalBlink && !reduceMotion,
      cursorStyle: terminalCursor,
      fontFamily: MONO,
      fontSize: Math.round(terminalFontSize * scaled.current),
      lineHeight: terminalLineHeight,
      // Programs choose their own colors, some of them too dark or too light for this ground. Those are drawn readable.
      minimumContrastRatio: 4.5,
      scrollback: terminalScrollback,
      theme: { ...colours.current, overviewRulerBorder: colours.current.background },
    })
    xterm.current = term
    const fit = new FitAddon()
    term.loadAddon(fit)
    fitter.current = fit
    const finder = new SearchAddon()
    term.loadAddon(finder)
    search.current = finder
    term.open(host.current!)
    // A full-screen program such as an editor has Escape to itself; the office reads this.
    const full = term.buffer.onBufferChange((buffer) => (host.current!.dataset.full = String(buffer.type === 'alternate')))
    refit()
    // The font arrives after the first measurement, and runs of spaces then drift out of line until it measures again.
    let gone = false
    const font = Promise.all([document.fonts.load(`${terminalFontSize}px ${MONO}`), document.fonts.load(`bold ${terminalFontSize}px ${MONO}`)]).then(() => {
      if (gone) return
      term.options.fontFamily = 'monospace'
      term.options.fontFamily = MONO
      refit()
    })

    // Ctrl+C copies when text is selected (otherwise it interrupts); Ctrl+V pastes.
    term.attachCustomKeyEventHandler((event) => {
      // On a desktop, its own keys pass through, so the keyboard can always get out of a terminal.
      if (event.altKey && ['F1', 'Backquote', 'KeyW'].includes(event.code) && (event.target as Element).closest('.desk')) return false
      if (event.type !== 'keydown' || !(event.ctrlKey || event.metaKey)) return true
      const key = event.key.toLowerCase()
      if (key === 'f' && event.shiftKey) {
        setFinding(true)
        event.preventDefault()
        return false
      }
      if (key === 'v') return false
      if (key === 'c' && term.hasSelection()) {
        void navigator.clipboard.writeText(term.getSelection())
        term.clearSelection()
        event.preventDefault()
        return false
      }
      return true
    })

    // The lab partner may read the latest lines and the selection, only when the learner asks it something.
    const unregister = registerTerminal({
      host: host.current!,
      selection: () => term.getSelection(),
      lines: () => {
        const buffer = term.buffer.active
        const end = buffer.baseY + buffer.cursorY
        let text = ''
        for (let y = Math.max(0, end - 39); y <= end; y++) {
          const line = buffer.getLine(y)
          if (line) text += (line.isWrapped || !text ? '' : '\n') + line.translateToString(true)
        }
        return text.trim()
      },
    })
    term.onSelectionChange(terminalSelectionChanged)

    let disposed = false
    const connection: HubConnection = new HubConnectionBuilder().withUrl('/hubs/terminal').configureLogging(LogLevel.Warning).build()
    const send = (method: string, ...args: unknown[]) => {
      if (connection.state === 'Connected') void connection.send(method, ...args)
    }
    connection.on('output', (text: string) => term.write(text))
    connection.on('machine', (name: string, what: string) => setOn({ name, what }))
    connection.on('closed', () => setStatus('closed'))
    connection.onclose((lost) => {
      if (disposed) return
      setStatus('closed')
      if (lost) setMessage('The connection was lost. Check that Veyra Labs is running, then choose Reconnect.')
    })
    // Large pastes are split to stay under the hub's message limit.
    term.onData((typed) => {
      let data = typed
      if (ctrlNext.current && /^[a-z]$/i.test(typed)) {
        data = String.fromCharCode(typed.toLowerCase().charCodeAt(0) - 96)
        ctrlNext.current = false
        setCtrl(false)
      }
      for (let i = 0; i < data.length; i += 8000) send('Input', data.slice(i, i + 8000))
    })
    term.onResize(({ cols, rows }) => send('Resize', cols, rows))
    const observer = new ResizeObserver(refit)
    observer.observe(host.current!)

    setStatus('connecting')
    setMessage('')
    setOn(undefined)
    const started = connection
      .start()
      .then(() => connection.invoke('Rename', attemptId, name))
      // The greeting is broken into lines for the width it is told, so the width must be the one the font gives.
      .then(() => font.catch(() => {}))
      .then(() => connection.invoke('Open', attemptId, term.cols, term.rows))
      .then(() => {
        if (disposed) return
        setStatus('connected')
        // In a desktop window it takes the keyboard only if the window already has it, so it never jumps in front.
        const window = host.current?.closest('[data-window]')
        // Below the edge of a small or zoomed screen it does not take it either: typing would go where nobody can see.
        const seen = (host.current?.getBoundingClientRect().top ?? 0) < innerHeight
        if (window ? window.contains(document.activeElement) : seen && !quiet) term.focus()
      })
      .catch((error: Error) => {
        if (disposed) return
        setStatus('error')
        // Only the app's own refusals are worth showing; anything else is the connection's own wording.
        const said = error.message.split('HubException: ')[1]
        setMessage(said ?? 'Check that Veyra Labs is running, then choose Reconnect.')
      })

    return () => {
      disposed = gone = true
      unregister()
      full.dispose()
      observer.disconnect()
      void started.finally(() => connection.stop())
      term.dispose()
      xterm.current = null
      search.current = null
    }
  }, [attemptId, name, session]) // eslint-disable-line react-hooks/exhaustive-deps

  // Whatever was on the line makes way. Enter is left to the learner, and an editor keeps the screen to itself.
  useEffect(() => {
    const term = xterm.current
    if (!typed || status !== 'connected' || !term) return
    if (term.buffer.active.type === 'normal') term.input(END_OF_LINE + CLEAR_LINE + typed.text)
    term.focus()
  }, [typed, status])

  // On the bench the machine's name stands right above the terminal, so it is said only once ssh has gone elsewhere.
  const named = on && on.name && !(attemptId === `bench:${on.name}`)
  const connected = !on ? 'Connected' : named ? `Connected to ${on.name}, ${on.what}` : `Connected, ${on.what}`

  return (
    <div ref={frame} className="flex h-full min-h-0 flex-col overflow-hidden" style={{ background: scheme.theme.background, '--terminal-ground': scheme.theme.background } as CSSProperties}>
      {/* The hints measure this bar and not the window: with the lab partner open beside it, there is less room. */}
      <div className={cn('terminal-bar @container flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 max-sm:px-2 py-1 font-mono text-xs', scheme.bar)}>
        {aside && <span className="-ml-2 mr-2 font-sans">{aside}</span>}
        {/* Which machine this is stays whole: in a narrow panel it takes a line of its own. */}
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('h-2 w-2 shrink-0', status === 'connected' ? 'bg-[#4f9a4c]' : status === 'connecting' ? 'animate-pulse bg-[#b98a2a]' : 'bg-[#cf5f45]')} />
          <span role="status" className="truncate" title={status === 'connected' ? connected : undefined}>{status === 'connected' ? connected : status === 'connecting' ? 'Connecting…' : status === 'closed' ? 'Session ended' : 'Could not connect'}</span>
        </span>
        {message && <span role="alert" className="min-w-0 text-[#cf5f45]">{message}</span>}
        <span className="ml-auto flex items-center gap-2">
          {/* Keyboard keys: fingers get their own row under the screen. */}
          {!fingers() && (short || machine || aside ? <span>{aside && <span className="hidden @5xl:inline">To leave: Ctrl+Shift+F, then Shift+Tab</span>}<Hint about="the list of keys">Ctrl+C copies a selection, Ctrl+V pastes, and Ctrl+Shift+F then Shift+Tab leaves the terminal.</Hint></span>
            : <span><span className="hidden @5xl:inline">Ctrl+C copies a selection · Ctrl+V pastes · </span><span className="hidden @3xl:inline">To leave: Ctrl+Shift+F, then Shift+Tab</span></span>)}
          <span className="sr-only">Tab is used by the shell. To leave the terminal press Control Shift F, then Shift Tab.</span>
          <Button size="sm" variant="bare" aria-expanded={finding}
            title="Find in the terminal (Ctrl+Shift+F)" onClick={() => (finding ? closeFind() : setFinding(true))}>
            <Search size={14} aria-hidden /> <span className="@max-md:sr-only">Find</span>
          </Button>
          {/* Not on a computer in a 3D place, a desktop or a lesson, where leaving would take you out of it. */}
          {!machine && !short && <SettingsButton to="/settings/all#terminal" what="the terminal" variant="bare" />}
          {(status === 'closed' || status === 'error') && (
            <Button size="sm" variant="bare" onClick={() => setSession((s) => s + 1)}>
              <RotateCcw size={14} /> Reconnect
            </Button>
          )}
        </span>
      </div>
      {finding && (
        <form role="search" className={cn('flex flex-wrap items-center gap-2 border-b px-4 py-1 font-mono text-xs', scheme.bar)}
          onSubmit={(e) => { e.preventDefault(); find(query) }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); closeFind() }
            if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); find(query, true) }
          }}>
          <input aria-label="Find in the terminal" className="w-56! py-1!" autoFocus value={query}
            onChange={(e) => { setQuery(e.target.value); find(e.target.value, false, true) }} />
          <Button type="submit" size="sm" variant="bare" aria-label="Previous match" title="Previous match (Enter)"><ChevronUp size={14} /></Button>
          <Button type="button" size="sm" variant="bare" aria-label="Next match" title="Next match (Shift+Enter)" onClick={() => find(query, true)}><ChevronDown size={14} /></Button>
          <span role="status">{missing ? 'No match' : ''}</span>
          <Button type="button" size="sm" variant="bare" className="ml-auto" aria-label="Close find" onClick={closeFind}><X size={14} /></Button>
        </form>
      )}
      <div className="min-h-0 flex-1 p-2">
        <div ref={host} className="h-full w-full" />
      </div>
      {fingers() && <TouchKeys term={xterm} frame={frame} ctrl={ctrl} setCtrl={setCtrl} bar={scheme.bar} />}
    </div>
  )
}
