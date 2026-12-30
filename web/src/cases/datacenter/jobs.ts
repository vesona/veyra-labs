/**
 * The data centers' jobs. Each is one of the app's own problems, started and graded as it always is; the room only
 * shows which server it is on and how that server is doing.
 */
export type Job = {
  id: string
  server: string
  title: string
  /** The problem's own difficulty, 1 to 4. A test keeps the two the same. */
  level: 1 | 2 | 3 | 4
  /** What the hall is showing you, in a line. */
  look: string
  /** What the customer or the staff get from it, and the word the status wall shows while it fails. */
  service: string
  down: string
  /** Runs on the built-in simulated server, so it needs no VM. */
  simulated?: boolean
  /** What its lights give away while it fails: drives in trouble, or a processor working flat out. */
  lights?: 'drives' | 'busy'
}

/** Easiest first, as every list shows them. */
export const jobs: Job[] = [
  { id: 'web-wrong-address', level: 2, server: 'web-01', service: 'Status page', down: 'DOWN', title: 'Running, listening, and still refused', look: 'The status page does not load.' },
  { id: 'process-runaway', level: 2, server: 'app-01', service: 'Shop app', down: 'SLOW', title: 'The server that got slow', look: 'Even simple commands take a long time.', lights: 'busy' },
  { id: 'change-not-as-approved', level: 2, server: 'stock-01', service: 'Stock list', down: 'DOWN', title: 'Monitoring went quiet after last night’s change', look: 'It stopped answering after a planned change.' },
  { id: 'disk-deleted-log', level: 3, server: 'db-01', service: 'Metrics export', down: 'FAILING', title: 'Full disk, nothing to find', look: 'The metrics export fails, and the drive lights are amber.', lights: 'drives' },
  { id: 'boot-stops-early', level: 3, server: 'orders-01', service: 'Orders', down: 'DOWN', title: 'The server stopped part way through starting', look: 'It was restarted, and it never came all the way back.' },
  { id: 'boot-wrong-target', level: 3, server: 'orders-02', service: 'Orders, second copy', down: 'DOWN', title: 'Nothing runs since the restart', look: 'It is on, but it runs none of its services.' },
  { id: 'route-one-host', level: 3, server: 'app-02', service: 'Shared files link', down: 'FAILING', title: 'One file server stopped answering', look: 'It can reach one file server and not the other.' },
  { id: 'route-no-internet', level: 3, server: 'build-01', service: 'Updates', down: 'FAILING', title: 'Updates cannot be fetched', look: 'It cannot reach anything on the internet.' },
  { id: 'project-self-healing', level: 3, server: 'pages-02', service: 'Finance status page', down: 'NO WATCH', title: 'Monitor a service and bring it back', look: 'When its page stops, it stays down and nobody is told.' },
  { id: 'project-page-behind-firewall', level: 3, server: 'staff-01', service: 'Staff page', down: 'NOT UP YET', title: 'Serve a page behind a strict firewall', look: 'A new server. Its page is written, and nothing serves it yet.' },
  { id: 'project-offboard-leaver', level: 3, server: 'admin-01', service: 'Team reports', down: 'OPEN TO ALL', title: 'Take over from someone who has left', look: 'Someone who left the company can still sign in to it.' },
  { id: 'project-nightly-backup', level: 3, server: 'data-01', service: 'Nightly copy', down: 'NONE', title: 'A nightly backup you can trust', look: 'Its data exists only once. There is no copy.', lights: 'drives' },
  { id: 'project-server-after-move', level: 4, server: 'stock-02', service: 'Stock list and page', down: 'DOWN', title: 'Get a moved server answering again', look: 'It was moved here over the weekend. Nothing on it answers.' },
  { id: 'project-site-recovery', level: 4, server: 'pages-01', service: 'Team site', down: 'DOWN', title: 'Recover an overwritten site, then protect it', look: 'Its site is gone, and another team’s page is in its place.' },
  { id: 'project-harden-inventory', level: 4, server: 'stock-03', service: 'Stock list, review', down: 'EXPOSED', title: 'Harden the inventory server', look: 'The security review found three problems on it.' },
]

/**
 * The basement's jobs. Those with `simulated` run on the built-in practice server; the others need a real Rocky Linux VM.
 * The RHCSA tasks call that server servera, and so does its prompt, whatever the cabinet is called.
 */
export const rockyJobs: Job[] = [
  { id: 'rocky-zone', level: 2, server: 'edge-01', service: 'Public site', down: 'DOWN', title: 'The port was opened, and nobody can reach it', look: 'The site works on the server, but not from other computers.', simulated: true },
  { id: 'rocky-web-port', level: 2, server: 'web-02', service: 'Intranet site', down: 'DOWN', title: 'The web server will not start on its new port', look: 'The site moved to a new port and has been down since.' },
  { id: 'rocky-volume-full', level: 3, server: 'vault-01', service: 'Reports', down: 'FAILING', title: 'The reports volume is full', look: 'There is no room for the next report.', lights: 'drives' },
  { id: 'rhcsa-storage-missing-data', level: 3, server: 'vault-02', service: 'Team data', down: 'EMPTY', title: 'The data folder has been empty since the restart', look: 'People open their folder and find nothing in it.', simulated: true, lights: 'drives' },
  { id: 'rhcsa-storage-failing-disk', level: 4, server: 'vault-03', service: 'Archive', down: 'AT RISK', title: 'A disk has to come out', look: 'One of its disks reports errors. The data on it is in use.', simulated: true, lights: 'drives' },
  { id: 'rhcsa-storage-will-not-start', level: 4, server: 'logs-01', service: 'Central logs', down: 'DOWN', title: 'Two disks that are needed, and no start', look: 'It stops in emergency mode each time it starts.', simulated: true, lights: 'drives' },
  { id: 'rhcsa-security-selinux-web-broken', level: 4, server: 'web-03', service: 'Partner site', down: 'UNSAFE', title: 'Nothing about this web server is right', look: 'Its protection was switched off to make the errors stop.', simulated: true },
  { id: 'rhcsa-systems-only-until-restart', level: 4, server: 'app-03', service: 'Booking app', down: 'ON THE EDGE', title: 'It works until the next restart', look: 'All is well today. It restarts tonight.', simulated: true },
  { id: 'rhcsa-systems-locked-out', level: 4, server: 'auth-01', service: 'Sign-ins', down: 'LOCKED', title: 'Locked out, and more is wrong', look: 'Nobody has the root password, and sudo refuses everyone.', simulated: true },
  { id: 'rhcsa-deploy-broken-backup', level: 4, server: 'backup-02', service: 'Web backup', down: 'NEVER RAN', title: 'The web backup has never run', look: 'Its backup was set up long ago. Not one copy exists.', simulated: true },
  { id: 'rhcsa-network-new-server', level: 4, server: 'edge-02', service: 'New edge server', down: 'NOT READY', title: 'Bring a new server onto the network', look: 'It is racked and running, but not set up yet.', simulated: true },
]

/** How a job's server looks. Every job has a ticket, so it is broken until it has been put right. */
export type Look = 'broken' | 'healthy'
export type Shown = { look: Look; line: string }
