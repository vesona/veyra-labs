import { Loader2, Play } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { post, request } from '../lib/api'
import { openScript } from '../lib/scriptEditor'
import { Alert, Button } from './ui'

type Ran = { text: string; output: string; error: string; code: number }

const INDENT = '    '

/**
 * The script of a scripting task, beside the terminal. It is the file on the server: what is typed here is saved
 * there after a pause, and changes made in the terminal show up when the editor is next used.
 */
export default function ScriptEditor({ attemptId }: { attemptId: string }) {
  const url = `/api/attempts/${attemptId}/script`
  const [path, setPath] = useState('')
  const [text, setText] = useState<string>()
  const [command, setCommand] = useState('')
  const [ran, setRan] = useState<Ran & { command: string }>()
  const [running, setRunning] = useState(false)
  const [failure, setFailure] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  const latest = useRef('')
  const dirty = useRef(false)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const leaving = useRef(false)
  const numbers = useRef<HTMLPreElement>(null)

  const load = useCallback(async () => {
    try {
      const file = await request<{ path: string; text: string; command: string }>(url)
      if (dirty.current) return
      latest.current = file.text
      setPath(file.path)
      setText(file.text)
      setCommand((typed) => typed || file.command)
    } catch (e) {
      setFailure((e as Error).message)
    }
  }, [url])

  // One request at a time, in order, so an older copy never lands on a newer one.
  const send = useCallback((line: string) => {
    const next = queue.current.then(async () => {
      const sent = dirty.current ? latest.current : null
      if (sent === null && !line) return
      try {
        const result = await post<Ran>(url, { text: sent, command: line })
        if (latest.current === sent || sent === null) {
          dirty.current = false
          setUnsaved(false)
          latest.current = result.text
          setText(result.text)
        }
        setFailure('')
        return result
      } catch (e) {
        setFailure((e as Error).message)
        throw e
      }
    })
    queue.current = next.catch(() => {})
    return next
  }, [url])

  useEffect(() => {
    void load()
    openScript.save = () => send('')
    return () => {
      void send('').catch(() => {})
      openScript.save = async () => undefined
    }
  }, [load, send])

  useEffect(() => {
    if (!unsaved) return
    const timer = setTimeout(() => void send('').catch(() => {}), 800)
    return () => clearTimeout(timer)
  }, [text, unsaved, send])

  const type = (to: string) => {
    latest.current = to
    dirty.current = true
    setText(to)
    setUnsaved(true)
  }

  const run = async () => {
    const line = command.trim()
    if (!line || running) return
    setRunning(true)
    try {
      const result = await send(line)
      if (result) setRan({ ...result, command: line })
    } catch {
      setRan(undefined)
    } finally {
      setRunning(false)
    }
  }

  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const control = event.ctrlKey || event.metaKey
    if (control && event.key === 'Enter') { event.preventDefault(); void run() }
    else if (control && event.key.toLowerCase() === 's') { event.preventDefault(); void send('').catch(() => {}) }
    // Escape, then Tab, moves on to the next control.
    else if (event.key === 'Escape') leaving.current = true
    else if (event.key === 'Tab' && !event.shiftKey && !control && !leaving.current) {
      event.preventDefault()
      document.execCommand('insertText', false, INDENT)
    } else if (event.key === 'Enter' && !event.shiftKey && !control) {
      const box = event.currentTarget
      const indent = /^[ \t]*/.exec(box.value.slice(box.value.lastIndexOf('\n', box.selectionStart - 1) + 1, box.selectionStart))![0]
      if (!indent) return
      event.preventDefault()
      document.execCommand('insertText', false, '\n' + indent)
    } else if (event.key !== 'Shift') leaving.current = false
  }

  const lines = (text ?? '').split('\n').length
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-3 py-1.5">
        <label htmlFor="script" className="min-w-0 truncate font-mono text-sm">{path}</label>
        <span role="status" className="text-sm text-muted">{unsaved ? 'Saving…' : text === undefined ? 'Opening…' : 'Saved'}</span>
      </div>
      <div className="flex min-h-0 flex-1 bg-surface font-mono text-sm leading-6">
        <pre ref={numbers} aria-hidden className="m-0 shrink-0 overflow-hidden border-r border-line py-2 pr-2 pl-3 text-right font-mono text-muted select-none">
          {Array.from({ length: lines }, (_, i) => i + 1).join('\n') + '\n\n'}
        </pre>
        <textarea id="script" wrap="off" spellCheck={false} autoCapitalize="off" autoComplete="off" value={text ?? ''} disabled={text === undefined}
          aria-describedby="script-keys" onChange={(e) => type(e.target.value)} onKeyDown={keys} onFocus={() => void load()}
          onScroll={(e) => { numbers.current!.scrollTop = e.currentTarget.scrollTop }}
          className="code min-h-0 flex-1 px-3 py-2 text-sm whitespace-pre" />
      </div>
      <p id="script-keys" className="sr-only">Ctrl and Enter runs the script. Press Escape and then Tab to leave the editor.</p>
      <form className="flex items-center gap-2 border-t border-line px-3 py-2" onSubmit={(e) => { e.preventDefault(); void run() }}>
        <input aria-label="Command that runs the script" value={command} spellCheck={false} autoComplete="off" autoCapitalize="off"
          onChange={(e) => setCommand(e.target.value)} className="min-w-0 flex-1 font-mono text-sm" />
        <Button type="submit" size="sm" disabled={running || text === undefined}>
          {running ? <Loader2 size={15} aria-hidden className="animate-spin" /> : <Play size={15} aria-hidden />} Run
        </Button>
      </form>
      <div role="log" aria-label="Output of the last run" className="h-28 shrink-0 overflow-auto border-t border-line bg-sunk px-3 py-2 font-mono text-sm min-[1440px]:h-40">
        {ran ? (
          <>
            <p className="text-muted">$ {ran.command}</p>
            {ran.output && <pre className="m-0 font-mono whitespace-pre-wrap">{ran.output.replace(/\n$/, '')}</pre>}
            {ran.error && <pre className="m-0 font-mono whitespace-pre-wrap text-bad">{ran.error.replace(/\n$/, '')}</pre>}
            <p className="mt-1 text-muted">Exit code {ran.code}</p>
          </>
        ) : <p className="text-muted">Run the script to see what it prints and its exit code.</p>}
        <Alert>{failure}</Alert>
      </div>
    </div>
  )
}
