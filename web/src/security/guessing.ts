/**
 * The job where the learner guesses a password on a server, reads what that left behind, writes a rule that would have
 * warned of it, and closes the way in.
 *
 * This file holds answers.
 */
import { catalog } from './catalog'
import { task, type Job } from './job'
import { HOME, OFFICE, USER, file, machine, service } from './machine'
import { restarted } from './patching'
import { begin } from './services'
import { AUTH, DROPS, GOT_IN, MAIN, REFUSED, TESTBOX, WEAK, YOUR_KEY, guessable, keySignIn, log, takesPassword } from './sshd'
import { DESK, world, type World } from './world'

export const RULE = 'rule-passed'
const SERVER = 'files-1'

const names = ['admin', 'backup', 'office', 'printer', WEAK, 'test']
const words = ['123456', 'password', 'qwerty', 'welcome1', 'letmein', 'admin123', 'scanner123', 'Password1', 'changeme', 'Ashcombe2026']
/** The scanner's password, which is another one each time the job is started. All stand late in the list. */
const weakOf = (round: number) => words[6 + (round % 4)]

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
const passwd = ['root:x:0:0:root:/root:/bin/bash', 'daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin', `${USER}:x:1000:1000:Admin:/home/${USER}:/bin/bash`,
  `${WEAK}:x:1001:1001:Office scanner:/srv/scans:/bin/bash`, 'marta:x:1002:1002:Marta:/home/marta:/bin/bash', 'sshd:x:105:65534::/run/sshd:/usr/sbin/nologin'].join('\n')

const earlier = [['08:02:11', 'Server listening on 0.0.0.0 port 22.', 811], ['08:12:40', `Accepted publickey for ${USER} from ${OFFICE} port 50112 ssh2`, 1204],
  ['08:31:05', `Accepted password for ${WEAK} from ${OFFICE} port 50388 ssh2`, 1377], ['13:02:48', `Accepted password for ${WEAK} from ${OFFICE} port 51940 ssh2`, 1690]] as const

/** The scanner works if it gets in with its password, now and after a restart. */
const scanner = (w: World) => takesPassword(w, WEAK, OFFICE)
const both = (w: World, check: (w: World) => boolean) => check(w) && check(restarted(w))

const job: Job = {
  ...catalog.find((c) => c.id === 'guessing')!,
  lesson: 'password-guessing',
  alertRule: 'ssh-guessing',
  ticket: [
    'Our drawings are on files-1. It is on the internet, and people sign in to it with SSH. Find out what a stranger could do by guessing passwords. You have our permission.',
    'The test box is a computer outside our network. Sign in to it from the laptop with `ssh testbox`. It holds a list of common account names and one of common passwords. From there, try to get into files-1.',
    'Then read what your attempts left on files-1, and write an alert rule that would have warned us.',
    'Last, stop the guessing from working, and check from the test box that it has stopped.',
    'The office scanner signs in as `scans` with its password. Only its supplier can change that password, and they come on Friday. You sign in from the office with your key. Both must keep working.',
  ],
  hints: [
    'Start on the test box: `ls` shows the two lists. A server says nothing about which name was wrong, so try the passwords with more than one name.',
    'On files-1, `sudo less /var/log/auth.log` shows every attempt. Ask what a guesser does that a person who mistypes does not, and in how much time.',
    'Ask who must sign in with a password, and from where. `sudo sshd -T` shows the settings that count, which may not be the ones in the file you opened. `man sshd_config` explains Match and AllowUsers.',
  ],
  opening: ['This is your own laptop in the office. The test box is outside the network: ssh testbox', 'The server is files-1: ssh files-1'],
  start: (round) => {
    const server = machine(SERVER, '192.0.2.10', {
      services: { ssh: service('OpenBSD Secure Shell server') },
      files: {
        [MAIN]: file(sshdConfig), [`${DROPS}50-cloud-init.conf`]: file('PasswordAuthentication yes'), '/etc/passwd': file(passwd), [`${HOME}/.ssh/authorized_keys`]: file(YOUR_KEY, USER, '600'),
        [AUTH]: file(earlier.map(([time, said, pid]) => `2027-01-04T${time}+00:00 ${SERVER} sshd[${pid}]: ${said}`).join('\n'), 'root', '640'),
      },
    })
    const box = machine('testbox', TESTBOX, {
      services: { ssh: service('OpenBSD Secure Shell server') },
      files: { [`${HOME}/names.txt`]: file(names.join('\n'), USER), [`${HOME}/passwords.txt`]: file(words.join('\n'), USER) },
    })
    for (const m of [server, box]) { begin(m, 'ssh'); m.journal = [] }
    return world({
      machines: { [DESK]: machine(DESK, OFFICE), testbox: box, [SERVER]: server },
      signInAt: SERVER, watched: WEAK,
      accounts: { root: 'k3#Vq9!mTz2pLw', [USER]: 'Rn7!cD4qXe1sJu', marta: 'bT5$hY8nQa3vKo', [WEAK]: weakOf(round) },
    })
  },
  sights: (w) => [
    { who: 'The office scanner', shows: scanner(w) ? 'Saves what it scans' : 'Cannot sign in, so nothing is saved', good: scanner(w) },
    { who: 'You, with your key', shows: keySignIn(w) ? 'Can sign in from the office' : 'Cannot sign in', good: keySignIn(w) },
    !w.past.includes(GOT_IN) ? { who: 'A stranger', shows: 'Nobody has tried yet. Try it from the test box' }
      : guessable(w) ? { who: 'A stranger', shows: 'Can go on guessing until a password fits', good: false }
        : { who: 'A stranger', shows: 'Cannot try the scanner’s password any more', good: true },
  ],
  step: {
    label: 'Let a day pass',
    does: (w) => {
      w.steps += 1
      const pid = 3000 + w.steps * 11
      if (scanner(w)) { log(w, `Accepted password for ${WEAK} from ${OFFICE} port ${52000 + w.steps} ssh2`, pid, 8); w.told.push(`Day ${w.steps}: the office scanner saved the morning’s scans.`) }
      else { log(w, `Connection closed by authenticating user ${WEAK} ${OFFICE} port ${52000 + w.steps} [preauth]`, pid, 8); w.told.push(`Day ${w.steps}: the office scanner could not sign in. The morning’s scans are not saved.`) }
    },
  },
  tasks: [
    task('A stranger’s guessing got in, in your test', (w) => w.past.includes(GOT_IN),
      (w) => (guessable(w) ? 'No sign-in with a password has come from the test box.' : 'No sign-in with a password has come from the test box, and it is closed now. Start again to see it.')),
    task('An alert rule warns about guessing', (w) => w.past.includes(RULE), 'No rule has passed yet. It is below what is seen from outside.'),
    task('A stranger can no longer guess a way in', (w) => !guessable(w) && !guessable(restarted(w)),
      (w) => (guessable(w) ? 'A computer outside the office can still try the scanner’s password.' : 'It holds now, but not after files-1 restarts.')),
    task('The office scanner can still sign in', (w) => both(w, scanner), 'The scanner cannot sign in with its password, now or after a restart.'),
    task('You can still sign in from the office', (w) => both(w, keySignIn), 'Your key does not get you in from the office, now or after a restart.'),
    task('You checked from outside that it has stopped', (w) => w.past.includes(REFUSED) && !guessable(w),
      'No attempt from the test box has failed since guessing was stopped.'),
  ],
  after: [
    'Several ways work: let only the office reach port 22 in `ufw`, or switch password sign-in off and allow it again in a `Match Address` block, or name who may sign in from where with `AllowUsers`.',
    'On Friday, give the scanner a long password, or better a key. A short password behind a firewall is still a short password.',
  ],
}
export const guessingJobs: Job[] = [job]
