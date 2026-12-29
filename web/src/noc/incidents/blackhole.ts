/**
 * The provider moved the head office onto a new circuit that carries slightly smaller packets, and something on the way
 * throws away the message that says so. Ping and small pages work, and anything large stalls.
 */
import { clock, row, type Incident } from './engine'

export type BlackHole = {
  clamp: boolean
  /** The stock server's packet size was lowered. */
  mtu: boolean
  onBackup: boolean
  sized: boolean
  evidenceAt: number
  toldProvider: boolean
  told?: 'honest' | 'restart' | 'network'
  /** Told, truthfully, that it works by a way round. */
  followed: boolean
  /** That word came before Theo had to ask again. */
  early: boolean
  recorded: boolean
  weakened: boolean
}

const REPAIR = 25
/** When Theo chases, if the export still fails. Word that it works, sent before this, needs no earlier message. */
const CHASED = 20
const providerDone = (f: BlackHole, now: number) => !!f.evidenceAt && now >= f.evidenceAt + REPAIR
export const downloads = (f: BlackHole, now: number) => f.clamp || f.mtu || f.onBackup || providerDone(f, now)

export const blackhole: Incident<BlackHole> = {
  id: 'blackhole',
  title: 'Small things work, big things stall',
  about: 'Accounts can sign in to the stock system but cannot download from it.',
  brief: 'Theo: “I can sign in to the stock system, but the monthly export never downloads. Invoices have to go by 11:00.” Over the weekend the provider moved the head office to a new circuit.',
  opens: 9 * 60 + 10,
  length: 90,
  start: { clamp: false, mtu: false, onBackup: false, sized: false, evidenceAt: 0, toldProvider: false, followed: false, early: false, recorded: false, weakened: false },
  events: [
    { at: CHASED, run: (f, now) => ({ said: downloads(f, now) ? undefined : 'Theo: “Still nothing. The bank is waiting for those invoices.”' }) },
    { at: (f) => f.evidenceAt ? f.evidenceAt + REPAIR : undefined, run: () => ({ said: 'Larkline: “We had missed a setting on the new circuit. It now carries full-size packets.”' }) },
  ],
  board: (f, now) => [
    { name: 'Head office to warehouse, ping', tone: 'good', note: 'Replies, 9 ms' },
    { name: 'Stock system sign-in page', tone: 'good', note: 'Opens' },
    { name: 'Export download', tone: downloads(f, now) ? 'good' : 'bad', note: downloads(f, now) ? 'Completes' : 'Stalls' },
    { name: 'Head office line', tone: f.onBackup ? 'warn' : 'good', note: f.onBackup ? 'On the backup, 30 Mbit' : 'Main line, up' },
  ],
  hurting: (f, now) => downloads(f, now) ? 0 : 7,
  acts: [
    { id: 'ping', group: 'Look', label: 'Ping the stock server from the head office', minutes: 1, run: () => ({ said: 'ping 192.168.10.11: four replies, 9 ms each. Ping sends only 32 bytes unless told otherwise.' }) },
    { id: 'try', group: 'Look', label: 'Try the download yourself', minutes: 2, run: (f, now) => ({ said: downloads(f, now) ? 'The export downloads all the way.' : 'The page opens at once. The export starts, then stops after a few KB.' }) },
    {
      id: 'size', group: 'Look', label: 'Ping with a set size, not allowed to be split', minutes: 2,
      choices: [{ id: '1472', text: 'ping -f -l 1472 (a full 1500-byte packet)' }, { id: '1372', text: 'ping -f -l 1372 (a 1400-byte packet)' }, { id: '1272', text: 'ping -f -l 1272 (a 1300-byte packet)' }],
      run: (f, now, [bytes]) => {
        const passes = bytes !== '1472' || f.onBackup || providerDone(f, now)
        return { facts: bytes === '1472' && !passes ? { sized: true } : {}, said: passes ? `${bytes} bytes: four replies.`
          : '1472 bytes: “Request timed out.” Nothing comes back to say the packet was too big.' }
      },
    },
    {
      id: 'clamp', group: 'Change', label: 'Limit TCP segment size on the head office router', minutes: 3,
      choices: [{ id: '1460', text: 'ip tcp adjust-mss 1460' }, { id: '1360', text: 'ip tcp adjust-mss 1360' }],
      run: (f, __, [mss]) => mss === '1360' ? { facts: { clamp: true }, said: 'Done. New connections agree on pieces that fit the circuit.' }
        : { facts: { clamp: false }, said: f.clamp ? 'Back to 1460, what a full 1500-byte packet carries. The limit that fitted the circuit is gone.' : '1460 is what a full 1500-byte packet carries already. Nothing changes.' },
    },
    {
      id: 'mtu', group: 'Change', label: 'Set the largest packet size (MTU) on the stock server', minutes: 3,
      choices: [{ id: '1400', text: '1400' }, { id: '1500', text: '1500' }],
      run: (f, __, [mtu]) => mtu === '1400' ? { facts: { mtu: true }, said: 'Done. The server now sends packets no bigger than 1400 bytes.' }
        : { facts: { mtu: false }, said: f.mtu ? 'Back to 1500. The server sends full-size packets again.' : 'The server is set to 1500 already.' },
    },
    { id: 'backup', group: 'Change', label: 'Move the head office to the backup line', minutes: 2, show: (f) => !f.onBackup, run: () => ({ facts: { onBackup: true }, said: 'On the backup line. Large transfers work there, more slowly.' }) },
    { id: 'main', group: 'Change', label: 'Move the head office back to the main line', minutes: 2, show: (f) => f.onBackup, run: () => ({ facts: { onBackup: false }, said: 'Back on the main line.' }) },
    { id: 'server', group: 'Change', label: 'Restart the stock server', minutes: 6,
      // The four who scan at the warehouse, on top of Accounts.
      stops: () => 4, run: (f, now) => ({ facts: { weakened: true }, said: `The server restarted. The warehouse could not scan while it did, and the download ${downloads(f, now) ? 'works' : 'stalls'} as before.` }) },
    { id: 'firewall', group: 'Change', label: 'Turn off the stock server’s firewall to test', minutes: 2, run: () => ({ facts: { weakened: true }, said: 'No difference. The firewall is now off.' }) },
    {
      id: 'provider', group: 'People', label: 'Open a fault with Larkline, the provider', minutes: 5, many: true,
      choices: [
        { id: 'change', text: 'It started after their weekend work' },
        { id: 'ping', text: 'Ordinary ping works' },
        { id: 'sizes', text: 'Full-size packets that may not be split get no answer' },
      ],
      run: (f, now, picked) => {
        const proof = picked.includes('sizes') && f.sized
        return { facts: { toldProvider: true, evidenceAt: f.evidenceAt || (proof ? now : 0) }, said: proof ? 'Larkline: “That points at the new circuit. We will check its packet size setting.”'
          : picked.includes('sizes') ? 'Larkline: “Which sizes did you try?” Run the sized ping first, then call again.' : 'Larkline: “We can ping your router. The circuit is fine.”' }
      },
    },
    {
      id: 'tell', group: 'People', label: 'Tell Theo and Accounts', minutes: 2,
      choices: [
        { id: 'honest', text: '“Large files fail on the new line. I am working round it and will update you within 30 minutes.”' },
        { id: 'restart', text: '“Please clear your browser cache, restart your PC and try the export again.”' },
        { id: 'network', text: '“Our checks show the network path is healthy. Please raise it with the stock system’s supplier.”' },
        { id: 'works', text: '“Downloads work again, by a way round. The provider’s circuit still needs fixing.”' },
      ],
      run: (f, now, [said]) => said === 'works'
        ? downloads(f, now) ? { facts: { followed: true, early: f.early || now <= CHASED }, said: 'Theo: “Got the export. Thank you.”' } : { facts: { followed: false }, said: 'Theo: “It does not. I have just tried.”' }
        : { facts: { told: said as BlackHole['told'] }, said: said === 'honest' ? `Theo: “Thank you. I will warn the bank, and expect news by ${clock(blackhole, now + 30)}.”` : said === 'restart' ? 'Theo: “Done that. The same.”' : 'Theo: “Then why does it work from home?”' },
    },
    { id: 'record', group: 'People', label: 'Write the way round into the change record', minutes: 2, show: (f) => (f.clamp || f.mtu || f.onBackup) && !f.recorded, run: () => ({ facts: { recorded: true }, said: 'Written down: what was changed, why, and to undo it when the circuit is fixed.' }) },
  ],
  grade: (f, { minute, lost }) => {
    const working = downloads(f, minute)
    return [
      row('Accounts working again', 30, !working ? 0 : lost <= 210 ? 30 : lost <= 420 ? 15 : 0, 'Large files moved again with little time lost.', working ? `It works now, but people lost ${lost} person-minutes. The backup line would have carried them while you searched.` : 'Large files still stall.'),
      row('Found that size was the problem', 20, f.sized ? 20 : 0, 'The sized ping showed that full-size packets vanish.', 'Nobody showed that large packets were being lost. Ping with a set size and “do not fragment”.'),
      row('Provider given proof', 15, f.evidenceAt ? 15 : f.toldProvider ? 6 : 0, 'Larkline got the sizes and fixed their circuit.', f.toldProvider ? 'Larkline was called without proof, so nothing happened on their side.' : 'The circuit is still wrong. A change on your router only works round it.'),
      row('Nothing weakened or restarted', 10, f.weakened ? 0 : 10, 'You changed nothing that was not involved.', 'A restart or a switched-off firewall cost people and fixed nothing.'),
      row('Accounts kept informed', 15, (f.told === 'honest' || (f.followed && f.early && !f.told) ? 9 : 0) + (f.followed ? 6 : 0), 'Theo knew what was wrong, and heard when it worked again.', f.told !== 'honest' ? 'Theo did not get a plain answer with a time for the next update.' : 'Theo was not told when downloads worked again.'),
      row('Way round written down', 10, f.recorded || (working && !f.clamp && !f.mtu && !f.onBackup) ? 10 : 0, 'Nothing temporary is left for somebody to trip over.', 'A way round that nobody wrote down stays for years.'),
    ]
  },
  lessons: [
    'Ping working does not mean the path works. It sends small packets.',
    'If small things work and large ones stall, test the packet size (RFC 2923 calls this a black hole).',
    'Ways round it for now: limit the TCP segment size, lower the MTU on the sending server, or use the backup line. Then have the provider fix the circuit.',
    'Write down any workaround, so somebody takes it out when the real fix is in.',
  ],
}
