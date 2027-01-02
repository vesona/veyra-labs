// Pages and working screens are checked against the WCAG 2.2 A and AA rules a program can decide, in both themes.
// Its name sorts last on purpose: the files share one database, and the others expect to start from an empty one.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const pages = [
  '/', '/practice', '/practice?topic=networking&level=2', '/learn', '/learn/file-permissions',
  '/learn/rhcsa-boot-recovery', '/learn/docker-and-podman', '/real/docker-podman', '/learn/pitfalls', '/learn/drills', '/rooms', '/problems', '/problems?view=questions', '/ask', '/projects',
  '/winserver/starters', '/cloud/repair', '/cloud/audit', '/learn/cloud-records', '/cloud/secrets', '/learn/cloud-secrets', '/security/patch', '/security/bounces', '/security/guessing', '/learn/password-guessing', '/security/leaver', '/learn/account-takeover', '/networks/ring',
  '/networks/rules', '/networks/floors', '/networks/spare', '/networks/edge', '/skills', '/skills/job', '/history', '/create', '/operations', '/operations/places', '/operations/learn', '/operations/security', '/operations/drills', '/operations/cloud', '/operations/progress', '/soc', '/soc?view=investigations',
  '/soc?view=tuning', '/soc?view=logs', '/learn/log-queries', '/noc', '/builder', '/bench', '/building', '/case/win-share-cannot-save', '/places', '/settings',
  '/settings/appearance', '/settings/advanced', '/settings/storage', '/settings/privacy', '/settings/all', '/real/rhcsa-two-machines', '/real/real-routers',
]

// Screens that only appear after doing something. The tests share one database, so a shift is started once.
let shift = ''
const screens: Record<string, (page: Page) => Promise<void>> = {
  'the search box': async (page) => {
    await page.goto('/')
    await page.getByRole('button', { name: /Find anything/ }).click()
    await page.getByRole('combobox', { name: /Find a page/ }).fill('dns')
  },
  'an answered question': async (page) => {
    await page.goto('/problems?view=questions')
    await page.getByRole('article').getByRole('radio').first().check()
    await page.getByRole('button', { name: 'Check answer' }).click()
    await expect(page.getByText(/^(Right|Not quite)\.$/)).toBeVisible()
  },
  'a problem being worked on': async (page) => {
    await page.goto('/problems?start=backup-not-running')
    await page.getByRole('button', { name: 'Start problem' }).click()
    await expect(page.getByText(/^Connected/)).toBeVisible()
  },
  'Today on Rocky Linux': async (page) => {
    await page.request.patch('/api/preferences', { data: { system: 'rocky' } })
    await page.goto('/')
    await page.getByRole('button', { name: /^All \d+ of the day/ }).click()
    await page.request.patch('/api/preferences', { data: { system: 'linux' } })
  },
  'the RHCSA exam topics': async (page) => {
    await page.request.patch('/api/preferences', { data: { system: 'rocky' } })
    await page.goto('/skills')
    await page.locator('summary', { hasText: 'Documentation' }).click()
    // The checks after this one expect Linux. The open page stays as it is.
    await page.request.patch('/api/preferences', { data: { system: 'linux' } })
  },
  'a network incident': async (page) => {
    await page.goto('/noc')
    await page.getByRole('button', { name: /^The line that keeps coming back/ }).click()
    await page.getByRole('button', { name: 'Start: The line that keeps coming back' }).click()
    await page.getByRole('button', { name: /Tell Dana/ }).click()
  },
  // Carries on from the one above, which the browser has kept.
  'a network incident report': async (page) => {
    await page.goto('/noc')
    await page.getByRole('button', { name: 'Finish and see the report' }).click()
    await expect(page.getByRole('dialog', { name: 'Shift report' })).toBeVisible()
  },
  'a SOC shift': async (page) => {
    if (shift) await page.goto(shift)
    else {
      await page.goto('/soc')
      await page.getByRole('button', { name: 'Start a shift' }).click()
      await page.waitForURL(/\/attempts\//)
      shift = page.url()
    }
    await page.getByRole('region', { name: 'Logs' }).locator('tbody button').first().click()
  },
  'a lesson with its practice drawer open': async (page) => {
    await page.goto('/learn/file-permissions')
    await page.getByRole('button', { name: /^(Practice|Open the practice terminal)/ }).click()
    await expect(page.getByText(/^Connected/)).toBeVisible()
  },
}

async function violations(page: Page, name: string) {
  // Lets the page's own data arrive. A page that keeps asking for something is checked after three seconds.
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
  // What has scrolled halfway under the top bar counts as covered, so every page is looked at from its top.
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(100)
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return result.violations.flatMap((v) => v.nodes.slice(0, 4)
    .map((n) => `${name}: ${v.id} (${v.nodes.length}) ${n.target.join(' ')} ${n.any[0]?.message ?? n.all[0]?.message ?? ''}`))
}

// The three looks are checked side by side, since each is mostly waiting for pages. What needs something done first is
// done one look at a time, so two never start the same work at once.
test('no accessibility violations, light and dark at 1280px and light at 390px', async ({ browser, baseURL, request }) => {
  test.setTimeout(240_000)
  // The app is dark until told otherwise, so without this the light looks would be checked in dark.
  await request.patch('/api/preferences', { data: { theme: 'system' } })
  // Every page asks which models there are. With none listening that takes two seconds or more and requests queue
  // behind each other, so the page never went quiet. Ask once and give every page that same answer.
  const models = await (await request.get('/api/ai/models')).text()
  const looks = await Promise.all(([['light', 1280], ['dark', 1280], ['light', 390]] as const).map(async ([scheme, width]) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height: 800 }, colorScheme: scheme, reducedMotion: 'reduce' })
    const page = await context.newPage()
    page.setDefaultTimeout(20_000)
    await page.route('**/api/ai/models', (route) => route.fulfill({ contentType: 'application/json', body: models }))
    return { page, label: `${scheme} ${width}px` }
  }))
  const found: string[] = []
  await Promise.all(looks.map(async ({ page, label }) => {
    for (const path of pages) {
      await page.goto(path)
      // By tag: an open window hides the page behind it from getByRole. Three looks load at once, on a computer that may be busy with other copies: allow for a slow 3D page.
      await expect(page.locator('h1').first(), `${label} ${path}`).toBeVisible({ timeout: 30_000 })
      found.push(...await violations(page, `${label} ${path}`))
    }
  }))
  for (const { page, label } of looks) {
    // A page of one system chooses that system, and the screens below start from Linux.
    await request.patch('/api/preferences', { data: { system: 'linux' } })
    for (const [name, open] of Object.entries(screens)) {
      await open(page)
      found.push(...await violations(page, `${label} ${name}`))
    }
    await page.context().close()
  }
  expect(found.sort()).toEqual([])
})

// The study plan, a mock exam and its result need Rocky Linux chosen. The 3D tests can come after this one, so Linux is chosen again.
test('no accessibility violations in the RHCSA screens', async ({ browser, baseURL, request }) => {
  test.setTimeout(120_000)
  await request.patch('/api/preferences', { data: { theme: 'system', system: 'rocky' } })
  const exam = await (await request.post('/api/attempts', { data: { exerciseId: 'rhcsa-exam-1' } })).json() as { id: string }
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 800 }, colorScheme: 'light', reducedMotion: 'reduce' })
  const page = await context.newPage(), found: string[] = []
  const both = async (name: string) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      found.push(...await violations(page, `${colorScheme} ${name}`))
    }
  }
  await page.goto('/')
  await page.getByText('Set your exam date and study time').click()
  await both('study plan')
  await page.goto(`/attempts/${exam.id}`)
  await expect(page.getByText(/^Connected/)).toBeVisible()
  await both('mock exam')
  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hand in' }).click()
  await expect(page.getByRole('heading', { name: /tasks passed/ })).toBeVisible({ timeout: 40_000 })
  // The button that was pressed is gone, so the keyboard starts again at the result.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await both('mock exam result')
  await context.close()
  await request.patch('/api/preferences', { data: { system: 'linux' } })
  expect(found).toEqual([])
})

// The themes with color change large areas, so their words are read again on a few pages that show most kinds of part.
test('no contrast violations in the themes with color', async ({ browser, baseURL, request }) => {
  test.setTimeout(240_000)
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const page = await context.newPage(), found: string[] = []
  for (const theme of ['blueprint', 'wren', 'patch', 'manual', 'daylight']) {
    for (const [system, paths] of [['linux', ['/', '/learn/file-permissions', '/problems?view=questions', '/operations', '/settings/appearance']], ['windows', ['/']], ['rocky', ['/']]] as const) {
      await request.patch('/api/preferences', { data: { theme, system } })
      for (const path of paths) {
        await page.goto(path)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        found.push(...await violations(page, `${theme} ${system} ${path}`))
      }
    }
  }
  const own = 'name=Mine; background=#3a1020; panel=#4a1830; text=#777777; linux=#335533; windows=#3060ff; rocky=#ff40a0; operations=#c08000; strength=100; bar=filled'
  await request.patch('/api/preferences', { data: { theme: 'custom', customTheme: own, system: 'linux' } })
  for (const path of ['/', '/settings/appearance', '/problems?view=questions']) {
    await page.goto(path)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'custom')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    found.push(...await violations(page, `own ${path}`))
  }
  await context.close()
  await request.patch('/api/preferences', { data: { theme: 'system', system: 'linux', customTheme: '' } })
  expect(found.sort()).toEqual([])
})
