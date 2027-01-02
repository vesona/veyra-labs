import { myPages } from '../mine/pages'
import type { Prefs } from './prefs'
import type { Side } from './side'

/** The tabs inside a page, as [text, link]. A page shows them with <SectionTabs set="..." />. */
export const tabs = {
  Problems: [['Tickets', '/problems'], ['Questions', '/problems?view=questions']],
  Progress: [['Skills', '/skills'], ['Job ad', '/skills/job'], ['History', '/history'], ['Change records', '/history?view=records']],
  Security: [['Alert queue', '/soc'], ['Investigations', '/soc?view=investigations'], ['Rule tuning', '/soc?view=tuning'], ['Log search', '/soc?view=logs'], ['Security engineering', '/operations/security']],
  Network: [['Network desk', '/noc'], ['Network builder', '/builder'], ['Routers', '/operations/routers'], ['Drills', '/operations/drills']],
  Work: [['By topic', '/operations/progress'], ['History', '/operations/history']],
}

/**
 * The main tabs and what belongs with each, so related things are reached from one place. `paths` are the pages a tab
 * stays lit on; a `#` part of a link names a section on the page. A tab with `side: 'operations'` is in that menu, one
 * with none is under the chosen system. Settings and your own pages belong to the app.
 */
export const sections = [
  {
    tab: 'today', label: 'Today', to: '/', paths: ['/', '/practice'],
    items: [
      { to: '/', label: 'Today', note: 'What to work on next' },
      { to: '/practice', label: 'Find practice', note: 'Every kind of work, by topic and difficulty' },
      { to: '/history', label: 'Recent attempts', note: 'Pick up or review past work' },
      { to: '/skills', label: 'Your skills', note: 'Where you stand' },
    ],
  },
  {
    tab: 'places', label: 'Places', to: '/places', paths: ['/night', '/building', '/places', '/case', '/datacenter', '/basement'],
    items: [
      { to: '/places', label: 'Places and jobs', note: 'The rooms of the chosen system' },
      { to: '/building', label: 'The building', note: 'Everything at once, floor by floor' },
    ],
  },
  {
    tab: 'learn', label: 'Learn', to: '/learn', paths: ['/learn', '/rooms'],
    items: [
      { to: '/learn', label: 'Lessons', note: 'Read, try, check, then fix one. Each topic has a practice set.' },
    ],
  },
  {
    tab: 'problems', label: 'Problems', to: '/problems', paths: ['/problems', '/create', '/winserver', '/real'],
    items: [
      { to: '/problems', label: 'Tickets', note: 'Reports of something broken, to fix' },
      { to: '/problems?view=questions', label: 'Questions', note: 'Short checks on what you practiced' },
      { to: '/real/rhcsa-two-machines', label: 'Real machines', note: 'RHCSA tasks on two Rocky servers in VMware' },
      { to: '/real/docker-podman', label: 'Docker and Podman', note: 'Both tools on one real server in VMware' },
      { to: '/real/real-routers', label: 'Real routers', note: 'Fix a routed network of FRR routers in VMware' },
      { to: '/problems?make', label: 'New problem', note: 'Create one: describe it, or choose the faults' },
      { to: '/create', label: 'New problem by chat', note: 'In a conversation with your AI model' },
    ],
  },
  {
    tab: 'projects', label: 'Projects', to: '/projects', paths: ['/projects'],
    items: [{ to: '/projects', label: 'Projects', note: 'Build something and have it checked' }],
  },
  {
    tab: 'skills', label: 'Progress', to: '/skills', paths: ['/skills', '/history'],
    items: [
      { to: '/skills', label: 'Skills', note: 'What you solved in each one' },
      { to: '/skills/job', label: 'Job ad', note: 'Turn a job ad into what to practice' },
      { to: '/skills#questions', label: 'Questions by topic', note: 'What you have answered' },
      { to: '/skills#summary', label: 'Strong points', note: 'A short summary by your AI model' },
      { to: '/history', label: 'History', note: 'Every problem you took' },
      { to: '/history#answered', label: 'Answered questions', note: 'Right and wrong answers' },
      { to: '/history?view=records', label: 'Change records', note: 'What you wrote down after jobs' },
      { to: '/skills#scoring', label: 'How it is scored', note: 'What raises or lowers a skill' },
    ],
  },
  {
    side: 'operations', label: 'Today', to: '/operations', paths: ['/operations', '/practice'],
    items: [{ to: '/operations', label: 'Operations today', note: 'What to work on next in security, networks and the cloud' }],
  },
  {
    side: 'operations', label: 'Places', to: '/operations/places', paths: ['/operations/places', '/secops', '/case/warehouse'],
    items: [{ to: '/operations/places', label: 'Operations places', note: 'The warehouse and the security room' }],
  },
  {
    side: 'operations', label: 'Learn', to: '/operations/learn', paths: ['/operations/learn'],
    items: [{ to: '/operations/learn', label: 'Operations lessons', note: 'The cloud, routers, mail and security' }],
  },
  {
    side: 'operations', label: 'Security', to: '/soc', paths: ['/soc', '/operations/security', '/security'],
    items: [
      { to: '/soc', label: 'Alert queue', note: 'Security (SOC): real attack or false alarm' },
      { to: '/soc?view=investigations', label: 'Investigations', note: 'Solve one case from its logs' },
      { to: '/soc?view=tuning', label: 'Rule tuning', note: 'Catch attacks with few false alarms' },
      { to: '/soc?view=logs', label: 'Log search', note: 'Search logs and write alert rules in KQL' },
      { to: '/operations/security', label: 'Security engineering', note: 'Weaknesses in servers, and false mail' },
      { to: '/soc?view=settings', label: 'Shift settings', note: 'Length, difficulty, cases and AI help' },
    ],
  },
  {
    side: 'operations', label: 'Network', to: '/noc', paths: ['/noc', '/builder', '/operations/routers', '/networks', '/operations/drills'],
    items: [
      { to: '/noc', label: 'Network desk', note: 'NOC: keep a company’s network working' },
      { to: '/builder', label: 'Network builder', note: 'Set up offices: cables, VLANs and routes' },
      { to: '/operations/routers', label: 'Routers', note: 'NAT, tunnels and routing between sites' },
      { to: '/operations/drills', label: 'Networking drills', note: 'IPv4 and network output' },
    ],
  },
  {
    side: 'operations', label: 'Bench', to: '/bench', paths: ['/bench'],
    items: [{ to: '/bench', label: 'Bench', note: 'Your own rack of simulated machines. No task, no grade' }],
  },
  {
    side: 'operations', label: 'Cloud', to: '/operations/cloud', paths: ['/operations/cloud', '/cloud'],
    items: [{ to: '/operations/cloud', label: 'Cloud', note: 'Networks, access rights and storage in AWS' }],
  },
  {
    side: 'operations', label: 'Progress', to: '/operations/progress', paths: ['/operations/progress', '/operations/history'],
    items: [
      { to: '/operations/progress', label: 'Operations progress', note: 'How far you are with each topic' },
      { to: '/operations/history', label: 'Operations history', note: 'Every shift and investigation you took' },
    ],
  },
  ...myPages.map((p) => ({ label: p.label, to: p.path, paths: [p.path], items: [{ to: p.path, label: p.label, note: '' }] })),
  {
    label: 'Settings', to: '/settings', paths: ['/settings'],
    items: [
      { to: '/settings', label: 'General', note: 'AI model and lab machines' },
      { to: '/settings/all', label: 'All settings', note: 'Search, reset, export, or ask the AI' },
      { to: '/settings#labs', label: 'Lab VMs', note: 'Add and check your own VMs' },
      { to: '/settings/appearance', label: 'Appearance', note: 'Themes, reading, terminal, scrolling' },
      { to: '/settings/advanced', label: 'Advanced', note: 'Limits, history and reset' },
      { to: '/settings/storage', label: 'Storage', note: 'Space, memory and what you can remove' },
      { to: '/settings/storage#data', label: 'Your data', note: 'Moving, and clearing it' },
      { to: '/settings/privacy', label: 'Privacy and data', note: 'What is stored, what goes online, and VMs' },
    ],
  },
]

export type NavSection = (typeof sections)[number]

export type TabId = 'today' | 'places' | 'learn' | 'problems' | 'projects' | 'skills'
/** The setting that shows or hides a tab. */
export const tabSetting = (id: TabId) => `tab${id[0].toUpperCase()}${id.slice(1)}` as `tab${Capitalize<TabId>}`

const choosable = sections.flatMap((s) => ('tab' in s ? [s.tab as TabId] : []))

/** Every tab a person may move, in their order. One the saved order does not name keeps its usual place after the rest. */
export function tabOrder(saved: string): TabId[] {
  const named = [...new Set(saved.split(' '))].filter((id): id is TabId => (choosable as string[]).includes(id))
  return [...named, ...choosable.filter((id) => !named.includes(id))]
}

/** The tabs to show: the chosen ones in the chosen order, or those of Operations, then any of your own pages. Settings has its own icon. */
export const shownSections = (prefs: Prefs, side: Side): NavSection[] => [
  ...side === 'operations' ? sections.filter((s) => 'side' in s)
    : tabOrder(prefs.tabOrder).filter((id) => prefs[tabSetting(id)]).map((id) => sections.find((s) => 'tab' in s && s.tab === id)!),
  ...sections.filter((s) => !('tab' in s) && !('side' in s) && s.to !== '/settings'),
]

// The two Today pages are the start of every other address, so they only match in full.
const alone = ['/', '/operations']
const covers = (section: NavSection, path: string) => section.paths.filter((p) => path === p || (!alone.includes(p) && path.startsWith(`${p}/`)))
/** Whether a page belongs under this tab. Where two tabs name the page, such as a room under /case, the closer one has it. */
export const within = (section: NavSection, path: string) => {
  const own = Math.max(0, ...covers(section, path).map((p) => p.length))
  return own > 0 && sections.every((s) => covers(s, path).every((p) => p.length <= own))
}
