import { Loader2, Play } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { keepScriptCode, post, request, sendOnClose } from '../lib/api'
import { openScript } from '../lib/scriptEditor'
import { useSaveOnClose } from '../lib/useSaveOnClose'
import { Alert, Button, Note, TextButton, cn } from './ui'
import PrivacyLink from './PrivacyLink'

type OneFile = { path: string; text: string | null; from?: string | null }
type Ran = { text: string; output: string; error: string; code: number; files: OneFile[] | null }
type File = { path: string; text: string; command: string; language: 'bash' | 'powershell' | 'python'; samples: OneFile[] | null; available: boolean; allowed: boolean; unlocked: boolean; codeFile: string | null; missing: string | null }

const INDENT = '    '

/**
 * The script of a scripting task, beside the terminal. It is the file on the server: what is typed here is saved
 * there after a pause, and changes made in the terminal show up when the editor is next used. A PowerShell or
 * Python script runs on this computer, so it waits for a yes first, and the files it will find can be read beside it.
 */
export default function ScriptEditor({ attemptId }: { attemptId: string }) {
  const url = `/api/attempts/${attemptId}/script`
  const [file, setFile] = useState<File>()
  const real = useRef(false)
  const [text, setText] = useState<string>()
  const [command, setCommand] = useState('')
  const [ran, setRan] = useState<Ran & { command: string }>()
  const [running, setRunning] = useState(false)
  const [code, setCode] = useState('')
  const [failure, setFailure] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  // The sample file that is open for reading, or none while the script is.
  const [reading, setReading] = useState<OneFile>()
  const latest = useRef('')
  const dirty = useRef(false)
  // Goes up with each change typed or saved here, so a copy that was asked for before it is known to be old.
  const changes = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const leaving = useRef(false)
  const numbers = useRef<HTMLPreElement>(null)

  const load = useCallback(async () => {
    const before = changes.current
    try {
      const file = await request<File>(url)
      real.current = file.language !== 'bash'
      setFile(file)
      if (dirty.current || changes.current !== before) return
      latest.current = file.text
      setText(file.text)
      setCommand((typed) => typed || file.command)
    } catch (e) {
      setFailure((e as Error).message)
    }
  }, [url])

  // One request at a time, in order, so an older copy never lands on a newer one.
  const send = useCallback((line: string) => {
    const next = queue.current.then(async () => {
      // On this computer only what is on screen runs, so it is always sent with the command.
      const sent = dirty.current || (line && real.current) ? latest.current : null
      if (sent === null && !line) return
      try {
        const result = await post<Ran>(url, { text: sent, command: line })
        // Anything typed while this ran stays, and is saved next. With nothing sent, that is when the editor is dirty.
        if (sent === null ? !dirty.current : latest.current === sent) {
          dirty.current = false
          changes.current++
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

  // Saved after a pause, and tried again while it fails.
  useEffect(() => {
    if (!unsaved) return
    const save = () => void send('').catch(() => {})
    const timer = setTimeout(save, 800)
    const again = setInterval(save, 5000)
    return () => { clearTimeout(timer); clearInterval(again) }
  }, [text, unsaved, send])
  useSaveOnClose(() => { if (dirty.current) sendOnClose(url, 'POST', { text: latest.current, command: '' }) })

  const type = (to: string) => {
    latest.current = to
    dirty.current = true
    changes.current++
    setText(to)
    setUnsaved(true)
  }

  const here = !!file && file.language !== 'bash'
  const samples = file?.samples ?? []
  const program = file?.language === 'python' ? 'Python' : 'PowerShell'
  const blocked = here && !(file.available && file.allowed && file.unlocked && !file.missing)
  const asking = blocked && file.available && !file.missing
  const allow = async () => {
    const pasted = code.trim()
    if (!file?.unlocked && !pasted) return
    if (!file?.unlocked) keepScriptCode(pasted)
    try {
      await post(`${url}/allow`)
      setFailure('')
      // Read again with the code, so what is on screen is what gets checked.
      await load()
    } catch (e) {
      if (!file?.unlocked) keepScriptCode('')
      setFailure((e as Error).message)
    }
  }

  const run = async () => {
    const line = command.trim()
    if (!line || running || blocked) return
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

  const scriptName = file?.path.slice(file.path.lastIndexOf('/') + 1)
  const lines = (text ?? '').split('\n').length
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-3 py-1.5">
        <label htmlFor="script" className={cn('min-w-0 truncate font-mono text-sm', samples.length > 0 && 'sr-only')}>{here ? scriptName : file?.path}</label>
        {samples.length > 0 && (
          <div role="group" aria-label="Files" className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 font-mono text-sm">
            {[undefined, ...samples].map((sample) => (
              <button key={sample?.path ?? ''} type="button" aria-pressed={reading?.path === sample?.path} onClick={() => setReading(sample)}
                className="cursor-pointer border-b-2 border-transparent text-muted hover:text-ink aria-pressed:border-accent aria-pressed:font-semibold aria-pressed:text-ink">
                {sample?.path ?? scriptName}
              </button>
            ))}
          </div>
        )}
        <span role="status" className="ml-auto text-sm text-muted">{unsaved ? failure ? 'Not saved' : 'Saving…' : text === undefined ? failure ? 'Could not open' : 'Opening…' : 'Saved'}</span>
        {/* The box is off until the file is here, so trying again needs a button of its own. */}
        {text === undefined && failure && <TextButton className="text-sm" onClick={() => { setFailure(''); void load() }}>Try again</TextButton>}
      </div>
      {/* Only to be read: each run starts with these files as they are. */}
      {reading && <pre tabIndex={0} aria-label={`${reading.path}, to read`} className="m-0 min-h-0 flex-1 overflow-auto bg-surface px-3 py-2 font-mono text-sm leading-6">{reading.text}</pre>}
      <div className={cn('flex min-h-0 flex-1 bg-surface font-mono text-sm leading-6', reading && 'hidden')}>
        <pre ref={numbers} aria-hidden className="m-0 shrink-0 overflow-hidden border-r border-line py-2 pr-2 pl-3 text-right font-mono text-muted select-none">
          {Array.from({ length: lines }, (_, i) => i + 1).join('\n') + '\n\n'}
        </pre>
        <textarea id="script" wrap="off" spellCheck={false} autoCapitalize="off" autoComplete="off" value={text ?? ''} disabled={text === undefined}
          aria-describedby="script-keys" onChange={(e) => type(e.target.value)} onKeyDown={keys} onFocus={() => void load()}
          onScroll={(e) => { numbers.current!.scrollTop = e.currentTarget.scrollTop }}
          className="script-text min-h-0 flex-1 px-3 py-2 text-sm whitespace-pre" />
      </div>
      <p id="script-keys" className="sr-only">Ctrl and Enter runs the script. Press Escape and then Tab to leave the editor.</p>
      <form className="flex items-center gap-2 border-t border-line px-3 py-2" onSubmit={(e) => { e.preventDefault(); void run() }}>
        <input aria-label="Command that runs the script" value={command} spellCheck={false} autoComplete="off" autoCapitalize="off"
          onChange={(e) => setCommand(e.target.value)} className="min-w-0 flex-1 font-mono text-sm" />
        <Button type="submit" size="sm" disabled={running || blocked || text === undefined}>
          {running ? <Loader2 size={15} aria-hidden className="animate-spin" /> : <Play size={15} aria-hidden />} Run
        </Button>
      </form>
      {here && (!file.available ? (
        <Note tone="warn" className="m-0 text-sm">
          Running {program} is switched off, because this copy of Veyra Labs can be reached from other computers. Start it the usual way, so only this computer can reach it.
        </Note>
      ) : file.missing ? (
        <Note as="div" tone="warn" className="text-sm">
          <p>{file.missing} You can already write the script here.</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => void load()}>Look again</Button>
        </Note>
      ) : asking ? (
        <Note as="form" tone="warn" className="text-sm" onSubmit={(e) => { e.preventDefault(); void allow() }}>
          <p><b>{program} runs on this computer, as you.</b> A script can read, change or delete anything you can. Run, Check progress and Submit all run it in a new temporary folder, which does not protect your other files.</p>
          {!file.unlocked && (
            <>
              <label htmlFor="script-code" className="mt-2 block">Paste the code from <span className="font-mono break-all select-all">{file.codeFile}</span>. Only your account can read that file. The code is new each time Veyra Labs starts.</label>
              <input id="script-code" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} autoComplete="off" autoCapitalize="off" className="mt-1 max-w-sm font-mono text-sm" />
            </>
          )}
          <Button type="submit" size="sm" variant="secondary" className="mt-2 block" disabled={!file.unlocked && !code.trim()}>Allow for this task</Button>
          <PrivacyLink about="scripts" className="mt-2">The script runs on your real computer, as you.</PrivacyLink>
          {/* Said here, because on a short screen the output below is out of sight. */}
          <Alert>{failure}</Alert>
        </Note>
      ) : (
        <p className="m-0 border-t border-line px-3 py-1 text-sm text-muted">{program} runs on this computer. Each run gets a new folder{samples.length ? ' with the files above' : ''}.</p>
      ))}
      <div role="log" aria-label="Output of the last run" className="h-28 shrink-0 overflow-auto border-t border-line bg-sunk px-3 py-2 font-mono text-sm min-[1440px]:h-40">
        {ran ? (
          <>
            <p className="text-muted">$ {ran.command}</p>
            {ran.output && <pre className="m-0 font-mono whitespace-pre-wrap">{ran.output.replace(/\n$/, '')}</pre>}
            {ran.error && <pre className={`m-0 font-mono whitespace-pre-wrap${ran.code === 0 ? '' : ' text-bad'}`}>{ran.error.replace(/\n$/, '')}</pre>}
            <p className="mt-1 text-muted">Exit code {ran.code}</p>
            {ran.files?.map((left) => left.text === null
              ? <p key={left.path} className="mt-2 text-muted">{left.from ? `${left.from} was moved to ${left.path}.` : `${left.path} is gone.`}</p>
              : (
                <div key={left.path} className="mt-2">
                  <p className="text-muted">{left.path} now holds:</p>
                  <pre className="m-0 font-mono whitespace-pre-wrap">{left.text.replace(/\n$/, '')}</pre>
                </div>
              ))}
          </>
        ) : <p className="text-muted">Run the script to see what it prints and its exit code.</p>}
        {!asking && <Alert>{failure}</Alert>}
      </div>
    </div>
  )
}
