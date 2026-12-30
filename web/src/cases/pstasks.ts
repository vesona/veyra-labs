/** Task Scheduler on the server: schtasks and the ScheduledTask cmdlets. A task's action is a command this server runs. */
import { setDevice, type ScheduledTask, type Site } from '../site/model'
import type { Args } from '../site/psline'

/** Runs one line on the server, and says what it printed. Given by powershell.ts, which has the commands. */
export type Run = (site: Site, line: string) => { site: Site; out: string[] }
type Result = { site: Site; out: string[] }

export const taskParams: Record<string, [string[], string[]?]> = {
  'get-scheduledtask': [['taskname']],
  'get-scheduledtaskinfo': [['taskname']],
  'start-scheduledtask': [['taskname']],
  'enable-scheduledtask': [['taskname']],
  'disable-scheduledtask': [['taskname']],
  'unregister-scheduledtask': [['taskname']],
}
export const taskNames = ['Get-ScheduledTask', 'Get-ScheduledTaskInfo', 'Start-ScheduledTask', 'Enable-ScheduledTask', 'Disable-ScheduledTask', 'Unregister-ScheduledTask']

export const tasksOf = (site: Site) => site.devices.server.scheduled ?? []
const keep = (site: Site, all: ScheduledTask[]) => setDevice(site, 'server', { scheduled: all.length ? all : undefined })
const find = (site: Site, name = '') => tasksOf(site).find((t) => t.name.toLowerCase() === name.replace(/^\\/, '').toLowerCase())
const change = (site: Site, task: ScheduledTask, to: Partial<ScheduledTask>) => keep(site, tasksOf(site).map((t) => (t.name === task.name ? { ...t, ...to } : t)))

export const stateOf = (t: ScheduledTask) => (t.enabled ? 'Ready' : 'Disabled')
export const scheduleOf = (t: ScheduledTask) => (t.when === 'startup' ? 'At startup' : t.when ? `Daily at ${t.when}` : 'When started by hand')
export const lastRunOf = (t: ScheduledTask) => (t.lastRun === undefined ? 'Never' : new Date(t.lastRun).toISOString().slice(0, 16).replace('T', ' '))

export function addTask(site: Site, task: ScheduledTask): Site {
  return keep(site, [...tasksOf(site).filter((t) => t.name.toLowerCase() !== task.name.toLowerCase()), task])
}
export const enableTask = (site: Site, name: string, enabled: boolean) => { const t = find(site, name); return t ? change(site, t, { enabled }) : site }
export const removeTask = (site: Site, name: string) => keep(site, tasksOf(site).filter((t) => t.name !== find(site, name)?.name))

/** Runs a task's command now, and remembers when and how it went. */
export function startTask(site: Site, name: string, run: Run): Site {
  const task = find(site, name)
  if (!task?.enabled) return site
  const line = task.command.replace(/^\s*powershell(\.exe)?\s+(-noprofile\s+)?(-command\s+|-c\s+)?/i, '').replace(/^(["'])(.*)\1$/, '$2')
  // A task that works the scheduler could start itself for ever.
  const nested = /schtasks|scheduledtask/i.test(line)
  const ran = nested ? { site, out: ['refused'] } : run(site, line)
  const failed = nested || ran.out.some((l) => /^\S+ : |^ERROR|is not recognized|is not simulated|^System error|syntax of this command/i.test(l))
  const now = find(ran.site, name)
  return now ? change(ran.site, now, { lastRun: ran.site.clock, ok: !failed }) : ran.site
}

const table = (head: string[], rows: string[][]) => {
  const all = [head, head.map((h) => '-'.repeat(h.length)), ...rows]
  const wide = head.map((_, i) => Math.max(...all.map((r) => r[i].length)))
  return ['', ...all.map((r) => r.map((c, i) => c.padEnd(wide[i])).join(' ').trimEnd()), '']
}

export function taskCommand(site: Site, name: string, { named, loose }: Args, fail: (...out: string[]) => Result, run: Run): Result {
  const wanted = named.taskname ?? loose[0]
  const task = wanted ? find(site, wanted) : undefined
  if (wanted && !task) return fail(`No MSFT_ScheduledTask objects found with property 'TaskName' equal to '${wanted}'.  Verify the value of the property and retry.`)
  if (name === 'get-scheduledtask') {
    const all = task ? [task] : tasksOf(site)
    return { site, out: all.length ? table(['TaskPath', 'TaskName', 'State'], all.map((t) => ['\\', t.name, stateOf(t)])) : [] }
  }
  if (!task) return fail('Name the task with -TaskName.')
  if (name === 'get-scheduledtaskinfo') return { site, out: ['', `LastRunTime    : ${lastRunOf(task)}`, `LastTaskResult : ${task.ok === false ? 1 : task.ok ? 0 : 267011}`, `TaskName       : ${task.name}`, ''] }
  if (name === 'start-scheduledtask') return task.enabled ? { site: startTask(site, task.name, run), out: [] } : fail('The task is disabled.')
  if (name === 'unregister-scheduledtask') return { site: removeTask(site, task.name), out: [] }
  const next = change(site, task, { enabled: name === 'enable-scheduledtask' })
  return { site: next, out: table(['TaskPath', 'TaskName', 'State'], [['\\', task.name, name === 'enable-scheduledtask' ? 'Ready' : 'Disabled']]) }
}

export function schtasks(site: Site, words: string[], run: Run): Result {
  const say = (line: string, next = site): Result => ({ site: next, out: [line] })
  const given: Record<string, string> = {}
  let verb = ''
  for (let i = 0; i < words.length; i++) {
    const key = words[i].toLowerCase()
    if (['/create', '/run', '/query', '/delete', '/change'].includes(key)) verb = key
    else if (['/tn', '/tr', '/sc', '/st'].includes(key)) given[key] = words[++i] ?? ''
    else if (['/f', '/enable', '/disable'].includes(key)) given[key] = 'yes'
    else return say(`ERROR: Invalid argument/option - '${words[i]}'.`)
  }
  const wanted = given['/tn']?.replace(/^\\/, ''), task = find(site, wanted)
  if (verb === '/query') {
    if (wanted && !task) return say('ERROR: The system cannot find the file specified.')
    const all = task ? [task] : tasksOf(site)
    return { site, out: all.length ? table(['TaskName', 'Schedule', 'Status'], all.map((t) => [t.name, scheduleOf(t), stateOf(t)])) : ['INFO: There are no scheduled tasks presently available at your access level.'] }
  }
  if (!verb || !wanted) return say('ERROR: Invalid syntax. Use /create, /run, /query, /change or /delete, and name the task with /tn.')
  if (verb === '/create') {
    const every = given['/sc']?.toLowerCase()
    if (!given['/tr'] || (every !== 'daily' && every !== 'onstart')) return say('ERROR: Give the command with /tr, and /sc daily or /sc onstart.')
    if (every === 'daily' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(given['/st'] ?? '')) return say('ERROR: Give the time with /st, as 22:00.')
    if (task && !given['/f']) return say(`ERROR: A task called "${wanted}" already exists. /f replaces it.`)
    return say(`SUCCESS: The scheduled task "${wanted}" has successfully been created.`, addTask(site, { name: wanted, command: given['/tr'], enabled: true, when: every === 'daily' ? given['/st'] : 'startup' }))
  }
  if (!task) return say('ERROR: The system cannot find the file specified.')
  if (verb === '/run') return task.enabled ? say(`SUCCESS: Attempted to run the scheduled task "${task.name}".`, startTask(site, task.name, run)) : say('ERROR: The task is disabled.')
  if (verb === '/delete') return given['/f'] ? say(`SUCCESS: The scheduled task "${task.name}" was successfully deleted.`, removeTask(site, task.name)) : say('Add /f to delete without being asked.')
  if (!given['/enable'] && !given['/disable']) return say('ERROR: Say /enable or /disable.')
  return say(`SUCCESS: The parameters of scheduled task "${task.name}" have been changed.`, change(site, task, { enabled: !!given['/enable'] }))
}

/** The scheduler's part of what was done, as typed and as clicked (see `done` in powershell.ts). */
export function taskSteps(before: Site, after: Site, put: (command: string, click: string) => void) {
  for (const t of tasksOf(after)) {
    const was = find(before, t.name)
    if (!was || was.command !== t.command) put(`schtasks /create /tn "${t.name}" /tr "${t.command.replace(/"/g, "'")}" /sc ${t.when === 'startup' ? 'onstart' : `daily /st ${t.when ?? '00:00'}`}${was ? ' /f' : ''}`, `Task Scheduler: new task ${t.name}`)
    else if (was.enabled !== t.enabled) put(`${t.enabled ? 'Enable' : 'Disable'}-ScheduledTask -TaskName "${t.name}"`, `Task Scheduler: ${t.enabled ? 'enable' : 'disable'} ${t.name}`)
    if (was?.lastRun !== t.lastRun) put(`Start-ScheduledTask -TaskName "${t.name}"`, `Task Scheduler: run ${t.name}`)
  }
  for (const t of tasksOf(before)) if (!find(after, t.name)) put(`Unregister-ScheduledTask -TaskName "${t.name}" -Confirm:$false`, `Task Scheduler: delete ${t.name}`)
}
