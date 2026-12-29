/**
 * A provider line that drops and comes back. The monitor stops alerting while it flaps, so it looks finished when it is
 * not, and it goes down for longer in the middle of the dispatch run. Beside it, a port that is off on purpose.
 */
import { row, type Incident } from './engine'

export type Flapping = {
  onBackup: boolean
  /** When the provider was given enough to find the fault, and when they were merely told. Zero is never. */
  evidenceAt: number
  toldProviderAt: number
  watching: boolean
  history: boolean
  dana?: 'honest' | 'fine' | 'shrug'
  handover: string[]
  portOn: boolean
  restarted: boolean
}

const DROPS = [4, 9, 15, 22]
const LONG = 38
const REPAIR = 25

const mended = (f: Flapping, now: number) => !!f.evidenceAt && now >= Math.max(f.evidenceAt + REPAIR, 55)
export const mainDown = (f: Flapping, now: number) => !mended(f, now) && (DROPS.includes(now) || now >= LONG)

export const flapping: Incident<Flapping> = {
  id: 'flapping',
  title: 'The line that keeps coming back',
  about: 'An alert on the warehouse’s line cleared by itself. The dispatch run is at 15:00.',
  brief: 'The monitor raised “Warehouse main line down” at 14:18. It cleared after under a minute. Dana’s team sends the day’s parcels to the carrier over this line from 15:00.',
  opens: 14 * 60 + 20,
  length: 60,
  start: { onBackup: false, evidenceAt: 0, toldProviderAt: 0, watching: false, history: false, handover: [], portOn: false, restarted: false },
  events: [
    { at: LONG, run: (f) => ({ said: f.watching && !f.onBackup ? 'Your check pages you: the warehouse main line is down, and this time it is staying down.' : undefined }) },
    { at: LONG + 3, run: (f) => ({ said: f.onBackup ? undefined : 'Dana: “Nothing will send. The carrier’s page just spins. We have a lorry coming.”' }) },
    { at: 30, run: (f) => ({ said: f.toldProviderAt && !f.evidenceAt ? 'Larkline: “We tested the circuit and it is up. No fault found. Send us times if it happens again.”' : undefined }) },
  ],
  board: (f, now) => [
    { name: 'Warehouse main line', tone: mainDown(f, now) ? 'bad' : 'good', note: mainDown(f, now) ? 'Down' : f.history && !mended(f, now) ? 'Up now, but it has been dropping' : 'Up' },
    { name: 'Warehouse backup line', tone: 'good', note: f.onBackup ? 'In use, 30 Mbit' : 'Standing by, 30 Mbit' },
    { name: 'Warehouse router, port 2', tone: f.portOn ? 'warn' : 'bad', note: f.portOn ? 'Turned on' : 'Down' },
    { name: 'Dispatch can send', tone: !f.onBackup && mainDown(f, now) ? 'bad' : 'good', note: !f.onBackup && mainDown(f, now) ? 'No' : 'Yes' },
  ],
  hurting: (f, now) => !f.onBackup && mainDown(f, now) ? 8 : 0,
  acts: [
    { id: 'history', group: 'Look', label: 'Open the line’s history', minutes: 2, run: () => ({ facts: { history: true }, said: 'Main line: down four times in the last 20 minutes, each under a minute. The monitor sent one notice that the line is flapping (changing state too often) and has held back alerts since.' }) },
    { id: 'interfaces', group: 'Look', label: 'Check the router’s interfaces', minutes: 2, run: (_, now) => ({ said: `The WAN interface is ${mainDown(_, now) ? 'up, line protocol down' : 'up, line protocol up'}. Port 2 is “administratively down”: somebody turned it off with a command. That is not a fault by itself.` }) },
    { id: 'calendar', group: 'Look', label: 'Read the change record for port 2', minutes: 1, run: () => ({ said: 'Yesterday: “Old bay camera link removed. Port 2 shut. Leave it off.”' }) },
    { id: 'backup', group: 'Change', label: 'Move the warehouse to the backup line', minutes: 2, show: (f) => !f.onBackup, run: () => ({ facts: { onBackup: true }, said: 'The warehouse is on the backup line. It is slower, but enough for dispatch.' }) },
    { id: 'main', group: 'Change', label: 'Move the warehouse back to the main line', minutes: 2, show: (f) => f.onBackup, run: (f, now) => ({ facts: { onBackup: false }, said: mended(f, now) ? 'The warehouse is back on the main line, which has been repaired.' : 'The warehouse is back on the main line. Nothing shows that it has been repaired.' }) },
    { id: 'reboot', group: 'Change', label: 'Restart the warehouse router', minutes: 5,
      // All eight at the warehouse, whether or not the line had stopped them already.
      stops: (f, now) => 8 - flapping.hurting(f, now), run: () => ({ facts: { restarted: true }, said: 'The router came back after a few minutes. Everything on the site stopped while it did, and the line’s log is gone.' }) },
    { id: 'port', group: 'Change', label: 'Turn port 2 back on', minutes: 1, run: () => ({ facts: { portOn: true }, said: 'Port 2 is on. It was turned off on purpose.' }) },
    {
      id: 'provider', group: 'People', label: 'Open a fault with Larkline, the provider', minutes: 5, many: true,
      choices: [
        { id: 'circuit', text: 'The circuit number for the warehouse' },
        { id: 'times', text: 'The times of each drop' },
        { id: 'logs', text: 'The router’s log lines for the WAN interface' },
        { id: 'broken', text: '“Urgent: the circuit is faulty, please send an engineer today”' },
      ],
      run: (f, now, picked) => {
        // The times are in the line's history, so they cannot be given before it has been read.
        const enough = picked.includes('circuit') && picked.includes('times') && f.history
        return {
          facts: { toldProviderAt: f.toldProviderAt || now, evidenceAt: f.evidenceAt || (enough ? now : 0) },
          said: enough ? 'Larkline: “Reference LK-4471. With those times we can see errors on our side. An engineer is on it.”'
            : picked.includes('times') && !f.history ? 'Larkline: “Reference LK-4471. At what times did it drop?” You have not looked them up yet.'
              : 'Larkline: “Reference LK-4471. The circuit looks up from here. Without the circuit and the times there is little we can test.”',
        }
      },
    },
    {
      id: 'dana', group: 'People', label: 'Tell Dana at the warehouse', minutes: 2,
      choices: [
        { id: 'honest', text: '“The line is unstable. I will keep you sending, on the backup line if need be.”' },
        { id: 'fine', text: '“The alert cleared and monitoring shows the line healthy.”' },
        { id: 'shrug', text: '“This is on the provider’s side. Please raise it with them if it affects you.”' },
      ],
      run: (_, __, [said]) => ({ facts: { dana: said as Flapping['dana'] }, said: said === 'honest' ? 'Dana: “Good to know. Tell me if it changes.”' : said === 'fine' ? 'Dana: “Great, I will stop worrying about it.”' : 'Dana: “So what do we do about the lorry?”' }),
    },
    { id: 'watch', group: 'People', label: 'Set a check that pages you on the next drop', minutes: 2, show: (f) => !f.watching, run: () => ({ facts: { watching: true }, said: 'The monitor will page you on any drop from this line, even while it is flapping.' }) },
    {
      id: 'handover', group: 'People', label: 'Write it into the handover', minutes: 3, many: true,
      choices: [
        { id: 'times', text: 'When it dropped' },
        { id: 'line', text: 'Which line the warehouse is on' },
        { id: 'ref', text: 'The provider’s reference' },
        { id: 'next', text: 'What to do next, and when to go back' },
        { id: 'closed', text: '“Alert cleared itself, no further action”' },
      ],
      run: (f, _, picked) => {
        const known = picked.filter((p) => (p !== 'times' || f.history) && (p !== 'ref' || f.toldProviderAt))
        return { facts: { handover: known }, said: known.length < picked.length ? 'Added to the handover. Some of it is left blank, because you do not have it yet.' : 'Added to the handover.' }
      },
    },
  ],
  grade: (f, { lost }) => {
    const followed = f.handover.includes('closed') ? 0 : ['times', 'line', 'ref', 'next'].filter((p) => f.handover.includes(p)).length
    return [
      row('Dispatch kept working', 35, lost <= 60 ? 35 : lost <= 120 ? 20 : 0, 'The warehouse hardly lost any time.', `The warehouse lost ${lost} person-minutes. Moving to the backup early, or the moment it failed, avoids most of that.`),
      row('Provider had what they needed', 25, f.evidenceAt ? 25 : f.toldProviderAt ? 10 : 0, 'Circuit number and times let Larkline find the fault.', f.toldProviderAt ? 'Larkline was called without the circuit number and the times, so they found nothing.' : 'Nobody told the provider, so the fault is still there.'),
      row('Dana heard the truth', 15, f.dana === 'honest' ? 15 : 0, 'Dana knew the line was unstable and what would happen.', 'Dana was not told plainly that the line was unstable and what you would do.'),
      row('Left alone what was off on purpose', 10, f.restarted || f.portOn ? 0 : 10, 'Nothing was restarted or switched on without cause.', 'A restart or turning on port 2 changed something that was not broken. A port shut by a command is not a fault.'),
      row('Written down for the next person', 15, Math.round(followed / 4 * 15), 'Times, line in use, reference and next step are all written down.', f.handover.includes('closed') ? 'The handover closes something that is not fixed.' : `The handover has ${followed} of 4 points. A cleared alert still needs a record.`),
    ]
  },
  lessons: [
    'A cleared alert is not a fixed fault. Read the history before closing it.',
    'Monitors such as Nagios can hold back alerts while something flaps. Silence then means little.',
    'Down because somebody shut the port is expected. Down while the port is meant to be up points to a fault.',
    'Another good way: stay on the main line, open the fault with evidence, set a check, and move over at the first long drop.',
  ],
}
