/** The network jobs' names, on their own, so that a list can show them without loading the jobs (jobs.ts). */
export type Listed = { id: string; title: string; about: string; level: 3 | 4 }

export const catalog: Listed[] = [
  { id: 'floors', title: 'Accounts moves in', about: 'Give a department its own VLAN across two switches, route it, and find what somebody broke.', level: 3 },
  { id: 'spare', title: 'The second cable', about: 'Make two cables work as one, keep a spare path without a loop, and let each socket take only its own computer.', level: 3 },
  { id: 'edge', title: 'Three zones', about: 'Set up a firewall between staff, a public server and the internet, and read in its log what it turned away.', level: 4 },
  { id: 'rules', title: 'Four changes before Monday', about: 'Change the access lists of a busy router without stopping anybody’s work.', level: 3 },
  { id: 'publish', title: 'One address for everything', about: 'Bring a farm online behind a single public address, with its shop reachable and the rest hidden.', level: 3 },
  { id: 'tunnel', title: 'A private way to the branch', about: 'Join two offices with an encrypted tunnel, from a sheet that both sides agreed on.', level: 4 },
  { id: 'ring', title: 'Three sites and a spare', about: 'Finish an OSPF ring, so that any one line can fail and nobody notices.', level: 4 },
  { id: 'providers', title: 'Two ways to the internet', about: 'Connect a company to two providers with BGP, and decide which way its traffic goes.', level: 4 },
]
