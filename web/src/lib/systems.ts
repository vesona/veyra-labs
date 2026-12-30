/**
 * The operating systems the app teaches. Everything under the main tabs belongs to the current one, which is a saved
 * preference. One can be chosen once the server says it has content.
 */
export const systems = [
  { id: 'linux', name: 'Linux', short: 'Linux', note: 'Simulated, or on your own VM with systemd', simulation: 'an Ubuntu server' },
  { id: 'windows', name: 'Windows Server', short: 'Windows', note: 'Some jobs are simulated. Other problems need your own VM' },
  { id: 'rocky', name: 'Rocky Linux', short: 'Rocky', note: 'RHCSA study plan with simulated servers. Other problems need your own VM' },
] as const

/** What the built-in simulator imitates for a system, if it has one. */
export function simulationOf(id: string) {
  const system = systems.find((s) => s.id === id)
  return system && 'simulation' in system ? system.simulation : undefined
}

export function systemName(id: string) {
  return systems.find((s) => s.id === id)?.name ?? id
}
