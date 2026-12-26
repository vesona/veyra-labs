/** A site's server, reached from the desk: the windows of the clinic's server that make sense on any Windows server. */
import { useState } from 'react'
import '../night/hud.css'
import '../screens/laptop.css'
import { Network, Services } from '../cases/ServerDesktop'
import { Events } from '../cases/desktop/Events'
import { TaskManager } from '../cases/desktop/TaskManager'
import { PowerShell, type Terminal } from '../pages/CaseMachine'
import Shell, { type App } from '../screens/os/Shell'
import { program } from '../screens/os/program'
import type { IconName } from '../screens/os/kit'
import { addressFault, type Site } from '../site/model'
import { SITES, type SiteId } from './company'

const HostFirewall = program(() => import('../cases/desktop/windows/HostFirewall'))
const NetworkTest = program(() => import('../cases/desktop/windows/NetworkTest'))

export default function ServerDesk({ id, site, clock, change, close }: { id: SiteId; site: Site; clock: string; change: (next: Site) => void; close: () => void }) {
  const [terminal, show] = useState<Terminal>({ lines: [] })
  const app = (name: string, title: string, icon: IconName, body: App['body'], more?: Partial<App>): App => ({ id: name, title, icon, body, ...more })
  return (
    <div className="laptop contents">
      <Shell desk={`noc.${id}`} name={`${SITES[id].name} server`} note="Simulated computer" clock={clock} close={close} fromPage first="services" network={{ fault: addressFault(site, 'server'), open: 'network' }} apps={[
        app('services', 'Services', 'services', <Services site={site} change={change} />),
        app('network', 'Network', 'network', <Network site={site} change={change} />, { size: [460, 420] }),
        app('nettest', 'Network tools', 'pulse', <NetworkTest site={site} />, { size: [520, 380] }),
        app('wf', 'Windows Firewall', 'firewall', <HostFirewall site={site} change={change} />, { size: [640, 440] }),
        app('log', 'Event log', 'log', <Events site={site} />, { size: [760, 460], large: true }),
        app('tasks', 'Task Manager', 'tasks', <TaskManager site={site} change={change} />, { size: [520, 340] }),
        app('shell', 'PowerShell', 'shell', <PowerShell site={site} change={change} terminal={terminal} show={show} />, { dark: true, wide: true, large: true, size: [760, 440] }),
      ]} />
    </div>
  )
}
