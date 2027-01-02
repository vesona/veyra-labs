/** The cloud jobs' names, on their own, so that a list can show them without loading the jobs (jobs.ts). */
export type Listed = { id: string; title: string; about: string; level: 3 | 4 }

export const catalog: Listed[] = [
  { id: 'role', title: 'A report with the keys to everything', about: 'Cut a server’s role down to what its one job needs.', level: 3 },
  { id: 'brochures', title: 'Drafts on a public address', about: 'Take a storage bucket off the internet while the website keeps using it.', level: 3 },
  { id: 'network', title: 'A network for the new shop', about: 'Build a public and a private network with two servers.', level: 4 },
  { id: 'repair', title: 'The box office is closed', about: 'Find out why a site went down after changes to its network.', level: 4 },
  { id: 'audit', title: 'Nobody can say who did it', about: 'Trace a change to its key, shut the intruder out, and set up a record with alerts.', level: 4 },
  { id: 'secrets', title: 'The password in the script', about: 'Move a database password into Secrets Manager, make it new, and let only one server read it.', level: 4 },
]
