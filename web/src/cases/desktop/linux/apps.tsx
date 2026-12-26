/** The programs on a Linux server's desktop. Each one is its own file; they all work on the attempt's own machine. */
import type { ReactNode } from 'react'
import { games } from '../../../games/apps'
import { sharedApps } from '../../../screens/os/apps'
import type { App } from '../../../screens/os/Shell'
import { EditorProgram, FilesProgram } from './FilePrograms'
import { Logs } from './Logs'
import { Monitor } from './Monitor'
import { program } from '../../../screens/os/program'
import { Services } from './Services'
import { Settings } from './Settings'
import { Terminals } from './Terminals'

const Users = program(() => import('./Users'))
const Firewall = program(() => import('./Firewall'))
const Disks = program(() => import('./Disks'))
const Web = program(() => import('./Web'))
const NetTools = program(() => import('./NetTools'))

/** A problem that has its own desktop: its ticket, and which server the windows show. */
export type Problem = {
  /** The exercise, which the desktop's look is picked from. */
  id: string
  ticket: ReactNode
  server: string
  /** The name a simulated server is given, when the job has one. */
  host?: string
  /** A real VM has a terminal only: the other windows read the simulated machine. */
  real: boolean
  /** Why there is no terminal now, such as a problem that is saved and waiting. */
  closed?: string
}

export function linuxApps(attempt: string, restarts: number, lasting?: boolean, brief?: ReactNode): App[] {
  return [
    ...brief ? [{ id: 'brief', title: 'Project brief', icon: 'info' as const, size: [500, 560] as [number, number], body: brief }] : [],
    ...serverApps(attempt, restarts, lasting),
    ...ownApps(attempt),
  ]
}

/** The learner's own workstation, with the ticket, and windows that each say which server they show. */
export function problemApps(attempt: string, restarts: number, { ticket, server, host, real, closed }: Problem): App[] {
  const windows = serverApps(attempt, restarts, true, host).filter((app) => !real || app.id === 'shell')
  return [
    { id: 'ticket', title: 'Ticket', icon: 'job', size: [500, 580], body: <div className="desk-paper" data-lenis-prevent><p className="desk-hint">Press F2 to switch between the ticket and the terminal.</p>{ticket}</div> },
    ...windows.map((app) => ({ ...app, on: server, body: closed ? <p className="desk-paper">{closed}</p> : app.body })),
    ...ownApps(attempt),
  ]
}

const ownApps = (attempt: string): App[] => [...sharedApps(`linux:${attempt}`), ...games(`linux:${attempt}`)]

function serverApps(attempt: string, restarts: number, lasting?: boolean, host?: string): App[] {
  const kept = `${attempt}#${restarts}`
  return [
    { id: 'shell', title: 'Terminal', icon: 'shell', size: [720, 460], large: true, dark: true, wide: true, body: <Terminals attempt={attempt} host={host} /> },
    { id: 'files', title: 'Files', icon: 'files', size: [880, 500], body: <FilesProgram attempt={attempt} kept={kept} lasting={lasting} /> },
    { id: 'editor', title: 'Text editor', icon: 'text', size: [640, 460], body: <EditorProgram attempt={attempt} kept={kept} lasting={lasting} /> },
    { id: 'monitor', title: 'System monitor', icon: 'monitor', size: [680, 480], body: <Monitor attempt={attempt} /> },
    { id: 'services', title: 'Services', icon: 'services', size: [760, 500], body: <Services attempt={attempt} /> },
    { id: 'logs', title: 'Logs', icon: 'log', size: [780, 480], large: true, body: <Logs attempt={attempt} /> },
    { id: 'accounts', title: 'Users and groups', icon: 'users', size: [720, 540], body: <Users attempt={attempt} /> },
    { id: 'firewall', title: 'Firewall', icon: 'firewall', size: [760, 540], body: <Firewall attempt={attempt} /> },
    { id: 'disks', title: 'Disks', icon: 'disk', size: [700, 500], body: <Disks attempt={attempt} /> },
    { id: 'web', title: 'Web browser', icon: 'web', size: [760, 500], body: <Web attempt={attempt} /> },
    { id: 'nettools', title: 'Network tools', icon: 'pulse', size: [660, 440], body: <NetTools attempt={attempt} /> },
    { id: 'settings', title: 'Settings', icon: 'settings', size: [620, 480], body: <Settings attempt={attempt} /> },
  ]
}
