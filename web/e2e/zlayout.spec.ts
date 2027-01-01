// Every page, and the screens that open inside them, is measured at several window sizes for things that are a little
// off: edges that nearly line up, overlaps, cut text, anything wider than the window, buttons off their row, uneven
// gaps. The rules are in DESIGN.md (Layout). Its name sorts last: it starts work that other files do not expect.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { audit, type Fault } from './layout/audit'
import { exceptions } from './layout/exceptions'
import { addresses, screens, workIn } from './layout/pages'

const sizes = [
  { name: 'laptop', width: 1366, height: 768, text: '' },
  { name: 'owner', width: 1464, height: 832, text: '' },
  { name: 'wide', width: 2560, height: 1300, text: '' },
  { name: 'phone', width: 390, height: 844, text: '' },
  // Settings, Text size: Larger.
  { name: 'large text', width: 1366, height: 768, text: '125%' },
]

/** LAYOUT_ONLY=/settings,/learn narrows a run while fixing; LAYOUT_REPORT=file.json keeps what was found. */
const only = process.env.LAYOUT_ONLY?.split(',')

async function measure(page: Page, what: string, found: (Fault & { where: string })[]) {
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
  // What starts folded shut is measured open: it is read open.
  await page.evaluate(() => {
    for (const fold of document.querySelectorAll('main details:not([open])')) (fold as HTMLDetailsElement).open = true
    // A lesson's examples, and what it keeps back until it is asked for.
    for (const shut of document.querySelectorAll<HTMLElement>('main .example-line[aria-expanded=false], main .your-turn button')) if (shut.matches('.example-line') || shut.textContent!.startsWith('Show')) shut.click()
  })
  for (const size of sizes) {
    await page.setViewportSize(size)
    await page.evaluate((text) => { document.documentElement.style.fontSize = text; scrollTo(0, 0) }, size.text)
    // Two frames for the new layout, and time for what moves to arrive.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))))
    await page.waitForTimeout(150)
    // The lab partner and the top bar place themselves after a new size; a busy 3D page takes its time about it. What
    // never settles is left to be reported.
    await page.waitForFunction(() => {
      const partner = document.querySelector('aside.partner')?.getBoundingClientRect(), tabs = document.querySelector('nav[aria-label=Main]')
      return (!partner || partner.right <= innerWidth + 1) && (!tabs || tabs.scrollWidth <= tabs.clientWidth + 2)
    }, undefined, { timeout: 4000 }).catch(() => {})
    for (const fault of await page.evaluate(audit)) {
      if (!exceptions.some((e) => e.rule === fault.rule && e.at.test(fault.at))) found.push({ ...fault, where: `${size.name} ${what}` })
    }
  }
}

/** The same fault at several sizes is one line. */
function report(found: (Fault & { where: string })[]) {
  if (process.env.LAYOUT_REPORT) writeFileSync(process.env.LAYOUT_REPORT, JSON.stringify(found, null, 1))
  const lines = new Map<string, string[]>()
  for (const f of found) {
    const line = `${f.rule}: ${f.at} (${f.detail})`
    lines.set(line, [...lines.get(line) ?? [], f.where])
  }
  return [...lines].map(([line, where]) => `${line}\n    on ${where.slice(0, 3).join('; ')}${where.length > 3 ? ` and ${where.length - 3} more` : ''}`)
}

test.use({ reducedMotion: 'reduce' })

test('every page lines up at every size', async ({ page, request, browser, baseURL }) => {
  test.setTimeout(900_000)
  // A button that is not there fails the screen at once, by name.
  page.setDefaultTimeout(30_000)
  await request.patch('/api/preferences', { data: { system: 'linux', textSize: 'standard' } })
  const list = (await addresses(request, readFileSync(resolve(import.meta.dirname, '../src/App.tsx'), 'utf8'), readFileSync(resolve(import.meta.dirname, '../src/lib/menus.ts'), 'utf8')))
    .filter((path) => !only || only.some((o) => path.startsWith(o)))
  // Every page asks which models there are, and with none listening that takes seconds. Ask once.
  const models = await (await request.get('/api/ai/models')).text()
  const found: (Fault & { where: string })[] = []
  const visit = async () => {
    const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' })
    const other = await context.newPage()
    await other.route('**/api/ai/models', (route) => route.fulfill({ contentType: 'application/json', body: models }))
    for (let path = list.shift(); path; path = list.shift()) {
      await other.goto(path)
      await expect(other.locator('h1, [role=dialog]').first(), path).toBeVisible({ timeout: 30_000 })
      await measure(other, path, found)
    }
    await context.close()
  }
  // A page of one system chooses that system for the whole app, so pages are read side by side only as far as that allows.
  await Promise.all([visit(), visit(), visit()])
  await request.patch('/api/preferences', { data: { system: 'linux' } })

  await page.route('**/api/ai/models', (route) => route.fulfill({ contentType: 'application/json', body: models }))
  for (const [name, open] of Object.entries(screens)) {
    if (only && !only.includes(name)) continue
    // A screen that carries on from the one before keeps its system.
    if (!/^(inside|the hand in|a mock exam result|a network incident report|a problem in a narrow)/.test(name)) await workIn(page, 'linux')
    await page.setViewportSize(sizes[1])
    await test.step(name, () => open(page))
    await measure(page, name, found)
  }
  await request.patch('/api/preferences', { data: { system: 'linux', examDate: '', studyReview: false } })
  expect(report(found)).toEqual([])
})

// Two rows of the top bar are for large text and small windows only. In an ordinary window it is one row, also with the
// most tabs and a model with a long name.
test('the top bar is one row in an ordinary window', async ({ page }) => {
  await page.setViewportSize(sizes[1])
  await page.goto('/bench')
  await expect(page.locator('h1')).toBeVisible()
  // The model's name comes later than the page, so this waits for it.
  await page.locator('#masthead .truncate').evaluate((name) => { name.textContent = 'qwen3-coder-30b-instruct-q4' })
  for (const size of [sizes[0], sizes[1]]) {
    await page.setViewportSize(size)
    await expect(page.locator('#masthead [data-crowded]'), size.name).toHaveCount(0)
  }
})

// A tall window once pushed the request far down the page, leaving empty space above it.
test('a job being worked on starts at the top, however tall the window', async ({ page }) => {
  for (const height of [768, 1400]) {
    await page.setViewportSize({ width: 1464, height })
    await page.goto('/problems?start=backup-not-running')
    await page.getByRole('button', { name: /^(Start|Continue) problem/ }).click()
    const sheet = page.getByRole('region', { name: 'Worksheet' })
    await expect(sheet).toBeVisible()
    const gap = await sheet.evaluate((el) => el.firstElementChild!.getBoundingClientRect().top - el.getBoundingClientRect().top)
    expect(gap, `space above the request in a window ${height} high`).toBeLessThanOrEqual(32)
  }
})

// The check itself: faults put into a page on purpose have to be found, each by its own rule.
test('the alignment check finds faults put there on purpose', async ({ page }) => {
  await page.setViewportSize(sizes[0])
  await page.goto('/settings/appearance')
  await expect(page.locator('h1')).toBeVisible()
  const planted: Record<string, string> = {
    'wider than the window': '<div style="width:1600px;height:20px">Too wide</div>',
    'cut off': '<p style="width:60px;overflow:hidden;white-space:nowrap">This sentence does not fit</p>',
    'overlap': '<p>First line of words</p><p style="margin-top:-24px">Second line on top</p>',
    'nearly aligned': '<div style="border:1px solid;height:30px;width:300px">one</div><div style="border:1px solid;height:30px;width:300px;margin-left:4px">two</div>',
    'not on one line': '<div style="display:flex;align-items:flex-start"><button style="height:32px;border:1px solid">One</button><button style="height:40px;border:1px solid;margin-top:6px">Two</button></div>',
    'side by side, not level': '<div style="display:flex;align-items:flex-start;gap:16px"><div style="border:1px solid;height:80px;width:300px">one</div><div style="border:1px solid;height:80px;width:300px;margin-top:5px">two</div></div>',
    'words not on one line': '<div style="display:flex;gap:20px;align-items:flex-start"><label>Keep review days</label><label style="display:flex;gap:8px;align-items:center">How many <input style="width:80px;height:34px" value="3"></label></div>',
    'rows not alike': '<ul style="width:300px"><li><span style="display:flex;flex-wrap:wrap;gap:0 16px"><a href="#">Short title</a><span>solved before</span></span></li><li><span style="display:flex;flex-wrap:wrap;gap:0 16px"><a href="#">A much longer title of a task</a><span>solved before, now without help</span></span></li></ul>',
    'unequal heights': '<div style="display:flex;align-items:center"><button style="height:32px;border:1px solid">One</button><button style="height:40px;border:1px solid">Two</button></div>',
    'uneven gaps': '<div><div class="x">a</div><div class="x" style="margin-top:8px">b</div><div class="x" style="margin-top:14px">c</div></div>',
    'scrolls sideways': '<div style="overflow-x:auto;width:200px"><div style="width:400px;height:10px"></div></div>',
  }
  for (const [rule, html] of Object.entries(planted)) {
    await page.evaluate((html) => {
      document.getElementById('planted')?.remove()
      document.querySelector('main')!.insertAdjacentHTML('afterbegin', `<div id="planted">${html}</div>`)
    }, html)
    expect((await page.evaluate(audit)).map((f) => f.rule), rule).toContain(rule)
  }
  // Inside a fold that starts shut.
  await page.evaluate((html) => {
    document.getElementById('planted')!.innerHTML = `<details><summary>More</summary>${html}</details>`
    for (const fold of document.querySelectorAll('main details:not([open])')) (fold as HTMLDetailsElement).open = true
  }, planted['words not on one line'])
  expect((await page.evaluate(audit)).map((f) => f.rule), 'inside a fold').toContain('words not on one line')
  await page.evaluate(() => document.getElementById('planted')!.remove())
})
