/**
 * The practice Windows Server beside a Windows lesson: the same simulated server and PowerShell as its jobs, with
 * nothing to grade. Each lesson keeps its own in this browser until it is started fresh.
 */
import { useState } from 'react'
import type { Typed } from '../components/Terminal'
import Computer from '../places/Computer'
import { all } from './cmdlets'
import { company, type Server } from './model'
import { prompt, run, type Shell } from './shell'
import { lessonKey } from './lessonKey'

const opening = ['Windows PowerShell', 'You are signed in on DC01 as CORP\\Administrator. Type man for the commands.', '']

function load(id: string): Server {
  try {
    const found = JSON.parse(localStorage.getItem(lessonKey(id)) ?? '') as Server
    // A server saved by an older version may lack parts; then it starts again.
    if (Object.keys(company()).every((part) => part in found)) return found
  } catch { /* Nothing saved yet. */ }
  return company()
}

export default function LessonServer({ id, typed }: { id: string; typed?: Typed }) {
  const [server, setServer] = useState(() => load(id))
  const [terminal, setTerminal] = useState<{ lines: string[]; pending?: Shell['pending']; vars: Shell['vars'] }>({ lines: opening, vars: {} })
  const shown = terminal.pending ? 'Password:' : prompt

  const send = (line: string) => {
    const next = run(server, line, terminal.pending, terminal.vars)
    setServer(next.server)
    localStorage.setItem(lessonKey(id), JSON.stringify(next.server))
    setTerminal({ pending: next.pending, vars: next.vars, lines: [...terminal.lines, `${shown} ${terminal.pending ? '********' : line}`, ...next.out].slice(-400) })
  }
  return <Computer book="winserver" more={all().map((c) => ({ use: c.use, does: c.does }))} prompt={shown} secret={!!terminal.pending} lines={terminal.lines} send={send} typed={typed} />
}
