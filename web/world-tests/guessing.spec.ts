/** The job about guessed passwords, done by typing: ways that close it, and half-right ones. This file holds the answers. */
import { expect, test } from '@playwright/test'
import { jobs, verdict } from '../src/security/jobs'
import { RULE } from '../src/security/guessing'
import { newSession, prompt, type as line, type Session } from '../src/security/shell'
import { sshLines } from '../src/security/sshd'

const job = jobs.find((j) => j.id === 'guessing')!
function typed(text: string, from: Session = newSession(job.start(0))) {
  let session = from
  const out: string[] = []
  for (const one of text.trim().split('\n').map((l) => l.trim())) {
    if (one === '!step') { session = structuredClone(session); job.step.does(session.world); continue }
    // The rule is judged by the app, which these tests do not run.
    if (one === '!rule') { session = structuredClone(session); session.world.past.push(RULE); continue }
    const next = line(session, one)
    session = next.session
    out.push(one, ...next.out)
  }
  const failed = job.tasks.filter((t) => !t.ok(session.world)).map((t) => t.name)
  return { session, out: out.join('\n'), failed, how: verdict(job, session.world) }
}

const password = (round: number) => job.start(round).accounts!.scans
const attack = ['ssh testbox', 'ssh scans@files-1', '123456', 'password', 'qwerty', 'ssh scans@files-1', 'welcome1', 'letmein', password(0)].join('\n')
const check = 'ssh testbox\nssh scans@files-1\n'

const ways: [string, string, string][] = [
  ['a firewall that lets in the office', `ssh files-1
    sudo ufw allow from 203.0.113.40 to any port 22 proto tcp
    sudo ufw --force enable
    exit`, 'exit'],
  ['passwords only from the office', `ssh files-1
    printf 'PasswordAuthentication no\\nMatch Address 203.0.113.40\\n    PasswordAuthentication yes\\n' | sudo tee /etc/ssh/sshd_config.d/10-office.conf
    sudo sshd -t
    sudo systemctl reload ssh
    exit`, 'exit'],
  ['naming who may sign in from where', `ssh files-1
    echo 'AllowUsers you scans@203.0.113.40' | sudo tee /etc/ssh/sshd_config.d/10-who.conf
    sudo systemctl restart sshd
    exit`, `${password(0)}\nexit`],
]

for (const [name, fix, last] of ways) {
  test(`closed by ${name}`, () => {
    const got = typed(`${attack}\nexit\n!rule\n${fix}\n${check}${last}\n!step`)
    expect(got.out).not.toMatch(/command not found|not simulated|Bad configuration|failed because/)
    expect(got.failed, got.out).toEqual([])
    expect(got.how).toBe('fixed')
  })
}

test('the attack gets in, is written down, and passwords are not echoed into the log', () => {
  const got = typed(attack)
  expect(got.out).toContain('You are in, as scans.')
  const lines = sshLines(got.session.world.machines['files-1']).map((l) => l.message)
  expect(lines.filter((m) => m.startsWith('Failed password for scans from 198.51.100.23'))).toHaveLength(5)
  expect(lines.some((m) => m.startsWith('Accepted password for scans from 198.51.100.23'))).toBe(true)
  expect(JSON.stringify(lines)).not.toContain(password(0))
  expect(got.failed).toHaveLength(3)
  for (let round = 0; round < 6; round++) expect(verdict(job, job.start(round))).toBe('broken')
})

test('the server shows its records', () => {
  const got = typed(`ssh testbox\nssh admin@files-1\nx\ny\nz\nexit\nssh files-1\nsudo journalctl -u ssh\nsudo grep Invalid /var/log/auth.log\nsudo sshd -T`)
  expect(got.out).toContain('Permission denied (publickey,password).')
  expect(got.out).toContain('Failed password for invalid user admin from 198.51.100.23')
  expect(got.out).toMatch(/T18:\d\d:\d\d\+00:00 files-1 sshd\[\d+\]: Invalid user admin/)
  expect(got.out).toContain('passwordauthentication yes')
  expect(prompt(typed('ssh testbox\nssh scans@files-1').session)).toBe("scans@files-1's password:")
})

const closed = `${attack}\nexit\n!rule\nssh files-1\n`
const falls = (fix: string, names: RegExp[]) => {
  const { failed, out } = typed(`${closed}${fix}\nexit\n${check}x\ny\nz\nexit`)
  for (const name of names) expect(failed.some((f) => name.test(f)), `${name} should fail: ${failed.join(' | ')}\n${out}`).toBe(true)
  expect(failed.length, failed.join(' | ')).toBe(names.length)
}

test('the main file alone changes nothing, because another is read first', () => {
  falls("sudo sed -i '$ s/$/\\nPasswordAuthentication no/' /etc/ssh/sshd_config\nsudo systemctl reload ssh", [/stranger can no longer/, /checked from outside/])
})
test('no passwords at all stops the scanner', () => {
  falls("echo 'PasswordAuthentication no' | sudo tee /etc/ssh/sshd_config.d/10-no.conf\nsudo systemctl reload ssh", [/scanner can still/])
})
test('settings that were never loaded do nothing', () => {
  // After a restart they would, and then the scanner is shut out.
  falls("echo 'AllowUsers you' | sudo tee /etc/ssh/sshd_config.d/10-no.conf", [/stranger can no longer/, /checked from outside/, /scanner can still/])
})
test('blocking only the test box leaves everybody else', () => {
  falls('sudo ufw deny from 198.51.100.23\nsudo ufw allow 22/tcp\nsudo ufw --force enable', [/stranger can no longer/, /checked from outside/])
})
test('a firewall that shuts you out', () => {
  falls('sudo ufw --force enable', [/scanner can still/, /You can still sign in/])
})
test('a broken file is not loaded', () => {
  const got = typed(`ssh files-1\necho 'PasswordAuthentication maybe' | sudo tee /etc/ssh/sshd_config.d/10-x.conf\nsudo sshd -t\nsudo systemctl reload ssh`)
  expect(got.out).toContain('unsupported option "maybe".')
  expect(got.out).toContain('Job for ssh.service failed.')
})
