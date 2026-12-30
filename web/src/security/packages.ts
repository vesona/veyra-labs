/** apt and dpkg on the security jobs' servers. What they print follows apt 2.8 on Ubuntu 24.04. */
import { bad, ok, read } from '../terminal/text'
import type { Done } from '../terminal/bash'
import type { Machine } from './machine'
import { begin } from './services'
import { run } from './shell'
import { halted, needsRoot, type Program, type Work } from './work'
import { DESK } from './world'

const KERNEL = 'linux-image-generic'
const waiting = (m: Machine) => Object.keys(m.packs).filter((n) => m.packs[n].version !== m.packs[n].newest).sort()
const reading = ['Reading package lists... Done', 'Building dependency tree... Done', 'Reading state information... Done']
const release = (version: string) => /^(\d+\.\d+\.\d+-\d+)/.exec(version)![1]

/** Puts the newest version in, and does what the package does afterwards. */
function upgrade(w: Work, names: string[]): string[] {
  const { m } = w, out: string[] = []
  for (const n of names) {
    const p = m.packs[n]
    out.push(`Unpacking ${n} (${p.newest}) over (${p.version}) ...`)
    p.version = p.newest
  }
  for (const n of names) {
    const p = m.packs[n]
    out.push(`Setting up ${n} (${p.version}) ...`)
    if (n === KERNEL) { m.kernel.next = `${release(p.version)}-generic`; m.files['/var/run/reboot-required'] = { text: '*** System restart required ***\n', owner: 'root', mode: '644' } }
    // A package restarts its own service, when that was running.
    const s = p.service ? m.services[p.service] : undefined
    if (s?.active) { halted(w, p.service!); if (!begin(m, p.service!)) out.push(`Job for ${p.service}.service failed because the control process exited with error code.`) }
  }
  return m.kernel.runs === m.kernel.next ? [...out, '', 'No services need to be restarted.']
    : [...out, '', 'Pending kernel upgrade!', `Running kernel version:`, `  ${m.kernel.runs}`, 'Diagnostics:', `  The currently running kernel version is not the expected kernel version ${m.kernel.next}.`]
}

function apt(w: Work, name: string): Done {
  const { given, loose: [what = '', ...asked] } = read(w.words, ['-o', '-t']), { m } = w, yes = '-y' in given || '--yes' in given || '--assume-yes' in given, dry = '-s' in given || '--dry-run' in given || '--simulate' in given
  const plain = asked.map((a) => a.split('=')[0])
  if (what === 'list') {
    if (!('--upgradable' in given) && !('--installed' in given)) return bad('apt list --upgradable and apt list --installed are simulated here.')
    const names = '--upgradable' in given ? waiting(m) : Object.keys(m.packs).sort()
    return ok('Listing... Done', ...names.filter((n) => !plain.length || plain.includes(n)).map((n) => ('--upgradable' in given ? `${n}/noble-updates,noble-security ${m.packs[n].newest} amd64 [upgradable from: ${m.packs[n].version}]` : `${n}/noble,now ${m.packs[n].version} amd64 [installed]`)))
  }
  if (what === 'changelog') { const p = m.packs[plain[0]]; return p?.changes ? ok(...p.changes) : bad(p ? `The change log of ${plain[0]} is not simulated here.` : `E: Unable to locate package ${plain[0] ?? ''}`) }
  if (what === 'policy' || what === 'show') return policy(m, plain)
  if (!['update', 'install', 'upgrade', 'full-upgrade', 'dist-upgrade', 'remove', 'purge'].includes(what)) return bad(what ? `${name} ${what} is not simulated here.` : `usage: ${name} [options] command`)
  const no = needsRoot(w, 'E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)')
  if (no && !dry) return { ...no, out: [...no.out, 'E: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?'] }
  if (what === 'update') return ok('Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease', 'Hit:2 http://archive.ubuntu.com/ubuntu noble-updates InRelease', 'Hit:3 http://security.ubuntu.com/ubuntu noble-security InRelease', ...reading, waiting(m).length ? `${waiting(m).length} package${waiting(m).length > 1 ? 's' : ''} can be upgraded. Run 'apt list --upgradable' to see them.` : 'All packages are up to date.')
  const gone = plain.find((n) => !m.packs[n])
  if (gone) return bad(...reading, `E: Unable to locate package ${gone}`)
  if (what === 'remove' || what === 'purge') return bad('Removing packages is not part of these jobs, and is not simulated here.')
  if (asked.some((a, i) => a.includes('=') && a.split('=')[1] !== m.packs[plain[i]].newest)) return bad(...reading, `E: Version '${asked.find((a) => a.includes('='))!.split('=')[1]}' for '${plain[0]}' was not found`)
  const all = what === 'install' ? plain : waiting(m)
  if (what === 'install' && !all.length) return ok(...reading, '0 upgraded, 0 newly installed, 0 to remove and ' + `${waiting(m).length} not upgraded.`)
  // apt-get upgrade never adds a package, and a new kernel is one. apt upgrade does.
  const back = all.filter((n) => m.packs[n].version !== m.packs[n].newest && ((m.packs[n].held && what !== 'install') || (n === KERNEL && name === 'apt-get' && what === 'upgrade')))
  const held = what === 'install' ? all.filter((n) => m.packs[n].held && m.packs[n].version !== m.packs[n].newest) : []
  const now = all.filter((n) => m.packs[n].version !== m.packs[n].newest && !back.includes(n)), newest = what === 'install' ? all.filter((n) => !now.includes(n)) : []
  const summary = [...reading, ...newest.map((n) => `${n} is already the newest version (${m.packs[n].version}).`), ...(back.length ? ['The following packages have been kept back:', `  ${back.join(' ')}`] : []), ...(now.length ? ['The following packages will be upgraded:', `  ${now.join(' ')}`] : []),
    `${now.length} upgraded, ${now.includes(KERNEL) ? 1 : 0} newly installed, 0 to remove and ${waiting(m).length - now.length} not upgraded.`]
  if (held.length) return bad(...summary, 'E: Held packages were changed and -y was used without --allow-change-held-packages.')
  if (!now.length || dry) return ok(...summary, ...(dry ? now.map((n) => `Inst ${n} [${m.packs[n].version}] (${m.packs[n].newest} Ubuntu:24.04/noble-updates [amd64])`) : []))
  // As apt does, it asks only when more happens than was typed.
  if (!yes && (what !== 'install' || now.includes(KERNEL))) {
    w.session.ask = { text: 'Do you want to continue? [Y/n]', line: `sudo ${name} -y ${what} ${plain.join(' ')}`, no: ['Abort.'] }
    return ok(...summary)
  }
  return ok(...summary, ...upgrade(w, now))
}
function policy(m: Machine, names: string[]): Done {
  return ok(...names.flatMap((n) => { const p = m.packs[n]; return p ? [`${n}:`, `  Installed: ${p.version}`, `  Candidate: ${p.newest}`] : [`N: Unable to locate package ${n}`] }))
}
function hold(w: Work): Done {
  const [what, ...names] = w.words
  if (what === 'showhold') return ok(...Object.keys(w.m.packs).filter((n) => w.m.packs[n].held))
  if (what !== 'hold' && what !== 'unhold') return bad('apt-mark hold, unhold and showhold are simulated here.')
  const no = needsRoot(w, 'E: Could not create temporary file for /var/lib/apt/extended_states')
  if (no) return no
  const gone = names.find((n) => !w.m.packs[n])
  if (gone) return bad(`E: Unable to locate package ${gone}`)
  for (const n of names) w.m.packs[n].held = what === 'hold'
  return ok(...names.map((n) => (what === 'hold' ? `${n} set on hold.` : `Canceled hold on ${n}.`)))
}
function dpkg(w: Work): Done {
  const { given, loose } = read(w.words, []), names = Object.keys(w.m.packs).filter((n) => !loose.length || loose.some((l) => new RegExp(`^${l.replaceAll('*', '.*')}$`).test(n))).sort()
  if (!names.length) return bad(`dpkg-query: no packages found matching ${loose[0]}`)
  if ('-l' in given) return ok('||/ Name                 Version                              Architecture', '+++-====================-====================================-============', ...names.map((n) => `ii  ${n.padEnd(20)} ${w.m.packs[n].version.padEnd(36)} amd64`))
  if ('-s' in given && loose.length) return ok(...names.flatMap((n) => [`Package: ${n}`, 'Status: install ok installed', `Version: ${w.m.packs[n].version}`]))
  return bad('dpkg -l lists the installed packages, and dpkg -s shows one.')
}

const onServers = (m: Machine) => m.name !== DESK
export const packagePrograms: Record<string, Program> = {
  apt: { run: (w) => apt(w, 'apt'), only: onServers }, 'apt-get': { run: (w) => apt(w, 'apt-get'), only: onServers },
  'apt-cache': { run: (w) => (w.words[0] === 'policy' ? policy(w.m, w.words.slice(1)) : bad('apt-cache policy is simulated here.')), only: onServers },
  'apt-mark': { run: hold, only: onServers },
  dpkg: { run: dpkg, only: onServers },
  'unattended-upgrade': { run: (w) => run(w.session, ['apt', 'upgrade', '-y'], undefined, w.root), only: onServers },
}
