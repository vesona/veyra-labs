/**
 * The practice Windows Server beside a Windows lesson: the same simulated server and PowerShell as its jobs, with
 * nothing to grade. Each lesson keeps its own in this browser until it is started fresh.
 */
import { useState } from 'react'
import type { Typed } from '../components/Terminal'
import Computer from '../places/Computer'
import { all } from './cmdlets'
import { company, type Server } from './model'
import { ownComputer } from './pc'
import { fileCommands } from './userfiles'
import { withIis } from './web'
import { promptOf, run, type Shell } from './shell'
import { lessonKey } from './lessonKey'

const opening = (pc?: boolean) => ['Windows PowerShell', `You are signed in on ${pc ? 'PRACTICE-PC as alex' : 'DC01 as CORP\\Administrator'}. Type man for the commands.`, '']

function load(id: string, pc?: boolean): Server {
  const fresh = pc ? ownComputer() : id === 'windows-web' ? withIis() : company()
  try {
    const found = JSON.parse(localStorage.getItem(lessonKey(id)) ?? '') as Server
    // A server saved by an older version may lack parts; then it starts again.
    if (Object.keys(fresh).every((part) => part in found) && (!pc || found.pc?.disk) && (id !== 'windows-web' || found.features?.includes('Web-Server'))) return found
  } catch { /* Nothing saved yet. */ }
  return fresh
}

export default function LessonServer({ id, pc, typed }: { id: string; pc?: boolean; typed?: Typed }) {
  const [server, setServer] = useState(() => load(id, pc))
  const [terminal, setTerminal] = useState<{ lines: string[]; pending?: Shell['pending']; vars: Shell['vars'] }>({ lines: opening(pc), vars: {} })
  const shown = terminal.pending ? 'Password:' : promptOf(server)

  const send = (line: string) => {
    const next = run(server, line, terminal.pending, terminal.vars)
    setServer(next.server)
    localStorage.setItem(lessonKey(id), JSON.stringify(next.server))
    setTerminal({ pending: next.pending, vars: next.vars, lines: [...terminal.lines, `${shown} ${terminal.pending ? '********' : line}`, ...next.out].slice(-400) })
  }
  return <Computer book="winserver" more={(pc ? [...fileCommands, ...all().filter((c) => !/-(AD|GP|DnsServer|DhcpServer|WB)/i.test(c.name) && !fileCommands.some((own) => own.name === c.name))] : all()).map((c) => ({ use: c.use, does: c.does }))} prompt={shown} secret={!!terminal.pending} lines={terminal.lines} send={send} typed={typed} />
}
