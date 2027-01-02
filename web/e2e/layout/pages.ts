// What the alignment check looks at. Pages come from the app's own list of addresses, so a new page is measured
// without being added here. Only an address with a part to fill in (/thing/:id) needs an example, and a new one fails
// the check until it has one.
import { expect, type APIRequestContext, type Page } from '@playwright/test'

/** An example for each address with a part to fill in. An empty list is filled from screens below. */
const examples: Record<string, string[]> = {
  '/learn/:id': ['/learn/file-permissions', '/learn/log-queries', '/learn/password-guessing', '/learn/account-takeover', '/learn/cloud-records', '/learn/cloud-secrets', '/learn/rhcsa-boot-recovery', '/learn/rhcsa-files', '/learn/rhcsa-sudo', '/learn/rhcsa-grep', '/learn/windows-dns', '/learn/windows-permissions', '/learn/windows-event-log', '/learn/windows-firewall', '/learn/windows-pc-network', '/learn/windows-disk', '/learn/windows-tasks', '/learn/windows-accounts', '/learn/windows-powershell-basics', '/learn/windows-web', '/learn/docker-and-podman'],
  '/rooms/:id': ['/rooms/nothing'],
  '/winserver/:id': ['/winserver/starters'],
  '/cloud/:id': ['/cloud/repair', '/cloud/audit', '/cloud/secrets'],
  '/security/:id': ['/security/patch', '/security/bounces', '/security/guessing', '/security/leaver'],
  '/networks/:id': ['/networks/ring', '/networks/rules', '/networks/floors', '/networks/spare', '/networks/edge'],
  '/real/:id': ['/real/rhcsa-two-machines', '/real/real-routers', '/real/docker-podman'],
  '/case/:id': ['/case/win-share-cannot-save'],
  '/builder/:job?': ['/builder'],
  // These need work to be started or a model to answer: see screens below.
  '/create/:id': [],
  '/attempts/:id': [],
  '/sandbox/:id': [],
}

/** Every address: the routes of App.tsx, then every link and tab of the menus. */
export async function addresses(request: APIRequestContext, app: string, menus: string) {
  const routes = [...app.matchAll(/<Route path="([^"*]+)"/g)].map((m) => m[1])
  const missing = routes.filter((r) => r.includes(':') && !(r in examples))
  expect(missing, 'give these an example in e2e/layout/pages.ts').toEqual([])
  const linked = [...menus.matchAll(/'(\/[^'#\s]*)(?:#[\w-]*)?'/g)].map((m) => m[1])
  return [...new Set([...routes.flatMap((r) => r.includes(':') ? examples[r] : [r]), ...linked])]
}

/**
 * Chooses the system, also in the page's own copy of the settings: the app draws a page again when the two differ, and
 * that would shut the window a link has just opened.
 */
export async function workIn(page: Page, system: string, more: Record<string, unknown> = {}) {
  const data = { system, ...more }
  await page.request.patch('/api/preferences', { data })
  if (page.url() === 'about:blank') return
  await page.evaluate((data) => {
    const kept = JSON.parse(localStorage.getItem('veyralabs.prefs') ?? '{}') as object
    localStorage.setItem('veyralabs.prefs', JSON.stringify({ ...kept, ...data }))
  }, data)
}

/** Today, the lists, lessons and places show each system's own work. */
const onSystem = (system: string, path: string) => async (page: Page) => {
  await workIn(page, system)
  await page.goto(path)
  await expect(page.locator('h1').first()).toBeVisible()
}

/** A date so many days from now, as the date box writes it. */
const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10)

const connected = (page: Page) => expect(page.locator('.terminal-bar').getByRole('status').filter({ hasText: /^Connected/ }).first()).toBeVisible({ timeout: 30_000 })

/** Screens that only appear after doing something, each starting from wherever the one before left the page. */
export const screens: Record<string, (page: Page) => Promise<void>> = {
  ...Object.fromEntries(['rocky', 'windows'].flatMap((system) => ['/', '/problems', '/learn', '/places', '/projects', '/skills', '/history']
    .map((path) => [`${path} on ${system}`, onSystem(system, path)]))),
  'a job ad read': async (page) => {
    await page.goto('/skills/job')
    await page.getByRole('textbox', { name: 'The job ad' }).fill('IT technician\nLinux, DNS, Wi-Fi, Kubernetes and user accounts in Active Directory.\n\nNice to have:\nPowerShell')
    await page.getByRole('button', { name: 'Read the ad' }).click()
    await expect(page.getByRole('heading', { name: 'Your ad' })).toBeVisible()
  },
  'a bench with machines': async (page) => {
    // Other tests may have left machines in the rack.
    await page.request.post('/api/bench/clear')
    await page.goto('/bench')
    await page.getByRole('button', { name: /^Switch/ }).click()
    await page.getByRole('button', { name: 'Add or open' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Ubuntu server/ }).click()
  },
  'inside a bench machine': async (page) => {
    await page.getByRole('button', { name: 'Look inside' }).click()
    await expect(page.getByRole('region', { name: /^Inside / })).toBeVisible()
  },
  'an RHCSA task': async (page) => {
    await workIn(page, 'rocky')
    const task = await (await page.request.post('/api/attempts', { data: { exerciseId: 'rhcsa-docs-account' } })).json() as { id: string }
    await page.goto(`/attempts/${task.id}`)
    await connected(page)
  },
  'a mock exam': async (page) => {
    await workIn(page, 'rocky')
    const exam = await (await page.request.post('/api/attempts', { data: { exerciseId: 'rhcsa-exam-1' } })).json() as { id: string }
    await page.goto(`/attempts/${exam.id}`)
    await connected(page)
  },
  'the exam task list': async (page) => {
    await page.getByRole('button', { name: 'Tasks', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Go to a task' })).toBeVisible()
  },
  'the hand in window': async (page) => {
    await page.getByRole('button', { name: 'Hand in' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  },
  'a mock exam result': async (page) => {
    await page.getByRole('dialog').getByRole('button', { name: 'Hand in' }).click()
    await expect(page.getByRole('heading', { name: /tasks passed/ })).toBeVisible({ timeout: 40_000 })
  },
  // The RHCSA plan with dates: the review days row under them, and Today on one of those days.
  'Today with review days to choose': async (page) => {
    await workIn(page, 'rocky', { examDate: day(60), studyReview: true })
    await page.goto('/')
    await expect(page.getByText('How many')).toBeAttached()
  },
  'Today on a review day': async (page) => {
    await workIn(page, 'rocky', { examDate: day(1), studyReview: true })
    await page.goto('/')
    await expect(page.locator('h1').first()).toBeVisible()
  },
  'a lesson recap': async (page) => {
    await page.goto('/learn/rhcsa-boot-recovery')
    await page.getByRole('button', { name: 'Recap' }).click()
    await expect(page.getByRole('dialog', { name: 'Recap' })).toBeVisible()
  },
  'the terminal of a bench switch': async (page) => {
    await page.request.post('/api/bench/clear')
    await page.goto('/bench')
    await page.getByRole('button', { name: /^Switch/ }).click()
    await expect(page.getByText('VLANs and trunks work as they do')).toBeAttached()
  },
  'what a check of a terminal job found': async (page) => {
    await page.goto('/winserver/starters')
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.getByRole('list', { name: 'The job now' })).toBeVisible()
  },
  'the storage page with long machine names': async (page) => {
    const machine = (name: string, bytes: number, ...tags: string[]) => ({ id: name, group: 'vms', name, folder: `D:\\Virtual Machines\\${name}`, bytes, note: 'A registered lab.', tags, removable: false, lost: '', ours: true, memoryMb: 4096, processors: 2, running: tags.length > 0 })
    await page.route('**/api/storage', (route) => route.fulfill({ json: { vmFolder: 'D:\\Virtual Machines', imageFolder: 'D:\\Images', items: [
      machine('Ubuntu', 9_000_000_000), machine('Ubuntu Server 26.04 LTS 64-bit for practice', 31_500_000_000), machine('veyralab-rocky-10-with-containers-baseline', 120_000_000_000, 'Registered lab'),
    ], totals: [{ id: 'vms', label: 'Virtual machines', bytes: 160_500_000_000 }], computer: { appMemoryBytes: 70_000_000, memoryMb: 32_768, processors: 24, diskFreeMb: 400_000 } } }))
    await page.goto('/settings/storage')
    await expect(page.getByText('veyralab-rocky-10-with-containers-baseline', { exact: true })).toBeVisible()
  },
  'the search box': async (page) => {
    await page.goto('/')
    await page.getByRole('button', { name: /Find anything/ }).click()
    await page.getByRole('combobox', { name: /Find a page/ }).fill('dns')
  },
  'the new problem window': async (page) => {
    await page.goto('/problems?make')
    await expect(page.getByRole('dialog')).toBeVisible()
  },
  'an answered question': async (page) => {
    await page.goto('/problems?view=questions')
    await page.getByRole('article').getByRole('radio').first().check()
    await page.getByRole('button', { name: 'Check answer' }).click()
  },
  'the lab partner open': async (page) => {
    await page.goto('/problems')
    await page.keyboard.press('Control+j')
    await expect(page.getByRole('button', { name: /^Close/ }).last()).toBeVisible()
  },
  'the lab partner beside a lesson': async (page) => {
    await page.goto('/learn/file-permissions')
    await page.keyboard.press('Control+j')
  },
  'a lesson with its terminal': async (page) => {
    await page.goto('/learn/file-permissions')
    await page.getByRole('button', { name: /^(Practice|Open the practice terminal)/ }).click()
    await connected(page)
  },
  // After the one above, whose terminal stays open: an exercise is then measured in the narrower column.
  'a lesson exercise with its answer': async (page) => {
    await page.goto('/learn/rhcsa-first-commands')
    await page.getByRole('region', { name: 'Your turn' }).first().getByRole('button', { name: 'Show one way' }).first().click()
  },
  'the window that starts a problem': async (page) => {
    await page.goto('/problems?start=backup-not-running')
    await expect(page.getByRole('dialog').getByLabel('Timer')).toBeVisible()
  },
  'a problem being worked on': async (page) => {
    await page.goto('/problems?start=backup-not-running')
    await page.getByRole('button', { name: /^(Start|Continue) problem/ }).click()
    await connected(page)
  },
  'inside a problem after a while away': async (page) => {
    // The note under the clock comes after ten seconds away and is gone again in five, so it is put there.
    await page.getByRole('region', { name: 'Worksheet' }).getByText('Time on this problem').locator('..').getByRole('status')
      .evaluate((note) => { note.textContent = 'Paused while you were away' })
  },
  'a problem in a narrow terminal with the lab partner': async (page) => {
    await connected(page)
    await page.keyboard.press('Control+j')
  },
  'the appearance of a problem desktop': async (page) => {
    await page.goto('/problems?start=backup-not-running')
    await page.getByRole('button', { name: /^(Start|Continue) problem/ }).click()
    await page.getByRole('button', { name: 'Desktop', exact: true }).click()
    await page.locator('.os-desktop button', { hasText: 'Settings' }).dispatchEvent('dblclick')
    await page.locator('.os-window.os-front').getByRole('button', { name: 'Appearance' }).or(page.getByRole('tab', { name: 'Appearance' })).click()
    await expect(page.getByLabel('Light or dark')).toBeVisible()
  },
  'the window that starts a project': async (page) => {
    await workIn(page, 'rocky')
    await page.goto('/projects?start=project-rocky-web-server')
    await expect(page.getByRole('dialog').getByLabel('Timer')).toBeVisible()
  },
  'a network incident': async (page) => {
    await page.goto('/noc')
    await page.getByRole('button', { name: /^The line that keeps coming back/ }).click()
    await page.getByRole('button', { name: 'Start: The line that keeps coming back' }).click()
    await page.getByRole('button', { name: /Tell Dana/ }).click()
  },
  'a network incident report': async (page) => {
    await page.getByRole('button', { name: 'Finish and see the report' }).click()
    await expect(page.getByRole('dialog', { name: 'Shift report' })).toBeVisible()
  },
  'a SOC shift': async (page) => {
    await page.goto('/soc')
    await page.getByRole('button', { name: 'Start a shift' }).or(page.getByRole('link', { name: 'Continue your shift' })).click()
    await page.waitForURL(/\/attempts\//)
    await page.getByRole('region', { name: 'Logs' }).locator('tbody button').first().click()
  },
}
