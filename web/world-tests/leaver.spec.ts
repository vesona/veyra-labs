/** The job about an account nobody closed, done by typing: ways that close it, and half-right ones. This file holds the answers. */
import { expect, test } from '@playwright/test'
import { RULE } from '../src/security/guessing'
import { jobs, verdict } from '../src/security/jobs'
import { newSession, prompt, type as line, type Session } from '../src/security/shell'
import { sshLines } from '../src/security/sshd'

const job = jobs.find((j) => j.id === 'leaver')!
function typed(text: string, from: Session = newSession(job.start(0))) {
  let session = from
  const out: string[] = []
  for (const one of text.trim().split('\n').map((l) => l.trim())) {
    if (one === '!step') { session = structuredClone(session); job.step.does(session.world); continue }
    // A line that starts with ? answers a password prompt, and is left out when none is up.
    if (one.startsWith('?') && !session.login) continue
    // The rule is judged by the app, which these tests do not run.
    if (one === '!rule') { session = structuredClone(session); session.world.past.push(RULE); continue }
    const next = line(session, one.replace(/^\?/, ''))
    session = next.session
    out.push(one, ...next.out)
  }
  const failed = job.tasks.filter((t) => !t.ok(session.world)).map((t) => t.name)
  return { session, out: out.join('\n'), failed, how: verdict(job, session.world) }
}

const password = job.start(0).accounts!.tfox
const attack = ['ssh testbox', 'ssh tfox@app-1', password, 'sudo useradd -m helper', 'sudo usermod -aG sudo helper', 'echo "helper:Xk9!vq2LmPz" | sudo chpasswd', 'exit', 'exit'].join('\n')
const byKey = 'ssh testbox\nssh -i tfox_key tfox@app-1'
/** Both of Fox's ways, tried from the test box once they are closed. */
const check = `${byKey}\n?wrong\n?wrong\n?wrong\nssh tfox@app-1\n?${password}\n?${password}\n?${password}\nexit`
const admin = (commands: string) => `ssh app-1\n${commands}\nexit`

const ways: [string, string][] = [
  ['an end date', 'sudo usermod -e 1 tfox\nsudo deluser tfox sudo\nsudo userdel -r helper'],
  ['a locked password and no key', 'sudo passwd -l tfox\nsudo rm /home/tfox/.ssh/authorized_keys\nsudo gpasswd -d tfox sudo\nsudo userdel -r helper'],
  ['removing both accounts and keeping the files', 'sudo userdel tfox\nsudo userdel -r helper'],
  ['a shell that lets nobody in', 'sudo usermod -s /usr/sbin/nologin tfox\nsudo deluser tfox sudo\nsudo chage -E 0 helper\nsudo deluser helper sudo'],
]
for (const [name, fix] of ways) {
  test(`closed by ${name}`, () => {
    const got = typed(`${attack}\n!rule\n${admin(fix)}\n${check}\n!step`)
    expect(got.out).not.toMatch(/command not found|not simulated|Bad configuration|failed because/)
    expect(got.failed, got.out).toEqual([])
    expect(got.how).toBe('fixed')
  })
}

test('the attack gets in both ways, and sudo and the account tools write it down', () => {
  const got = typed(attack)
  expect(got.out).not.toMatch(/command not found|not simulated|sudoers/)
  const lines = sshLines(got.session.world.machines['app-1'])
  const said = (program: string) => lines.filter((l) => l.process === program).map((l) => l.message)
  expect(said('sudo').some((m) => m.includes('tfox : TTY=pts/0 ; PWD=/home/tfox ; USER=root ; COMMAND=/usr/sbin/useradd -m helper'))).toBe(true)
  expect(said('useradd')).toContain('new user: name=helper, UID=1004, GID=1004, home=/home/helper, shell=/bin/sh, from=none')
  expect(said('usermod')).toContain("add 'helper' to group 'sudo'")
  expect(got.failed).toHaveLength(4)
  const key = typed(byKey)
  expect(prompt(key.session)).toBe('tfox@app-1:~$')
  expect(typed('exit', key.session).session.at).toBe('testbox')
})

test('a locked password alone leaves the key working', () => {
  const got = typed(`${attack}\n!rule\n${admin('sudo usermod -L tfox\nsudo deluser tfox sudo\nsudo userdel -r helper')}\n${byKey}\nexit\nexit`)
  expect(got.failed).toContain('Nobody can sign in as Fox any more')
  expect(got.out).toContain('Welcome to Ubuntu')
})

test('half-right ways are told apart', () => {
  const after = (fix: string) => typed(`${attack}\n!rule\n${admin(fix)}\n${check}`).failed
  expect(after('sudo userdel -r tfox\nsudo userdel -r helper')).toEqual(['Fox’s files are kept'])
  expect(after('sudo usermod -e 1 tfox\nsudo deluser tfox sudo')).toEqual(['Only you and Marta can use administrator rights'])
  expect(after('sudo userdel tfox\nsudo userdel -r helper\nsudo deluser marta sudo')).toEqual(['You and Marta can still sign in from the office'])
})

test('somebody who is not an administrator is refused by sudo, which writes that down', () => {
  const got = typed(`${byKey}\nsudo useradd x`, typed(`${admin('sudo deluser tfox sudo')}`).session)
  expect(got.out).toContain('tfox is not in the sudoers file.')
  expect(sshLines(got.session.world.machines['app-1']).at(-1)!.message).toContain('user NOT in sudoers')
})
