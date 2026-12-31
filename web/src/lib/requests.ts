/**
 * Who is asking, for each topic of the RHCSA track: a person of the app says what they need, in their own words.
 * It says why the work matters and never how to do it.
 */
export type Request = { from: string; role: string; says: string }

const dana = ['Dana Whitfield', 'team manager'], alex = ['Alex Reyes', 'relies on this server'], lena = ['Lena Ortiz', 'warehouse shift lead'],
  noor = ['Noor Haddad', 'reports team'], tomas = ['Tomas Berg', 'operations'], imre = ['Imre Kovac', 'reads the status page']
const ask = ([from, role]: string[], says: string): Request => ({ from, role, says })

// Each line has to fit every task of its topic, so it speaks of the need and not of one job.
export const requests: Record<string, Request> = {
  docs: ask(alex, 'Nobody remembers how this is done here. The answer is written on the server somewhere. Can you find it?'),
  tools: ask(alex, 'There are files all over this server and jobs to do with them. Can you help me get it in order?'),
  software: ask(lena, 'We need the right programs on the server, from sources we can trust. Can you look after that?'),
  scripts: ask(tomas, 'I do the same chores by hand every morning. I would love to run one thing instead.'),
  systems: ask(dana, 'The server has to behave itself, today and after a restart. Can you look after it?'),
  storage: ask(noor, 'We need disk space set up properly, and it has to survive a restart.'),
  files: ask(noor, 'Our files need to be where people expect them, and the right people need to reach them.'),
  deploy: ask(tomas, 'Some things have to happen on time, without anyone remembering to start them.'),
  network: ask(lena, 'Machines need to reach this server, and only the ones that should. Can you look?'),
  users: ask(dana, 'People here should be able to do their own work and no more than that. Can you see to it?'),
  security: ask(imre, 'I want only the right things to get in, and the server still doing its job.'),
}

/** For work that belongs to no topic of the track: whoever is about in the system's own place. */
export const anyRequest: Record<string, Request> = {
  linux: ask(alex, 'Something here is waiting for you. Take your time, and check what you changed.'),
  rocky: ask(noor, 'Something here is waiting for you. Take your time, and check what you changed.'),
  windows: ask(['Elena', 'runs the clinic'], 'When you have a moment, this one is waiting. We can work around it for now.'),
}
