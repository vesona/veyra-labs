/** The security jobs' names, on their own, so that a list can show them without loading the jobs (jobs.ts). */
export type Listed = { id: string; title: string; about: string; level: 3 | 4 }

export const catalog: Listed[] = [
  { id: 'patch', title: 'One evening for updates', about: 'Decide which findings of a scan cannot wait, and update four servers without stopping the work.', level: 3 },
  { id: 'mail', title: 'Invoices we never sent', about: 'Set up SPF, DKIM and DMARC, so that false mail is stopped and real mail still arrives.', level: 4 },
  { id: 'unpatched', title: 'No update until Thursday', about: 'Shield a program with a known weakness, and find out who has already used it.', level: 4 },
  { id: 'bounces', title: 'Our mail is turned away', about: 'Find out why real mail fails its checks, and repair it without weakening them.', level: 4 },
  { id: 'guessing', title: 'Guess your own way in', about: 'Guess a password on a server, read what that left behind, write a rule that warns of it, and close the way in.', level: 4 },
  { id: 'leaver', title: 'The account nobody closed', about: 'Get into a server with what a contractor took home, read what that left behind, write a rule that warns of it, and close every way in.', level: 4 },
]
