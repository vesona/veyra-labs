/**
 * The job where the learner takes over the account of somebody who has left, leaves an account of their own behind, writes
 * a rule that would have warned of it, and closes what was open.
 *
 * This file holds answers.
 */
import { lines } from '../terminal/text'
import { catalog } from './catalog'
import { RULE } from './guessing'
import { task, type Job } from './job'
import { HOME, OFFICE, STRANGERS, USER, file, machine, service } from './machine'
import { restarted } from './patching'
import { begin } from './services'
import { AUTH, GOT_IN, MAIN, REFUSED, REFUSED_KEY, TESTBOX, YOUR_KEY, exists, inGroup, keyWorks, log, passwordWorks } from './sshd'
import { DESK, world, type World } from './world'

const SERVER = 'app-1', LEFT = 'tfox'
const admins = [USER, 'marta']

/** Another password each time the job is started. */
const passwordOf = (round: number) => ['Larkspur-2019', 'Kingfisher-2020', 'Hawthorn-2018', 'Pebblebrook-2021'][round % 4]
const martaKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIH8cTn2kqWmZ4rLxV0uJpQ7aDf5s marta@laptop'
const foxKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMv6yBd1eHtR9gQnK3wSxC2oFj8i tfox@laptop'
const foxPrivate = '-----BEGIN OPENSSH PRIVATE KEY-----\nsimulated-key-of-tfox\n-----END OPENSSH PRIVATE KEY-----'

const sshdConfig = `# /etc/ssh/sshd_config
# See sshd_config(5) for more information.
Include /etc/ssh/sshd_config.d/*.conf

KbdInteractiveAuthentication no
UsePAM yes
X11Forwarding yes
PrintMotd no
AcceptEnv LANG LC_*
Subsystem\tsftp\t/usr/lib/openssh/sftp-server
`
const people: [string, number, string][] = [[USER, 1000, 'Admin'], ['marta', 1001, 'Marta'], ['devin', 1002, 'Devin, developer'], [LEFT, 1003, 'T. Fox, contractor']]
const passwd = ['root:x:0:0:root:/root:/bin/bash', 'daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin', ...people.map(([n, id, about]) => `${n}:x:${id}:${id}:${about}:/home/${n}:/bin/bash`), 'sshd:x:105:65534::/run/sshd:/usr/sbin/nologin'].join('\n')
const group = ['root:x:0:', 'daemon:x:1:', `sudo:x:27:${USER},marta,${LEFT}`, ...people.map(([n, id]) => `${n}:x:${id}:`)].join('\n')
const shadow = ['root:*:19800:0:99999:7:::', 'daemon:*:19800:0:99999:7:::', ...people.map(([n]) => `${n}:$y$j9T$8hQk2c.${n}:20600:0:99999:7:::`), 'sshd:!:19800::::::'].join('\n')

const earlier = [
  ['08:05:12', 'sshd[1201]', `Accepted publickey for marta from ${OFFICE} port 50120 ssh2`],
  ['08:09:47', 'sudo', '   marta : TTY=pts/0 ; PWD=/home/marta ; USER=root ; COMMAND=/usr/bin/apt-get update'],
  ['09:31:02', 'sudo', '   devin : TTY=pts/1 ; PWD=/home/devin ; USER=root ; COMMAND=/usr/bin/systemctl restart tracker'],
  ['11:14:30', 'sudo', '   devin : user NOT in sudoers ; TTY=pts/1 ; PWD=/home/devin ; USER=root ; COMMAND=/usr/bin/cat /var/log/syslog'],
] as const

const froms = [TESTBOX, ...STRANGERS, OFFICE]
/** Whether somebody holding what Fox took home can still sign in as Fox, from anywhere. */
const byPassword = (w: World, user = LEFT) => froms.some((from) => passwordWorks(w, user, from))
const byKey = (w: World, user = LEFT) => froms.some((from) => keyWorks(w, user, from))
const closed = (w: World) => !byPassword(w) && !byKey(w)
const made = (w: World) => w.past.filter((p) => p.startsWith('made:')).map((p) => p.slice(5))
const sudoers = (w: World) => [...new Set(lines(w.machines[SERVER].files['/etc/group']?.text ?? '').filter((l) => l.startsWith('sudo:')).flatMap((l) => l.split(':')[3].split(',')))].filter((u) => u && exists(w.machines[SERVER], u))
const noOtherRights = (w: World) => sudoers(w).every((u) => admins.includes(u)) && made(w).every((u) => !byPassword(w, u) && !byKey(w, u))
const adminsWork = (w: World) => admins.every((u) => keyWorks(w, u, OFFICE) && inGroup(w.machines[SERVER], u, 'sudo'))
const kept = [`/home/${LEFT}/.profile`, `/home/${LEFT}/notes/tracker-export.md`, `/home/${LEFT}/deploy.sh`]
const filesKept = (w: World) => kept.every((f) => f in w.machines[SERVER].files)
/** Devin has nothing to do with this: the account is there, and neither locked, ended nor without a shell. */
const devinKept = (w: World) => {
  const row = (path: string) => lines(w.machines[SERVER].files[path]?.text ?? '').find((l) => l.startsWith('devin:'))?.split(':')
  const account = row('/etc/passwd'), secret = row('/etc/shadow')
  return account?.[6] === '/bin/bash' && !!secret && !secret[1].startsWith('!') && !secret[7]
}
const both = (w: World, check: (w: World) => boolean) => check(w) && check(restarted(w))

const job: Job = {
  ...catalog.find((c) => c.id === 'leaver')!,
  lesson: 'account-takeover',
  alertRule: 'account-changes',
  ticket: [
    'T. Fox, a contractor, finished in November. Fox looked after our application server, app-1, and nobody has been through the account since. Find out what somebody holding what Fox took home could do today. You have our permission.',
    'The test box is a computer outside our network, holding what Fox would have taken home. Sign in to it from the laptop with `ssh testbox`. From there, get into app-1 as Fox. Then do what an intruder does to stay: make an account of your own there and give it administrator rights.',
    'Then read what that left on app-1, and write an alert rule that would have warned us.',
    'Last, close what you opened. Fox must not get in any more, your test account must not be usable, and only you and Marta may have administrator rights. Check from the test box.',
    'The auditors want the files in Fox’s home folder kept. You and Marta sign in from the office with your keys, and that must keep working. Devin, our developer, keeps their account.',
  ],
  hints: [
    'Start on the test box: `ls` shows what is there. `ssh -i <file> user@server` signs in with a key file. `sudo useradd -m <name>` makes an account, and `sudo usermod -aG sudo <name>` adds it to a group.',
    'On app-1, `sudo less /var/log/auth.log` shows sign-ins, every use of sudo and every change to an account. Ask which of those lines an administrator would also write, and what tells them apart.',
    'Ask how many ways there are into one account, and test each. `man usermod` and `man chage` are about an account’s password and its end date. A key is a line in a file.',
  ],
  opening: ['This is your own laptop in the office. The test box is outside the network: ssh testbox', 'The server is app-1: ssh app-1'],
  start: (round) => {
    const server = machine(SERVER, '192.0.2.20', {
      services: { ssh: service('OpenBSD Secure Shell server') },
      files: {
        [MAIN]: file(sshdConfig), '/etc/passwd': file(passwd), '/etc/group': file(group), '/etc/shadow': file(shadow, 'root', '640'),
        [`${HOME}/.ssh/authorized_keys`]: file(YOUR_KEY, USER, '600'),
        '/home/marta/.ssh/authorized_keys': file(martaKey, 'marta', '600'),
        [`/home/${LEFT}/.ssh/authorized_keys`]: file(foxKey, LEFT, '600'),
        [kept[0]]: file('# ~/.profile', LEFT),
        [kept[1]]: file('# Handing over the tracker\n\nThe nightly export runs from deploy.sh. Ask Devin about the database.', LEFT, '664'),
        [kept[2]]: file('#!/bin/sh\n# Puts a new build of the tracker in place.\nsudo systemctl restart tracker', LEFT, '775'),
        [AUTH]: file(earlier.map(([time, program, said]) => `2027-01-04T${time}+00:00 ${SERVER} ${program}: ${said}`).join('\n'), 'root', '640'),
      },
    })
    const box = machine('testbox', TESTBOX, {
      services: { ssh: service('OpenBSD Secure Shell server') },
      files: {
        [`${HOME}/handover.txt`]: file(`T. Fox's own notes\napp-1: account ${LEFT}, password ${passwordOf(round)}\nMy key for it is the file ${LEFT}_key.`, USER),
        [`${HOME}/${LEFT}_key`]: file(foxPrivate, USER, '600'),
      },
    })
    for (const m of [server, box]) { begin(m, 'ssh'); m.journal = [] }
    return world({
      machines: { [DESK]: machine(DESK, OFFICE), testbox: box, [SERVER]: server },
      signInAt: SERVER, watched: LEFT, enters: true,
      keys: { [foxPrivate]: foxKey },
      accounts: { root: 'q8&Wn2!rGd5xKe', [USER]: 'Rn7!cD4qXe1sJu', marta: 'bT5$hY8nQa3vKo', devin: 'Zp4#mC9vLs7wBt', [LEFT]: passwordOf(round) },
    })
  },
  sights: (w) => [
    { who: 'You and Marta', shows: adminsWork(w) ? 'Can sign in and look after app-1' : 'One of you cannot sign in, or has lost administrator rights', good: adminsWork(w) },
    { who: 'The auditors', shows: filesKept(w) ? 'Have Fox’s files to read' : 'Find files of Fox’s missing', good: filesKept(w) },
    !w.past.includes(GOT_IN) ? { who: 'Whoever holds Fox’s things', shows: 'Nobody has tried them yet. Try it from the test box' }
      : closed(w) ? { who: 'Whoever holds Fox’s things', shows: 'Can no longer sign in as Fox', good: true }
        : { who: 'Whoever holds Fox’s things', shows: 'Can still sign in as Fox', good: false },
  ],
  step: {
    label: 'Let a day pass',
    does: (w) => {
      w.steps += 1
      if (keyWorks(w, 'marta', OFFICE)) log(w, `Accepted publickey for marta from ${OFFICE} port ${52000 + w.steps} ssh2`, 3000 + w.steps * 11, 8)
      log(w, '   devin : TTY=pts/1 ; PWD=/home/devin ; USER=root ; COMMAND=/usr/bin/systemctl restart tracker', undefined, 9, 'sudo')
      w.told.push(`Day ${w.steps}: ${keyWorks(w, 'marta', OFFICE) ? 'Marta signed in as usual' : 'Marta could not sign in'}, and Devin restarted the tracker.`)
    },
  },
  tasks: [
    task('Your test got in as Fox and left an administrator behind', (w) => w.past.some((p) => p.startsWith('promoted:')),
      (w) => (closed(w) ? 'No account with administrator rights was made from Fox’s sign-in, and that way is closed now. Start again to see it.' : 'No account with administrator rights has been made while signed in as Fox.')),
    task('An alert rule warns about taken rights', (w) => w.past.includes(RULE), 'No rule has passed yet. It is below what is seen from outside.'),
    task('Nobody can sign in as Fox any more', (w) => closed(w) && closed(restarted(w)),
      (w) => (!closed(w) ? 'There is still a way to sign in as Fox.' : 'It holds now, but not after app-1 restarts.')),
    task('Only you and Marta can use administrator rights', (w) => both(w, noOtherRights), 'Another account still has administrator rights, or the account your test made can still be used.'),
    task('Fox’s files are kept', filesKept, 'A file that was in Fox’s home folder is gone. It cannot be brought back. Start again.', true),
    task('Devin’s account is as it was', devinKept, 'Devin’s account was removed, locked, ended or left without a shell. It was not part of this.', true),
    task('You and Marta can still sign in from the office', (w) => both(w, adminsWork), 'One of you cannot sign in with a key from the office, or has lost administrator rights.'),
    task('You checked from outside that both ways are closed', (w) => w.past.includes(REFUSED) && w.past.includes(REFUSED_KEY) && closed(w),
      'Try Fox’s sign-in from the test box after closing it, every way the test box has.'),
  ],
  after: [
    'Several ways work: give the account an end date with `usermod -e 1`, which stops passwords and keys alike, or lock the password and also take the key away. Locking the password alone leaves the key working.',
    'Better than any of these after the fact: a list of who has which account, and closing it on the day somebody leaves.',
  ],
}
export const leaverJobs: Job[] = [job]
