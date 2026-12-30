/**
 * Every place that can be walked and the jobs in it. A new place is one entry here: the chooser page reads nothing
 * else. `system` is the one a place belongs to, which puts it first when that system is chosen in the top bar.
 */
import { jobs, rockyJobs } from '../cases/datacenter/jobs'

/** `minutes` is a rough guess for someone who has not done the job before. */
export type Job = { id: string; title: string; brief: string; to: string; level?: number; vm?: 'needed' | 'optional' }
export type PlaceEntry = { id: string; name: string; note: string; size: 'Small' | 'Medium' | 'Large'; system?: 'linux' | 'windows' | 'rocky'; jobs: Job[] }

export const places: PlaceEntry[] = [
  {
    id: 'office', size: 'Medium', name: 'Wren House Operations Room', note: 'Ubuntu servers with tickets to work, on real or simulated machines.', system: 'linux',
    jobs: [{ id: 'night', title: 'The night shift', brief: 'Walk the office and fix what is broken.', to: '/night?view=3d' }],
  },
  {
    id: 'clinic', size: 'Medium', name: 'The clinic', note: 'Windows Server. Read the room, then fix it at the server or on a real machine.', system: 'windows',
    jobs: [
      { id: 'win-share-cannot-save', level: 2, title: 'The clinic that cannot save', brief: 'The team opens the share, but every save is refused.', to: '/case/win-share-cannot-save' },
      { id: 'win-account-blocked', level: 2, title: 'Back from leave, locked out', brief: 'A colleague cannot sign in and has stock work to do.', to: '/case/win-account-blocked' },
      { id: 'new-starter', level: 2, title: 'A new starter on Monday', brief: 'Make an account for a new nurse, and set up the laptop.', to: '/case/new-starter' },
      { id: 'clinic-network', level: 3, title: 'The server nobody can find', brief: 'The server is back from the workshop, and no computer can reach it.', to: '/case/clinic-network' },
      { id: 'clinic-backup', level: 3, title: 'Three weeks without a copy', brief: 'Set up a new disk and a nightly copy that works without anybody.', to: '/case/clinic-backup' },
    ],
  },
  {
    id: 'warehouse', size: 'Large', name: 'The warehouse', note: 'Networking: patch leads and a switch console. Simulated.',
    jobs: [
      { id: 'warehouse-outage', level: 2, title: 'Morning outage', brief: 'Labels and scanners are dead after an electrician’s visit.', to: '/case/warehouse?job=outage' },
      { id: 'warehouse-bench', level: 2, title: 'Build packing bench 2', brief: 'Cable, address and secure a new bench.', to: '/case/warehouse?job=bench' },
      { id: 'warehouse-ups', level: 2, title: 'The cabinet that goes dark', brief: 'The room with the network switch keeps losing power.', to: '/case/warehouse?job=power' },
      { id: 'warehouse-switch', level: 3, title: 'The new switch', brief: 'Set up a switch straight out of the box and put every device back on it.', to: '/case/warehouse?job=switch' },
      { id: 'warehouse-router', level: 4, title: 'The router that lets everyone in', brief: 'Write the access lists that keep three networks apart and still let people work.', to: '/case/warehouse?job=router' },
    ],
  },
  {
    id: 'security', size: 'Medium', name: 'The security room', note: 'Logs, firewall, accounts, doors and cameras. Simulated response.',
    jobs: [
      { id: 'secops-access', level: 2, title: 'Home by remote desktop', brief: 'Let one colleague work from home without letting anyone else in.', to: '/secops?job=access' },
      { id: 'secops-beacon', title: 'The server that calls out', brief: 'Find how someone got in, then shut them out.', to: '/secops?job=beacon' },
      { id: 'secops-bay-box', level: 2, title: 'The box in the loading bay', brief: 'A lost badge, a gap in the footage and a strange device.', to: '/secops?job=bay' },
      { id: 'secops-scan', level: 4, title: 'The scan report', brief: 'Eight findings, four machines. Close what matters and keep the firm working.', to: '/secops?job=scan' },
    ],
  },
  {
    id: 'hall', size: 'Large', name: 'Tidewater Colocation', note: 'Ubuntu servers with something wrong, a power room and a parts store. Simulated.', system: 'linux',
    jobs: [
      { id: 'hall-shift', level: 3, title: 'One good copy', brief: 'A long night shift alone with the servers. It is different each time.', to: '/datacenter?job=shift' },
      { id: 'hall-drive', level: 2, title: 'A drive has failed', brief: 'A drive in files-02 has failed. Swap it without pulling a good one.', to: '/datacenter?job=drive' },
      { id: 'hall-power', level: 2, title: 'Power feed B is lost', brief: 'Three servers run on one power feed. Get the second one back.', to: '/datacenter?job=power' },
      ...jobs.map((j) => ({ id: j.id, level: j.level, title: j.title, brief: `${j.server}. ${j.look}`, to: `/datacenter?job=${j.id}` })),
    ],
  },
  {
    id: 'basement', size: 'Small', name: 'Wren House Lower Ground', note: 'Rocky Linux in a small server room.', system: 'rocky',
    // The ones anyone can play come first.
    jobs: [...rockyJobs].sort((a, b) => Number(!!b.simulated) - Number(!!a.simulated))
      .map((j) => ({ id: j.id, level: j.level, title: j.title, brief: `${j.server}. ${j.look}`, to: `/basement?job=${j.id}`, vm: j.simulated ? 'optional' as const : 'needed' as const })),
  },
]

/** The places with the ones for this system first. */
export const suggested = (system: string) => [...places].sort((a, b) => Number(b.system === system) - Number(a.system === system))
