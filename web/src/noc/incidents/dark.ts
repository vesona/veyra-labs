/**
 * The whole warehouse goes off line late in the shift: the battery unit under the switch has failed. It tests declaring
 * early, checking for danger, bringing back what people need, and handing over to somebody who confirms it.
 */
import { row, type Incident } from './engine'

export type Dark = {
  safe: boolean
  power: boolean
  /** The services were checked after the power came back. */
  checked: boolean
  /** Both sites were told, truthfully, that it works again. */
  saidBack: boolean
  portSaved: boolean
  portFixed: boolean
  paper: boolean
  declared?: 'major' | 'minor'
  declaredAt: number
  told?: 'time' | 'vague'
  handover: string[]
  acked: boolean
}

export const labels = (f: Dark) => f.power && f.portFixed
const HANDOVER = ['what', 'done', 'open', 'who', 'next']
const complete = (f: Dark) => HANDOVER.every((p) => f.handover.includes(p))

export const dark: Incident<Dark> = {
  id: 'dark',
  title: 'The warehouse goes dark',
  about: 'The whole warehouse drops off the network, 25 minutes before your shift ends.',
  brief: 'Every warehouse device stopped answering at 16:34, all at once. A lorry is loaded from 17:30. Priya is the duty lead. Sam takes over from you at 17:00.',
  opens: 16 * 60 + 35,
  length: 40,
  start: { safe: false, power: false, checked: false, saidBack: false, portSaved: false, portFixed: false, paper: false, declaredAt: 0, handover: [], acked: false },
  events: [
    { at: 9, run: (f) => ({ said: f.declaredAt || f.told || f.power ? undefined : 'Theo: “The head office cannot see the warehouse at all. Is anyone on this?”' }) },
    { at: 18, run: (f) => ({ said: f.told || labels(f) ? undefined : f.power ? 'Dana: “The scanners are back, but no labels are coming out.”' : 'Dana: “Has anyone got news? I have six people standing about.”' }) },
    { at: 25, run: (f) => ({ said: f.acked ? 'It is 17:00. Sam has it.' : 'It is 17:00. Sam has sat down and is waiting for your handover.' }) },
  ],
  board: (f) => [
    { name: 'Warehouse router and switch', tone: f.power ? 'good' : 'bad', note: f.power ? 'Answering' : 'No answer' },
    { name: 'Scanners and stock system', tone: f.power ? 'good' : 'bad', note: f.power ? 'Working' : 'Down' },
    { name: 'Label printing', tone: labels(f) ? 'good' : 'bad', note: labels(f) ? 'Working' : 'Down' },
    { name: 'Head office', tone: 'good', note: 'Working' },
  ],
  hurting: (f) => !f.power ? (f.paper ? 5 : 9) : labels(f) ? 0 : 4,
  acts: [
    { id: 'ping', group: 'Look', label: 'Ping the warehouse router from outside', minutes: 1, run: (f) => ({ said: f.power ? 'The warehouse router replies.' : 'No reply on the main line or the backup line. Both end at the same router, so look at the site, not the provider.' }) },
    { id: 'look', group: 'Look', label: 'Ask Dana to look at the cabinet, without touching', minutes: 2, show: (f) => !f.power, run: () => ({ facts: { safe: true }, said: 'Dana: “All dark. The battery box underneath is beeping with a red light. No smell, no smoke, nothing wet or hot.”' }) },
    { id: 'services', group: 'Look', label: 'Check each warehouse service', minutes: 2, show: (f) => f.power, run: (f) => ({ facts: { checked: true }, said: f.portFixed ? 'Scanners, stock system and labels all work.' : 'Scanners and stock system work. Labels do not: the printer’s switch port is in the wrong VLAN. It was once corrected and never saved.' }) },
    { id: 'wall', group: 'Change', label: 'Have Dana plug the router and switch into the wall, past the battery unit', minutes: 4, show: (f) => !f.power, run: () => ({ facts: { power: true }, said: 'Lights come on. In a minute the router and switch answer. They now have no battery behind them.' }) },
    { id: 'port', group: 'Change', label: 'Put the printer’s port back in the right VLAN and save', minutes: 3, show: (f) => f.checked && !f.portFixed, run: () => ({ facts: { portFixed: true, portSaved: true }, said: 'Labels print. The configuration is saved.' }) },
    { id: 'paper', group: 'Change', label: 'Ask Dana to start paper pick lists for the lorry', minutes: 1, show: (f) => !f.paper, run: () => ({ facts: { paper: true }, said: 'Dana: “We have yesterday’s print of the pick list. Slower, but we can load.”' }) },
    {
      id: 'declare', group: 'People', label: 'Declare an incident to Priya', minutes: 2, show: (f) => !f.declaredAt,
      choices: [{ id: 'major', text: 'Major: a whole site is down' }, { id: 'minor', text: 'Standard: a network fault for the normal queue' }],
      run: (_, now, [kind]) => ({ facts: { declared: kind as Dark['declared'], declaredAt: now }, said: kind === 'major' ? 'Priya: “Agreed, major. You fix, I will deal with the managers.”' : 'Priya: “Normal queue, then. Call me if it grows.”' }),
    },
    {
      id: 'tell', group: 'People', label: 'Send an update to both sites', minutes: 2, show: (f) => !f.power,
      choices: [
        { id: 'time', text: '“The warehouse network is down. We are on it. Next update at the time I give, fixed or not.”' },
        { id: 'vague', text: '“We are aware of a network problem affecting some users and are looking into it.”' },
      ],
      run: (_, now, [said]) => ({ facts: { told: said as Dark['told'] }, said: said === 'time' ? `Sent, with the next update due at ${Math.floor((16 * 60 + 35 + now + 15) / 60)}:${String((16 * 60 + 35 + now + 15) % 60).padStart(2, '0')}.` : 'Theo: “Which network? Until when?”' }),
    },
    {
      id: 'back', group: 'People', label: 'Tell both sites where things stand now', minutes: 2, show: (f) => f.power,
      choices: [
        { id: 'open', text: '“The warehouse is working again. The battery unit has failed and must be replaced.”' },
        { id: 'closed', text: '“Power is restored and the incident is closed.”' },
      ],
      run: (f, _, [said]) => ({ facts: { saidBack: said === 'open' && labels(f) }, said: said === 'open' && !labels(f) ? 'Dana: “Not all of it. No labels are coming out.”' : said === 'open' ? 'Dana: “Good. We are loading.”' : 'Priya: “Closed? With no battery behind that switch?”' }),
    },
    {
      id: 'handover', group: 'People', label: 'Give Sam the handover', minutes: 3, many: true,
      choices: [
        { id: 'what', text: 'What failed, and when' },
        { id: 'done', text: 'What has been done' },
        { id: 'open', text: 'What is still open' },
        { id: 'who', text: 'Who has been told, and when the next update is due' },
        { id: 'next', text: 'The next step, and who owns it' },
      ],
      run: (_, __, picked) => ({ facts: { handover: picked, acked: false }, said: `Sent to Sam (${picked.length} of 5 points). Sending it is not the same as Sam having it.` }),
    },
    { id: 'ack', group: 'People', label: 'Ask Sam to say it back', minutes: 2, show: (f) => !f.acked, run: (f) => !f.handover.length ? { said: 'Sam: “Say what back? I have nothing from you yet.”' }
      // Nobody can hand over a cause they have not looked for.
      : !f.safe && !f.power ? { said: 'Sam: “What failed? Nobody has looked at the cabinet yet.”' }
      : complete(f) ? { facts: { acked: true }, said: 'Sam repeats the fault, what is done, the battery unit, the next update and the owner. “I have it.”' }
        : { said: 'Sam: “I cannot take this yet. There are gaps: what is open, who has been told, or what happens next.”' } },
  ],
  grade: (f, { lost }) => [
    row('Warehouse working again', 30, labels(f) ? (lost <= 130 ? 30 : 20) : f.power ? 10 : 0, 'Everything is back, labels too.', f.power ? labels(f) ? `Back, but people lost ${lost} person-minutes. Under 130 was possible.` : 'Power is back, but labels still do not print. Check every service after a restart.' : 'The warehouse is still off.'),
    row('Looked for danger first', 10, f.power && !f.safe ? 0 : f.safe ? 10 : 0, 'You asked what Dana could see and smell before anyone plugged anything in.', 'Ask what the cabinet looks and smells like before anyone touches power.'),
    row('Declared early and at the right size', 20, f.declared !== 'major' ? (f.declared ? 8 : 0) : f.declaredAt <= 8 ? 20 : 12, 'Priya had it early and took the managers off you.', f.declared === 'major' ? 'Declared, but late.' : 'A whole site down is a major incident. Declare it at once; it can be lowered later.'),
    row('People kept told', 15, (f.told === 'time' ? 10 : 0) + (f.saidBack ? 5 : 0), 'Both sites knew what was wrong, when to hear more, and when it was back.', f.told !== 'time' ? 'Give the fault and the time of the next update.' : 'Both sites still need to hear what works and what is still broken.'),
    row('Handover taken', 25, f.acked ? 25 : complete(f) ? 10 : 0, 'Sam said it back and owns it now.', complete(f) ? 'The note was complete, but Sam never confirmed it. Until then it is still yours.' : 'The handover was missing, or had gaps that Sam could not work from.'),
  ],
  lessons: [
    'Declare early. Lowering an incident later costs little; raising it late costs a lot.',
    'Get people working first, then find the cause. The battery unit can be replaced tomorrow, and must be.',
    'After any restart, check every service. Unsaved changes are lost.',
    'A handover is done when the other person says it back.',
  ],
}
