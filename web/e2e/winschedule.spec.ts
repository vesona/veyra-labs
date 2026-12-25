import { expect, test } from '@playwright/test'
import { jobs, stockFault } from '../src/cases/clinicSite'
import { done, run } from '../src/cases/powershell'
import type { Site } from '../src/site/model'

// Task Scheduler on the server, with no browser: a task's command does what it does when typed.
const after = (site: Site, ...lines: string[]) => lines.reduce((s, line) => run(s, line).site, site)
const out = (site: Site, line: string) => run(site, line).out.join('\n')

test('a task is made, run, disabled and deleted', () => {
  const site = jobs.account.site()
  const made = after(site, 'schtasks /create /tn Stock /tr "powershell -Command Start-Service ClinicStock" /sc daily /st 07:00')
  expect(out(made, 'Get-ScheduledTask')).toContain('Ready')
  expect(stockFault(made)).toBeTruthy()
  const ran = after(made, 'Start-ScheduledTask -TaskName Stock')
  expect(stockFault(ran)).toBeUndefined()
  expect(out(ran, 'Get-ScheduledTaskInfo -TaskName Stock')).toContain('LastTaskResult : 0')
  expect(done(made, ran).map((s) => s.command)).toContain('Start-ScheduledTask -TaskName "Stock"')
  const off = after(made, 'Disable-ScheduledTask -TaskName Stock')
  expect(out(off, 'schtasks /run /tn Stock')).toContain('disabled')
  expect(after(ran, 'schtasks /delete /tn Stock /f').devices.server.scheduled).toBeUndefined()
})

test('a task that fails says so, and one cannot start tasks', () => {
  const site = jobs.share.site()
  const bad = after(site, 'schtasks /create /tn Bad /tr "Start-Service Nothing" /sc onstart', 'schtasks /run /tn Bad')
  expect(out(bad, 'Get-ScheduledTaskInfo -TaskName Bad')).toContain('LastTaskResult : 1')
  const loop = after(site, 'schtasks /create /tn Loop /tr "schtasks /run /tn Loop" /sc onstart', 'schtasks /run /tn Loop')
  expect(loop.devices.server.scheduled?.[0].ok).toBe(false)
  expect(out(site, 'schtasks /create /tn x /tr hostname /sc daily')).toContain('/st')
})
