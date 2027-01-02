import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

// Never the real model server: nothing listens here.
test.beforeAll(async ({ request }) => {
  const saved = await request.put('/api/ai/settings', {
    data: { endpoint: 'http://127.0.0.1:9/v1', model: '', temperature: 0.2, maxTokens: 2000, timeoutSeconds: 30 },
  })
  expect(saved.status(), await saved.text()).toBeLessThan(300)
})

/** Errors thrown by the page itself. A refused request is the server's answer, not a broken screen. */
let errors: string[] = []
test.beforeEach(({ page }) => {
  errors = []
  page.on('pageerror', (e) => errors.push(e.message))
})
test.afterEach(() => expect(errors).toEqual([]))

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name })

/** Answers a lesson's check from the lesson's own file, so that new wording needs no change here. */
async function answer(page: Page, lesson: string, wrong: number[] = []) {
  const file = join(import.meta.dirname, `../../src/VeyraLabs.Api/Learning/Content/${lesson}.lesson.json`)
  const { checks } = JSON.parse(readFileSync(file, 'utf8')) as { checks: { answer: string; wrong: string[] }[] }
  for (const [i, check] of checks.entries())
    await page.locator('#check fieldset').nth(i).getByRole('radio', { name: (wrong.includes(i) ? check.wrong[0] : check.answer).replaceAll('`', ''), exact: true }).check()
  return checks.length
}

for (const [path, title] of [['/', 'Today'], ['/learn', 'Learn'], ['/rooms', 'Learn'], ['/problems', 'Problems'], ['/problems?view=questions', 'Problems'], ['/projects', 'Projects'],
  ['/skills', 'Progress'], ['/history', 'Progress'], ['/create', 'New problem by chat'], ['/sandbox', ''], ['/soc', 'Security'], ['/noc', 'Network'], ['/operations', 'Today'], ['/operations/places', 'Places'], ['/operations/learn', 'Learn'], ['/operations/security', 'Security'], ['/operations/routers', 'Network'], ['/operations/drills', 'Network'], ['/operations/cloud', 'Cloud'], ['/operations/progress', 'Progress'], ['/operations/history', 'Progress'], ['/settings', 'Settings'],
  ['/settings/appearance', ''], ['/settings/advanced', '']]) {
  test(`${path} opens`, async ({ page }) => {
    await page.goto(path)
    await expect(title ? heading(page, title) : page.getByRole('heading', { level: 1 })).toBeVisible()
  })
}

test('a lesson: step through it, try the model, pass the check', async ({ page }) => {
  await page.goto('/learn/file-permissions')
  await expect(heading(page, 'Reading file permissions')).toBeVisible()

  await page.getByRole('button', { name: 'Show what it prints' }).first().click()
  await expect(page.locator('#part-1').getByText('Notes for the editors').last()).toBeVisible()
  await page.getByRole('combobox', { name: 'The person asking' }).selectOption('2')
  await expect(page.getByText(/Only the\s+everyone else\s+set counts/)).toBeVisible()

  await answer(page, 'file-permissions')
  await page.getByRole('button', { name: 'Check my answers' }).click()
  await expect(page.getByText('Passed. This lesson is complete.')).toBeVisible()

  await page.getByRole('button', { name: 'Explain it another way' }).first().click()
  await expect(page.getByRole('textbox', { name: 'Ask your lab partner' })).toHaveValue(/explain "Three questions, asked three times" another way/)
  await page.goto('/learn')
  await expect(page.getByText('Completed', { exact: true })).toBeVisible()
})

test('a failed lesson check keeps its answers until they are asked for', async ({ page }) => {
  await page.goto('/learn/file-permissions')
  const all = await answer(page, 'file-permissions', [3])
  await page.getByRole('button', { name: 'Check my answers' }).click()
  await expect(page.getByText(`${all - 1} of ${all} right.`, { exact: false })).toBeVisible()
  await expect(page.getByText('Answer', { exact: true })).toHaveCount(all - 1)
  await page.getByRole('button', { name: 'Show the answers' }).click()
  await expect(page.getByText('Answer', { exact: true })).toHaveCount(all)
})

test('a lesson named in a lesson is a link, and the way back leads to the same part', async ({ page }) => {
  await page.goto('/learn/rocky-lvm')
  await page.locator('#part-2').getByRole('button', { name: 'Show what it prints' }).first().click()
  await expect(page.locator('#part-2')).toContainText('not larger than existing size')
  await page.getByRole('link', { name: 'mounts lesson' }).click()
  await expect(heading(page, 'Disks that are there after a reboot')).toBeVisible()
  await page.getByRole('link', { name: 'Back to Extending logical volumes' }).click()
  await expect(page).toHaveURL(/rocky-lvm#part-5$/)
  await expect(page.locator('#part-5')).toBeInViewport()
  await expect(page.locator('#part-2')).toContainText('not larger than existing size')
})

test('the description stands at the middle of a tall window', async ({ page }) => {
  await page.setViewportSize({ width: 1830, height: 1400 })
  for (const path of ['/problems', '/projects', '/noc', '/operations/cloud', '/operations/security']) {
    await page.goto(path)
    const middle = async () => { const box = await page.locator('main .sheet').first().boundingBox(); return box ? Math.round((box.y + box.height / 2) / 14) : 0 }
    // Out of 100, from the top.
    await expect.poll(middle, { message: path }).toBeGreaterThan(44)
    expect(await middle(), path).toBeLessThan(62)
  }
})

test('a missed question is due, on the question page and on Today', async ({ page, request }) => {
  // A Rocky lesson opened by an earlier test has changed the system, and Today on Rocky is the study plan.
  await request.patch('/api/preferences', { data: { system: 'linux' } })
  await page.goto('/problems?view=questions')
  const answers = page.getByRole('article').getByRole('radio')
  await answers.first().waitFor()
  // The answers are shuffled, so answer until one is wrong.
  for (;;) {
    await answers.first().check()
    await page.getByRole('button', { name: 'Check answer' }).click()
    const verdict = page.getByText(/^(Right|Not quite)\.$/)
    await expect(verdict).toBeVisible()
    if ((await verdict.innerText()) === 'Not quite.') break
    await page.getByRole('button', { name: 'Next question' }).click()
  }
  await page.goto('/')
  await page.getByRole('link', { name: 'Go over your review questions' }).click()
  await expect(page.getByText('You missed this last time.')).toBeVisible()
})

test('a simulated problem: find text in the terminal', async ({ page }) => {
  await page.goto('/problems?start=backup-not-running')
  await page.getByRole('button', { name: 'Start problem' }).click()
  await page.waitForURL(/\/attempts\//)
  await expect(page.getByText(/^Connected/)).toBeVisible()

  await page.locator('.xterm-helper-textarea').press('Control+Shift+F')
  const find = page.getByRole('textbox', { name: 'Find in the terminal' })
  await expect(find).toBeFocused()
  await find.fill('zebra-not-here')
  await expect(page.getByRole('search').getByText('No match')).toBeVisible()
  await find.press('Escape')
  await expect(find).toBeHidden()

  await page.locator('.xterm-helper-textarea').pressSequentially('echo zebra-here\n')
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await find.fill('zebra-here')
  // xterm draws a found match as a selection.
  await expect(page.locator('.xterm-selection div').first()).toBeAttached()
  await expect(page.getByRole('search').getByText('No match')).toBeHidden()
})

test('the review of a task does not call a step that a later one finishes a mistake', async ({ page, request }) => {
  const task = await (await request.post('/api/attempts', { data: { exerciseId: 'rhcsa-files-first-folder', seed: 1 } })).json() as { id: string; ticket: string }
  const [file, folder] = [/file `(\w+)\.txt`/, /folder `(\w+)`/].map((name) => name.exec(task.ticket)![1])
  await page.goto(`/attempts/${task.id}`)
  await expect(page.getByText(/^Connected/)).toBeVisible()
  const type = page.locator('.xterm-helper-textarea')
  for (const line of ['cd /srv/practice', `sudo mkdir -p ${folder}/old`, `sudo cp ${file}.txt ${folder}`, `sudo mv ${file}.txt ${folder}/old`, `sudo mv ${folder}/${file}.txt ${folder}/today.txt`, 'sudo rm scratch.tmp', 'ls -R'])
    await type.pressSequentially(`${line}\n`)
  await expect(page.locator('.xterm-rows')).toContainText(`./${folder}/old:`)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.getByText(`Not met until a later step: The copy in ${folder} has only its new name`)).toBeVisible()
  await expect(page.getByText(/^No longer passes/)).toHaveCount(0)
  // The task was on Rocky, and the tests after this one expect Linux.
  await request.patch('/api/preferences', { data: { system: 'linux' } })
})

test('a SOC shift: work an alert, build a timeline and hand over', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/soc')
  await page.getByRole('button', { name: 'Start a shift' }).click()
  await page.waitForURL(/\/attempts\//)
  const queue = page.getByRole('region', { name: 'Worksheet' })
  await expect(queue.getByRole('heading', { name: /Alert queue \d+ of \d+ open/ })).toBeVisible()

  // Open a record the first alert is about and put it on the timeline.
  const logs = page.getByRole('region', { name: 'Logs' })
  await logs.locator('tbody button').first().click()
  await logs.getByRole('button', { name: 'Add to the timeline' }).click()
  await queue.getByRole('textbox', { name: /Note on the record/ }).fill('First sign of it')

  // Decide every alert. The first is escalated, so it gets a report.
  const rows = queue.locator('li button.grid')
  const count = await rows.count()
  for (let i = 0; i < count; i++) {
    await rows.nth(i).click()
    await queue.getByRole('button', { name: i === 0 ? 'Escalate' : 'Close as false alarm' }).click()
  }
  await rows.nth(0).click()
  await queue.getByRole('textbox', { name: 'Account they got into, or tried' }).fill('someone')

  // What was saved is still there after leaving.
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(queue.getByRole('textbox', { name: /Note on the record/ })).toHaveValue('First sign of it')
  await expect(queue.getByRole('heading', { name: 'Alert queue All decided' })).toBeVisible()

  await queue.getByRole('textbox', { name: 'Hand over the shift' }).fill('One alert escalated, the others closed as harmless.')
  await queue.getByRole('button', { name: 'Submit the shift' }).click()
  await expect(queue.getByRole('heading', { name: 'Your answers' })).toBeVisible()
})

test('New problem is on Problems and in the search', async ({ page }) => {
  await page.goto('/problems')
  await page.getByRole('main').getByRole('link', { name: 'New problem' }).click()
  const maker = page.getByRole('dialog', { name: 'New problem' })
  await expect(maker.getByLabel('What do you want to practice?')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(maker).toBeHidden()
  await expect(page).toHaveURL(/\/problems$/)
  // An older link keeps what it asked for.
  await page.goto('/ask?wish=Something%20about%20cron')
  await expect(maker.getByLabel('What do you want to practice?')).toHaveValue('Something about cron')
  await page.goto('/')
  await page.getByRole('button', { name: /Find anything/ }).click()
  await page.getByRole('combobox', { name: /Find a page/ }).fill('create')
  await expect(page.getByRole('option').first()).toContainText(/create/i)
  await expect(page.getByRole('option', { name: /New problem/ })).toBeVisible()
})

test('a room lists its tasks and leads to the next one', async ({ page }) => {
  await page.goto('/learn')
  await page.getByRole('region', { name: 'Files and the command line' }).getByRole('button', { name: /^Files and the command line/ }).click()
  await page.getByRole('button', { name: /^Practice set/ }).first().click()
  await page.getByRole('link', { name: 'Open the practice set' }).click()
  await page.getByRole('link', { name: 'Do this next' }).click()
  await expect(page).not.toHaveURL(/\/rooms/)
})

test('an old 2D office address opens places and jobs', async ({ page }) => {
  await page.goto('/night?view=2d')
  await expect(page).toHaveURL(/\/places$/)
  await expect(heading(page, 'Places')).toBeVisible()
})

test('a saved 2D choice opens places and jobs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('veyralabs.problem.where', '2d'))
  await page.goto('/problems')
  await expect(page).toHaveURL(/\/places$/)
  await expect(heading(page, 'Places')).toBeVisible()
})

test('a saved 2D office view opens places and jobs', async ({ page }) => {
  await page.addInitScript(() => {
    const saved = JSON.parse(localStorage.getItem('veyralabs.prefs') ?? '{}')
    localStorage.setItem('veyralabs.prefs', JSON.stringify({ ...saved, nightView: 'flat' }))
    localStorage.setItem('veyralabs.prefs.unsaved', JSON.stringify({ nightView: 'flat' }))
  })
  await page.goto('/night')
  await expect(page).toHaveURL(/\/places$/)
  await expect(heading(page, 'Places')).toBeVisible()
  // Sent once: the old choice does not keep the 3D office out of reach.
  await page.goto('/night?view=3d')
  await expect(page).toHaveURL(/\/night$/)
  await expect(page.locator('[data-ready=true]')).toBeVisible({ timeout: 60_000 })
})

test('Today has a named picture of the office that opens places', async ({ page }) => {
  await page.goto('/')
  const places = page.getByRole('link', { name: 'The Operations Room. Go to its jobs' })
  await expect(places).toBeVisible()
  await places.click()
  await expect(page).toHaveURL(/\/places#office$/)
})

test('an open problem lights its Today rack and opens from there', async ({ page }) => {
  await page.goto('/problems?start=backup-not-running')
  await page.getByRole('button', { name: 'Start problem' }).click()
  await page.waitForURL(/\/attempts\//)
  const attempt = page.url().split('/').pop()!
  await page.goto('/')
  const rack = page.getByRole('link', { name: /Resume .* at backup-01/ })
  await expect(rack).toBeVisible()
  await rack.click()
  await expect(page).toHaveURL(new RegExp(`/attempts/${attempt}$`))
})

test('Find practice: choose a topic and a difficulty, start, and come back to the same list', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /^Find practice by topic/ }).click()
  const filters = page.getByRole('complementary', { name: 'Filters' })
  await filters.getByRole('checkbox', { name: /^Networking/ }).check()
  await filters.getByRole('checkbox', { name: /^Intermediate/ }).check()
  // Work comes before reading, and one thing is offered to start with.
  const start = page.getByRole('region', { name: 'A good one to do now' })
  const title = await start.getByRole('listitem').locator('.font-serif').innerText()
  await expect(page.getByRole('heading', { level: 2, name: 'Fix what is broken' })).toBeVisible()
  await page.getByRole('article', { name: title }).getByRole('button', { name: 'Start' }).click()
  await expect(page.getByText(title).first()).toBeVisible()
  // The page that opens takes "start" out of its address when its list arrives. A Back in the same few milliseconds is
  // lost in the browser, so wait for that. A person would press Back once more.
  await expect(page).not.toHaveURL(/\/practice|[?&]start=/)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Remove the filter Networking' })).toBeVisible()
  await expect(filters.getByRole('checkbox', { name: /^Intermediate/ })).toBeChecked()
  // What was opened may belong to another system, and the tests after this one expect Linux.
  await page.request.patch('/api/preferences', { data: { system: 'linux' } })
})

test('Problems: filters add up, show as tags, and the list can be sorted', async ({ page }) => {
  await page.goto('/problems')
  const filters = page.getByRole('complementary', { name: 'Filters' }), rows = page.locator('.work-row')
  const all = await page.getByText(/^\d+ problems$/).innerText()
  await filters.getByRole('checkbox', { name: /^Networking/ }).check()
  await filters.getByRole('checkbox', { name: /^Services/ }).check()
  await expect(page.getByText(/^\d+ of \d+ problems$/)).toBeVisible()
  await expect(rows.filter({ hasNotText: /Networking|Services/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove the filter Networking' }).click()
  await expect(rows.filter({ hasText: 'Networking' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(page.getByText(all, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Sort/ }).click()
  await page.getByRole('button', { name: 'Name', exact: true }).click()
  const titles = await page.locator('.work-row .font-serif').allTextContents()
  expect(titles).toEqual(titles.toSorted((a, b) => a.localeCompare(b)))
})

test('a new project is asked for at the top of the page', async ({ page }) => {
  await page.goto('/projects')
  await page.getByRole('button', { name: 'New project' }).click()
  await expect(page.getByRole('dialog', { name: 'New project' })).toBeVisible()
})

test('the town on Today: a building for each topic, which opens its practice', async ({ page }) => {
  await page.goto('/')
  const building = page.getByRole('link', { name: /^Networking \d+ of \d+ done$/ })
  await building.click()
  await expect(heading(page, 'Find practice')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove the filter Networking' })).toBeVisible()
})

test('a problem left open is resumed from the list', async ({ page }) => {
  await page.goto('/problems?start=files-change-setting')
  await page.getByRole('button', { name: 'Start problem' }).click()
  await page.waitForURL(/\/attempts\//)
  const attempt = page.url()
  await page.goto('/problems?ticket=files-change-setting')
  await page.locator('#ticket').getByRole('link', { name: 'Resume your work' }).click()
  await expect(page).toHaveURL(attempt)
})

test('the practice drawer beside a lesson: a command goes in without being run, the server stays, a fresh one is new', async ({ page, request }) => {
  await request.post('/api/lessons/rhcsa-links/machine/fresh')
  const hubs: string[] = []
  page.on('websocket', (socket) => { if (socket.url().includes('/hubs/terminal')) hubs.push(socket.url()) })
  await page.goto('/learn/rhcsa-links')
  const drawer = page.getByRole('complementary', { name: 'Practice' }), screen = drawer.locator('.xterm-rows')
  const opener = page.getByRole('button', { name: 'Open the practice terminal' })
  await expect(opener).toBeVisible()
  // Reading alone starts no server.
  expect(hubs).toHaveLength(0)
  await page.getByRole('button', { name: 'Try it: mkdir app data' }).click()
  await expect(screen).toContainText('$ mkdir app data')
  // The cable runs from the command just sent over to the plug, level with it and with its X at the top right.
  const plug = drawer.locator('.drawer-port'), block = page.locator('.code', { has: page.getByRole('button', { name: 'Try it: mkdir app data' }) })
  await expect(plug).toHaveAttribute('data-joined', 'true')
  await expect.poll(async () => Math.abs((await plug.boundingBox())!.y - (await block.locator('.code-bar').boundingBox())!.y)).toBeLessThan(12)
  // It ends at the block's edge and is not drawn over the buttons in it.
  await expect.poll(async () => (await plug.locator('i').boundingBox())!.x - (await block.boundingBox())!.x - (await block.boundingBox())!.width).toBeGreaterThan(-1)
  const x = await drawer.getByRole('button', { name: 'Close the practice terminal' }).boundingBox(), box = await drawer.boundingBox()
  expect(box!.x + box!.width - (x!.x + x!.width)).toBeLessThan(20)
  // A second one takes the place of the first, which was never run.
  await page.getByRole('button', { name: 'Try it: ln -s data app/current' }).click()
  await expect(screen).not.toContainText('mkdir')
  await page.keyboard.press('Enter')
  await expect(screen).toContainText('No such file or directory')
  await page.keyboard.type('touch here.txt; ls\n')
  await expect(screen).toContainText('here.txt')
  // Open as it was left, on the same server, without taking the keyboard from the reader.
  await page.reload()
  await expect(drawer.getByText(/^Connected/)).toBeVisible()
  await expect(drawer.locator('.xterm textarea')).not.toBeFocused()
  await drawer.locator('.xterm textarea').focus()
  await page.keyboard.type('ls\n')
  await expect(screen).toContainText('here.txt')
  await drawer.getByRole('button', { name: 'Start fresh' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start fresh' }).click()
  await expect(drawer.getByText(/^Connected/)).toBeVisible()
  await expect(screen).toContainText('$')
  await drawer.locator('.xterm textarea').focus()
  await page.keyboard.type('ls /home/student/here.txt\n')
  await expect(screen).toContainText('cannot access')
  await drawer.getByRole('button', { name: 'Close the practice terminal' }).click()
  await expect(screen).toBeHidden()
  // Put away and pulled out again, the line with the prompt is still whole.
  await opener.click()
  await expect(screen).toContainText('cannot access')
  await expect(screen).toContainText('[student@servera ~]$', { useInnerText: true })
  // Put away once more, so that the next page starts closed.
  await drawer.getByRole('button', { name: 'Close the practice terminal' }).click()
  await page.goto('/learn/windows-accounts')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(drawer).toHaveCount(0)
  await request.patch('/api/preferences', { data: { system: 'linux' } })
})

test('a Windows lesson has the simulated server beside it: it runs the command, keeps it and starts fresh', async ({ page }) => {
  await page.goto('/learn/windows-share-permissions')
  await page.getByRole('button', { name: 'Open the terminal' }).first().click()
  const drawer = page.getByRole('complementary', { name: 'Practice' }), line = drawer.getByRole('textbox', { name: 'Command' })
  const said = drawer.getByRole('log')
  await page.getByRole('button', { name: 'Try it: Get-SmbShare' }).click()
  await expect(line).toHaveValue('Get-SmbShare')
  await line.fill('mkdir D:\\Shares\\Plans; New-SmbShare Plans D:\\Shares\\Plans')
  await line.press('Enter')
  await page.reload()
  await line.fill('Get-SmbShare')
  await line.press('Enter')
  await expect(said).toContainText('Plans')
  await drawer.getByRole('button', { name: 'Start fresh' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start fresh' }).click()
  await line.fill('Get-SmbShare')
  await line.press('Enter')
  await expect(said).toContainText('ADMIN$')
  await expect(said).not.toContainText('Plans')
})
