/**
 * A change announced before it was made. People looked the new name up, were told there was no such name, and that
 * answer is now kept (RFC 2308) for the lower of the zone's SOA TTL and SOA MINIMUM. Each place that kept it has to
 * forget it, the office's resolver before the PCs, or the wait has to be sat out.
 */
import { row, type Incident } from './engine'

export type NewName = {
  resolverFlushed: boolean
  pcsFlushed: boolean
  hosts: boolean
  /** Minutes added by taking the record away while people were asking. */
  again: number
  looked: boolean
  told?: 'old' | 'soon' | 'fixed'
  /** Whether “fixed” was true when it was sent. */
  saidTrue: boolean
  restarted: boolean
  note: string[]
  /** When people could first book. Zero is never. */
  workingAt: number
}

/** The first asking was at 12:50 and the answer is kept 30 minutes: until 13:20. */
const EXPIRES = 24
/** Booking for drivers opens at 13:05. */
const NEEDED = 9

/** A Windows PC keeps a failed lookup for a shorter time of its own, taken here as 15 minutes: until about 13:11. */
const PCS_LAPSE = 15
const byName = (f: NewName, now: number) => f.hosts || (f.resolverFlushed && (f.pcsFlushed || now >= PCS_LAPSE + f.again)) || now >= EXPIRES + f.again
export const canBook = (f: NewName, now: number) => byName(f, now) || f.told === 'old'
const mark = (f: NewName, change: Partial<NewName>, now: number) => ({ ...change, workingAt: f.workingAt || (byName({ ...f, ...change }, now) ? now : 0) })

export const newName: Incident<NewName> = {
  id: 'newname',
  title: 'The name that does not exist',
  about: 'The new booking address was emailed to everyone, and it is “not found”.',
  brief: 'An email at 12:49 announced bookings.kestrel.lan. The record was added at 12:55. Drivers’ slots open for booking at 13:05, and people say the name cannot be found.',
  opens: 12 * 60 + 56,
  length: 40,
  start: { resolverFlushed: false, pcsFlushed: false, hosts: false, again: 0, looked: false, saidTrue: false, restarted: false, note: [], workingAt: 0 },
  events: [
    { at: NEEDED, run: (f, now) => ({ said: canBook(f, now) ? undefined : 'Dana: “13:05. Booking is open and none of us can reach it. Drivers are queueing on the phone.”' }) },
    { at: (f) => EXPIRES + f.again, run: (f, now) => ({ said: f.workingAt && !f.again && !f.hosts ? undefined : 'The saved “no such name” answers have run out.', facts: { workingAt: f.workingAt || now } }) },
  ],
  board: (f, now) => [
    { name: 'Record on the DNS server', tone: 'good', note: 'bookings.kestrel.lan → 192.168.10.11' },
    { name: 'Office PCs can open the name', tone: byName(f, now) ? 'good' : 'bad', note: byName(f, now) ? 'Yes' : 'Not found' },
    { name: 'Old booking page', tone: 'good', note: 'Still running' },
    { name: 'Drivers’ slots', tone: now < NEEDED ? 'warn' : canBook(f, now) ? 'good' : 'bad', note: now < NEEDED ? 'Open at 13:05' : canBook(f, now) ? 'Being booked' : 'Nobody can book' },
  ],
  hurting: (f, now) => now < NEEDED || canBook(f, now) ? 0 : 6,
  acts: [
    { id: 'record', group: 'Look', label: 'Look up the record on the zone’s own DNS server', minutes: 1, run: () => ({ said: 'The record is there and correct. Added 12:55.' }) },
    { id: 'lookup', group: 'Look', label: 'Ask for the name from an office PC', minutes: 1, run: (f, now) => ({ said: byName({ ...f, hosts: false }, now) ? 'nslookup answers 192.168.10.11.' : f.hosts && !f.resolverFlushed ? 'The browser opens the page. nslookup still says “Non-existent domain”: it asks the resolver and does not read the hosts file.' : f.hosts ? 'nslookup answers 192.168.10.11, and the browser opens the page.' : f.resolverFlushed ? 'nslookup answers 192.168.10.11, but the browser still says not found: the PC kept the old answer itself.' : 'nslookup: “Non-existent domain.” The office’s resolver, a DNS forwarder on the router that PCs ask, answers from what it kept.' }) },
    { id: 'soa', group: 'Look', label: 'Read the zone’s start of authority (SOA)', minutes: 1, run: () => ({ facts: { looked: true }, said: 'SOA TTL 3600, MINIMUM 1800. A “no such name” answer is kept for the lower of the two: 30 minutes. The first people asked at 12:50.' }) },
    { id: 'resolver', group: 'Change', label: 'Clear the cache on the office’s DNS resolver', minutes: 2, run: (f, now) => ({ facts: mark(f, { resolverFlushed: true }, now), said: 'The resolver has forgotten. PCs that asked may still hold their own copy.' }) },
    { id: 'pcs', group: 'Change', label: 'Have each PC clear its cache (ipconfig /flushdns)', minutes: 5, run: (f, now) => ({ facts: f.resolverFlushed ? mark(f, { pcsFlushed: true }, now) : {}, said: f.resolverFlushed ? 'Done on every PC. They ask again and get the address.' : 'Done, but each PC asked the resolver again and got the same “no such name” back.' }) },
    { id: 'hosts', group: 'Change', label: 'Write the address into each PC’s hosts file', minutes: 8, show: (f) => !f.hosts, run: (f, now) => ({ facts: mark(f, { hosts: true }, now), said: 'The name opens on every PC. These lines will stay until somebody removes them.' }) },
    { id: 'readd', group: 'Change', label: 'Delete the record and add it again', minutes: 3, run: (f) => ({ facts: { again: f.again + 8, resolverFlushed: false, pcsFlushed: false }, said: 'Done. Anyone who asked while it was gone has now kept a new “no such name”.' }) },
    { id: 'web', group: 'Change', label: 'Restart the booking server', minutes: 4, run: (f, now) => ({ facts: { restarted: true }, said: byName(f, now) ? 'It restarted. Nobody could book while it did.' : 'It restarted. The name is still not found: the server was never asked.' }) },
    {
      id: 'tell', group: 'People', label: 'Send word to the staff and Dana', minutes: 2,
      choices: [
        { id: 'old', text: '“Use the old booking page until 13:20. The new address will work by then.”' },
        { id: 'soon', text: '“New DNS records take a while to spread. Please try again shortly.”' },
        { id: 'fixed', text: '“Fixed. Use the new address now.”' },
      ],
      run: (f, now, [said]) => ({ facts: { told: said as NewName['told'], saidTrue: said === 'fixed' && byName(f, now) }, said: said === 'old' ? 'Dana: “Right, old page. We are booking.”' : said === 'soon' ? 'Dana: “I have been trying every minute.”' : byName(f, now) ? 'Dana: “It works.”' : 'Dana: “It does not. Is it fixed or not?”' }),
    },
    {
      id: 'note', group: 'People', label: 'Add to the change record', minutes: 2, many: true,
      choices: [
        { id: 'order', text: 'Add and test a new name before announcing it' },
        { id: 'remove', text: 'Remove any hosts file lines afterwards' },
        { id: 'blame', text: 'Ask staff to wait an hour before using any new link' },
      ],
      run: (_, __, picked) => ({ facts: { note: picked }, said: 'Added to the change record.' }),
    },
  ],
  grade: (f, { minute, lost }) => {
    const left = f.hosts && !f.note.includes('remove')
    const right = f.note.includes('order') && !f.note.includes('blame') && !left
    return [
      row('Drivers could book', 35, !canBook(f, minute) ? 0 : lost <= 12 ? 35 : lost <= 48 ? 20 : 0, 'Nobody was held up for long.', canBook(f, minute) ? `People lost ${lost} person-minutes. The old page, or clearing both caches, gets them going at once.` : 'People still cannot book.'),
      row('Found why', 20, f.looked ? 20 : 0, 'You read the zone and knew how long the answer would be kept.', 'The zone’s SOA tells you how long a “no such name” answer is kept.'),
      row('Told what would work, and when', 20, f.told === 'old' || (f.told === 'fixed' && f.saidTrue) ? 20 : 0, 'People got something that works.', 'Nobody was given a way that works with a time they could plan by.'),
      row('Made nothing worse', 10, f.again || f.restarted ? 0 : 10, 'Nothing was taken away or restarted.', 'Removing the record or restarting the server could not help, and cost time.'),
      row('Stopped it happening again', 15, right ? 15 : 0, 'The change record says to add names before announcing them.', left ? 'The hosts file lines are still on the PCs and nothing says to remove them.' : 'The change record should say to add and test a name before announcing it, without blaming anyone.'),
    ]
  },
  lessons: [
    '“No such name” is cached too. It lasts for the lower of the SOA TTL and SOA MINIMUM (RFC 2308).',
    'Clear the resolver first, then the PCs. The other way round, the PCs just learn the old answer again.',
    'Good ways: clear both caches, or send people to the old page with a time. Hosts lines work but must be removed.',
    'Add and test a new name before you announce it.',
  ],
}
